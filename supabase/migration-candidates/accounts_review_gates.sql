-- Migration candidate: materialise using the pinned Supabase CLI before merge.
-- Existing records and historical migration files are not rewritten.
CREATE SCHEMA IF NOT EXISTS taxlounge_review_private;
REVOKE ALL ON SCHEMA taxlounge_review_private FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA taxlounge_review_private TO authenticated;

CREATE FUNCTION taxlounge_review_private.allowed(p_tenant uuid,p_action text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT auth.uid() IS NOT NULL AND p_tenant=public.get_user_tenant_id(auth.uid())
 AND p_action IN ('view','prepare','review','documents','ledger')
 AND (SELECT count(*) FROM public.user_roles u WHERE u.tenant_id=p_tenant AND u.user_id=auth.uid())=1
 AND EXISTS (
   SELECT 1 FROM public.user_roles u
   LEFT JOIN public.roles r ON r.tenant_id=u.tenant_id AND r.name=CASE u.role::text
     WHEN 'staff' THEN 'Staff Accountant' WHEN 'manager' THEN 'Manager' WHEN 'payroll_officer' THEN 'Payroll Officer' ELSE 'Firm Owner' END
   WHERE u.tenant_id=p_tenant AND u.user_id=auth.uid()
     AND u.role::text IN ('super_admin','firm_owner','manager','staff','payroll_officer')
     AND (p_action<>'review' OR u.role::text IN ('super_admin','firm_owner','manager'))
     AND (u.role::text IN ('super_admin','firm_owner') OR (
       r.permissions_json->'accounts'->'view'='true'::jsonb
       AND CASE p_action
         WHEN 'prepare' THEN r.permissions_json->'accounts'->'prepare'='true'::jsonb
         WHEN 'documents' THEN r.permissions_json->'documents'->'view'='true'::jsonb
         WHEN 'ledger' THEN r.permissions_json->'ledger'->'view'='true'::jsonb
         ELSE true END
     ))
 );
$$;
REVOKE ALL ON FUNCTION taxlounge_review_private.allowed(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION taxlounge_review_private.allowed(uuid,text) TO authenticated;

-- Serialise writes to a period against controlled review transitions. This is
-- deliberately a private helper, not an exposed RPC.
CREATE FUNCTION taxlounge_review_private.editable_period(p_tenant uuid,p_period uuid,p_client uuid,p_require_profile boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE p public.accounts_periods%ROWTYPE; state text;
BEGIN
 IF NOT coalesce(taxlounge_review_private.allowed(p_tenant,'prepare'),false) THEN RAISE EXCEPTION 'Accounts preparation permission required' USING ERRCODE='42501'; END IF;
 SELECT * INTO p FROM public.accounts_periods WHERE id=p_period AND tenant_id=p_tenant FOR UPDATE;
 IF NOT FOUND OR (p_client IS NOT NULL AND p.client_id<>p_client)
    OR NOT EXISTS(SELECT 1 FROM public.clients c WHERE c.id=p.client_id AND c.tenant_id=p_tenant)
 THEN RAISE EXCEPTION 'Accounting period scope unavailable' USING ERRCODE='42501'; END IF;
 SELECT status INTO state FROM public.accounts_compliance_profiles WHERE tenant_id=p_tenant AND period_id=p_period;
 IF p.status NOT IN ('open','in_progress') OR (state IS NOT NULL AND state NOT IN ('drafting','reopened')) OR (p_require_profile AND state IS NULL)
 THEN RAISE EXCEPTION 'Accounting period is not editable' USING ERRCODE='42501'; END IF;
END;
$$;
REVOKE ALL ON FUNCTION taxlounge_review_private.editable_period(uuid,uuid,uuid,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION taxlounge_review_private.editable_period(uuid,uuid,uuid,boolean) TO authenticated;

CREATE FUNCTION taxlounge_review_private.guard_source()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE row_data jsonb; old_data jsonb; client uuid; period uuid; tenant uuid;
BEGIN
 -- Owner-run migrations/controlled transitions are not ordinary API writes.
 IF current_user IN ('postgres','service_role','supabase_admin') THEN RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END; END IF;
 row_data:=CASE WHEN TG_OP='DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
 tenant:=(row_data->>'tenant_id')::uuid; period:=(row_data->>'period_id')::uuid; client:=(row_data->>'client_id')::uuid;
 IF period IS NULL OR tenant IS NULL THEN RAISE EXCEPTION 'Period scope required' USING ERRCODE='42501'; END IF;
 IF TG_OP='UPDATE' THEN
   old_data:=to_jsonb(OLD);
   IF row_data->'id' IS DISTINCT FROM old_data->'id' OR row_data->'tenant_id' IS DISTINCT FROM old_data->'tenant_id' OR row_data->'period_id' IS DISTINCT FROM old_data->'period_id' OR row_data->'client_id' IS DISTINCT FROM old_data->'client_id'
   THEN RAISE EXCEPTION 'Accounting source identity is immutable' USING ERRCODE='42501'; END IF;
 END IF;
 PERFORM taxlounge_review_private.editable_period(tenant,period,client,TG_TABLE_NAME IN ('year_end_checks','evidence_matches','duplicate_candidates','accounting_judgements'));
 IF TG_TABLE_NAME='year_end_checks' THEN
   IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Confirmation history cannot be deleted' USING ERRCODE='42501'; END IF;
   IF TG_OP='UPDATE' AND (row_data->'check_key' IS DISTINCT FROM old_data->'check_key' OR row_data->'title' IS DISTINCT FROM old_data->'title' OR row_data->'category' IS DISTINCT FROM old_data->'category') THEN RAISE EXCEPTION 'Confirmation identity is immutable' USING ERRCODE='42501'; END IF;
   IF row_data->>'status' IN ('complete','not_applicable','blocked') AND length(btrim(coalesce(row_data->>'notes',''))) NOT BETWEEN 12 AND 2000 THEN RAISE EXCEPTION 'Document the confirmation' USING ERRCODE='42501'; END IF;
   IF row_data->>'status' IN ('complete','not_applicable') THEN
     IF (row_data->>'completed_by_user_id')::uuid IS DISTINCT FROM auth.uid() OR row_data->>'completed_at' IS NULL THEN RAISE EXCEPTION 'Confirmation actor required' USING ERRCODE='42501'; END IF;
   ELSIF row_data->>'completed_by_user_id' IS NOT NULL OR row_data->>'completed_at' IS NOT NULL THEN RAISE EXCEPTION 'Incomplete confirmation cannot carry completion metadata' USING ERRCODE='42501';
   END IF;
 ELSIF TG_TABLE_NAME IN ('evidence_matches','duplicate_candidates') THEN
   IF TG_OP<>'UPDATE' THEN RAISE EXCEPTION 'Candidate creation and deletion require controlled matching' USING ERRCODE='42501'; END IF;
   IF NOT coalesce(taxlounge_review_private.allowed(tenant,'documents'),false) OR (TG_TABLE_NAME='evidence_matches' AND NOT coalesce(taxlounge_review_private.allowed(tenant,'ledger'),false)) THEN RAISE EXCEPTION 'Source permission required' USING ERRCODE='42501'; END IF;
   IF (row_data - ARRAY['status','review_notes','reviewed_at','reviewed_by_user_id','updated_at']) IS DISTINCT FROM (old_data - ARRAY['status','review_notes','reviewed_at','reviewed_by_user_id','updated_at'])
      OR (TG_TABLE_NAME='evidence_matches' AND (old_data->>'status'<>'suggested' OR row_data->>'status' NOT IN ('confirmed','rejected')))
      OR (TG_TABLE_NAME='duplicate_candidates' AND (old_data->>'status'<>'open' OR row_data->>'status' NOT IN ('confirmed_duplicate','not_duplicate')))
      OR (row_data->>'reviewed_by_user_id')::uuid IS DISTINCT FROM auth.uid() OR row_data->>'reviewed_at' IS NULL
      OR length(btrim(coalesce(row_data->>'review_notes',''))) NOT BETWEEN 12 AND 1000 THEN RAISE EXCEPTION 'Invalid or already decided candidate' USING ERRCODE='42501'; END IF;
   IF TG_TABLE_NAME='evidence_matches' THEN
     IF NOT EXISTS(SELECT 1 FROM public.documents d WHERE d.id=(row_data->>'document_id')::uuid AND d.tenant_id=tenant AND d.client_id=client AND d.status IN ('pending','processed'))
        OR NOT EXISTS(SELECT 1 FROM public.bank_transactions t JOIN public.accounts_periods p ON p.id=period AND p.tenant_id=tenant WHERE t.id=(row_data->>'bank_transaction_id')::uuid AND t.tenant_id=tenant AND t.client_id=client AND t.transaction_date BETWEEN p.period_start AND p.period_end)
     THEN RAISE EXCEPTION 'Candidate source outside selected period or unavailable' USING ERRCODE='42501'; END IF;
   ELSE
     IF (SELECT count(*) FROM public.documents d WHERE d.id IN ((row_data->>'primary_document_id')::uuid,(row_data->>'candidate_document_id')::uuid) AND d.tenant_id=tenant AND d.client_id=client AND d.status IN ('pending','processed'))<>2 THEN RAISE EXCEPTION 'Duplicate evidence unavailable' USING ERRCODE='42501'; END IF;
   END IF;
 ELSIF TG_TABLE_NAME='accounting_judgements' THEN
   IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Judgement history cannot be deleted' USING ERRCODE='42501'; END IF;
   IF TG_OP='INSERT' THEN
     IF row_data->>'status'<>'proposed' OR (row_data->>'created_by_user_id')::uuid IS DISTINCT FROM auth.uid() OR row_data->>'reviewed_at' IS NOT NULL OR row_data->>'reviewed_by_user_id' IS NOT NULL OR row_data->>'posted_journal_id' IS NOT NULL OR row_data->>'document_id' IS NOT NULL OR row_data->>'bank_transaction_id' IS NOT NULL OR row_data->>'proposed_account_id' IS NOT NULL OR length(btrim(coalesce(row_data->>'description',''))) NOT BETWEEN 12 AND 1000 THEN RAISE EXCEPTION 'Create a documented unposted judgement' USING ERRCODE='42501'; END IF;
   ELSE
     IF NOT coalesce(taxlounge_review_private.allowed(tenant,'review'),false) OR old_data->>'status'<>'proposed' OR old_data->>'created_by_user_id' IS NULL OR (old_data->>'created_by_user_id')::uuid=auth.uid()
        OR row_data->>'status' NOT IN ('approved','rejected') OR (row_data->>'reviewed_by_user_id')::uuid IS DISTINCT FROM auth.uid() OR row_data->>'reviewed_at' IS NULL
        OR length(btrim(coalesce(row_data->'data_json'->>'review_note',''))) NOT BETWEEN 12 AND 1000
        OR (row_data - ARRAY['status','data_json','reviewed_at','reviewed_by_user_id','updated_at']) IS DISTINCT FROM (old_data - ARRAY['status','data_json','reviewed_at','reviewed_by_user_id','updated_at'])
        OR (row_data->'data_json'-'review_note') IS DISTINCT FROM (old_data->'data_json'-'review_note')
     THEN RAISE EXCEPTION 'Independent documented judgement review required' USING ERRCODE='42501'; END IF;
   END IF;
 END IF;
 RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END;
$$;
REVOKE ALL ON FUNCTION taxlounge_review_private.guard_source() FROM PUBLIC,anon,authenticated;
DO $$
DECLARE tab text;
BEGIN
 FOREACH tab IN ARRAY ARRAY['trial_balance_entries','tax_computations','accounts_compliance_profiles','year_end_checks','evidence_matches','duplicate_candidates','accounting_judgements'] LOOP
   EXECUTE format('CREATE TRIGGER taxlounge_review_source_guard BEFORE INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION taxlounge_review_private.guard_source()',tab);
   EXECUTE format('CREATE POLICY taxlounge_review_read ON public.%I AS RESTRICTIVE FOR SELECT TO authenticated USING (taxlounge_review_private.allowed(tenant_id,''view''))',tab);
   EXECUTE format('REVOKE ALL ON public.%I FROM anon',tab);
 END LOOP;
END;
$$;
CREATE POLICY taxlounge_review_match_sources ON public.evidence_matches AS RESTRICTIVE FOR SELECT TO authenticated USING(taxlounge_review_private.allowed(tenant_id,'documents') AND taxlounge_review_private.allowed(tenant_id,'ledger'));
CREATE POLICY taxlounge_review_duplicate_sources ON public.duplicate_candidates AS RESTRICTIVE FOR SELECT TO authenticated USING(taxlounge_review_private.allowed(tenant_id,'documents'));
CREATE POLICY taxlounge_review_event_read ON public.accounts_compliance_events AS RESTRICTIVE FOR SELECT TO authenticated USING(taxlounge_review_private.allowed(tenant_id,'view'));
REVOKE ALL ON public.accounts_compliance_events FROM anon;
REVOKE DELETE ON public.accounts_compliance_profiles,public.year_end_checks,public.evidence_matches,public.duplicate_candidates,public.accounting_judgements FROM authenticated;
REVOKE INSERT ON public.evidence_matches,public.duplicate_candidates FROM authenticated;
-- Existing legacy matching is not period-safe. Retain historic rows, deny
-- direct authenticated execution until a replacement is reviewed.
REVOKE EXECUTE ON FUNCTION public.run_accounts_intelligence(uuid,uuid) FROM PUBLIC,anon,authenticated;
REVOKE EXECUTE ON FUNCTION public.seed_year_end_checks(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.seed_year_end_checks(uuid) TO authenticated;

CREATE FUNCTION taxlounge_review_private.guard_period()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE state text;
BEGIN
 IF current_user IN ('postgres','service_role','supabase_admin') THEN RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END; END IF;
 IF TG_OP='INSERT' THEN
   IF NOT coalesce(taxlounge_review_private.allowed(NEW.tenant_id,'prepare'),false) OR NEW.status NOT IN ('open','in_progress') OR NEW.period_start>NEW.period_end OR NOT EXISTS(SELECT 1 FROM public.clients c WHERE c.id=NEW.client_id AND c.tenant_id=NEW.tenant_id) THEN RAISE EXCEPTION 'Authorised open accounting period required' USING ERRCODE='42501'; END IF;
   RETURN NEW;
 END IF;
 IF NOT coalesce(taxlounge_review_private.allowed(OLD.tenant_id,'prepare'),false) THEN RAISE EXCEPTION 'Accounts preparation permission required' USING ERRCODE='42501'; END IF;
 SELECT status INTO state FROM public.accounts_compliance_profiles WHERE tenant_id=OLD.tenant_id AND period_id=OLD.id;
 IF TG_OP='DELETE' OR NEW.tenant_id IS DISTINCT FROM OLD.tenant_id OR NEW.client_id IS DISTINCT FROM OLD.client_id OR NEW.id IS DISTINCT FROM OLD.id OR (NEW.status IS DISTINCT FROM OLD.status AND (NEW.status NOT IN ('open','in_progress') OR OLD.status NOT IN ('open','in_progress'))) OR NEW.period_start>NEW.period_end OR state IN ('prepared','locked') THEN RAISE EXCEPTION 'Use controlled accounting period lifecycle' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION taxlounge_review_private.guard_period() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER taxlounge_review_period_guard BEFORE INSERT OR UPDATE OR DELETE ON public.accounts_periods FOR EACH ROW EXECUTE FUNCTION taxlounge_review_private.guard_period();

-- Readiness uses signed presentation and independent balance columns.
CREATE FUNCTION taxlounge_review_private.preparation_checks(p_period_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE
 tenant uuid:=public.get_user_tenant_id(auth.uid()); p public.accounts_periods%ROWTYPE; f public.accounts_compliance_profiles%ROWTYPE; entity public.entity_type;
 entry_count bigint; invalid_count bigint; duplicate_count bigint; bd numeric; bc numeric; ad numeric; ac numeric; pd numeric; pc numeric; na numeric; ep numeric;
 missing_policies text[]:=ARRAY[]::text[]; missing_disclosures text[]:=ARRAY[]::text[]; missing_checks text[]:=ARRAY[]::text[]; blockers jsonb:='[]'::jsonb;
BEGIN
 IF NOT coalesce(taxlounge_review_private.allowed(tenant,'view'),false) THEN RAISE EXCEPTION 'Accounts view permission required' USING ERRCODE='42501'; END IF;
 SELECT * INTO p FROM public.accounts_periods WHERE id=p_period_id AND tenant_id=tenant;
 IF NOT FOUND THEN RAISE EXCEPTION 'Accounting period unavailable' USING ERRCODE='42501'; END IF;
 SELECT c.entity_type INTO entity FROM public.clients c WHERE c.id=p.client_id AND c.tenant_id=tenant;
 IF entity IS NULL THEN RAISE EXCEPTION 'Client scope unavailable' USING ERRCODE='42501'; END IF;
 SELECT * INTO f FROM public.accounts_compliance_profiles WHERE period_id=p.id AND tenant_id=tenant;
 IF NOT FOUND THEN blockers:=blockers||jsonb_build_array('Save the compliance setup.'); ELSE
   IF NOT f.framework_eligibility_confirmed THEN blockers:=blockers||jsonb_build_array('Confirm framework eligibility.'); END IF;
   IF f.comparatives_required AND NOT f.comparatives_complete THEN blockers:=blockers||jsonb_build_array('Confirm comparative figures.'); END IF;
   SELECT coalesce(array_agg(k),ARRAY[]::text[]) INTO missing_policies FROM unnest(public.accounts_required_policy_keys(f.framework)) k WHERE jsonb_typeof(f.policy_data->k) IS DISTINCT FROM 'string' OR nullif(btrim(f.policy_data->>k),'') IS NULL;
   SELECT coalesce(array_agg(k),ARRAY[]::text[]) INTO missing_disclosures FROM unnest(public.accounts_required_disclosure_keys(f.framework,entity)) k WHERE f.disclosure_checks->k IS DISTINCT FROM 'true'::jsonb;
   IF cardinality(missing_policies)>0 THEN blockers:=blockers||jsonb_build_array('Complete required policies.'); END IF;
   IF cardinality(missing_disclosures)>0 THEN blockers:=blockers||jsonb_build_array('Complete required disclosures.'); END IF;
 END IF;
 SELECT count(*),count(*) FILTER(WHERE account_type NOT IN ('asset','liability','equity','income','expense') OR btrim(account_code)='' OR btrim(account_name)='' OR least(debit_pence,credit_pence,adjustment_debit_pence,adjustment_credit_pence,comparative_debit_pence,comparative_credit_pence)<0),
 count(*)-count(DISTINCT lower(btrim(account_code))),
 coalesce(sum(debit_pence::numeric),0),coalesce(sum(credit_pence::numeric),0),coalesce(sum(adjustment_debit_pence::numeric),0),coalesce(sum(adjustment_credit_pence::numeric),0),coalesce(sum(comparative_debit_pence::numeric),0),coalesce(sum(comparative_credit_pence::numeric),0),
 coalesce(sum(CASE WHEN account_type IN ('asset','liability') THEN debit_pence::numeric+adjustment_debit_pence-credit_pence-adjustment_credit_pence ELSE 0 END),0),
 coalesce(sum(CASE WHEN account_type IN ('equity','income','expense') THEN credit_pence::numeric+adjustment_credit_pence-debit_pence-adjustment_debit_pence ELSE 0 END),0)
 INTO entry_count,invalid_count,duplicate_count,bd,bc,ad,ac,pd,pc,na,ep FROM public.trial_balance_entries WHERE period_id=p.id AND tenant_id=tenant;
 IF EXISTS(SELECT 1 FROM public.trial_balance_entries t WHERE t.period_id=p.id AND t.tenant_id<>tenant) OR EXISTS(SELECT 1 FROM public.tax_computations t WHERE t.period_id=p.id AND t.tenant_id<>tenant) THEN blockers:=blockers||jsonb_build_array('Accounting source lineage is inconsistent.'); END IF;
 IF entry_count=0 OR invalid_count>0 OR duplicate_count>0 OR bd+bc+ad+ac+pd+pc>9007199254740991 THEN blockers:=blockers||jsonb_build_array('Valid unique whole-pence trial balance required.'); END IF;
 IF bd<>bc OR ad<>ac OR (coalesce(f.comparatives_required,true) AND pd<>pc) OR na<>ep THEN blockers:=blockers||jsonb_build_array('Reconcile base, adjustment and required comparative balances independently.'); END IF;
 SELECT coalesce(array_agg(k),ARRAY[]::text[]) INTO missing_checks
 FROM unnest(ARRAY['bank_reconciled','sales_evidence','purchase_evidence','duplicates_resolved','unexplained_cash','opening_balances','fixed_assets','depreciation','accruals','prepayments','tax_bridge','disclosures']) k
 WHERE NOT EXISTS(SELECT 1 FROM public.year_end_checks y WHERE y.tenant_id=tenant AND y.client_id=p.client_id AND y.period_id=p.id AND y.check_key=k AND y.status IN ('complete','not_applicable') AND length(btrim(coalesce(y.notes,''))) BETWEEN 12 AND 2000 AND y.completed_by_user_id IS NOT NULL AND y.completed_at IS NOT NULL);
 IF cardinality(missing_checks)>0 OR EXISTS(SELECT 1 FROM public.year_end_checks y WHERE y.period_id=p.id AND (y.tenant_id<>tenant OR y.client_id<>p.client_id OR y.status NOT IN ('complete','not_applicable') OR length(btrim(coalesce(y.notes,''))) NOT BETWEEN 12 AND 2000 OR y.completed_by_user_id IS NULL OR y.completed_at IS NULL)) THEN blockers:=blockers||jsonb_build_array('Complete every required documented year-end confirmation.'); END IF;
 RETURN jsonb_build_object('ready',jsonb_array_length(blockers)=0,'blockers',blockers,'entry_count',entry_count,'adjusted_debits_pence',bd+ad,'adjusted_credits_pence',bc+ac,'statement_net_assets_pence',na,'statement_equity_and_profit_pence',ep,'missing_policy_keys',to_jsonb(missing_policies),'missing_disclosure_keys',to_jsonb(missing_disclosures),'missing_confirmation_keys',to_jsonb(missing_checks),'framework',f.framework,'entity_type',entity);
END;
$$;
REVOKE ALL ON FUNCTION taxlounge_review_private.preparation_checks(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION taxlounge_review_private.preparation_checks(uuid) TO authenticated;
CREATE OR REPLACE FUNCTION public.accounts_preparation_checks(p_period_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT taxlounge_review_private.preparation_checks(p_period_id);
$$;
REVOKE ALL ON FUNCTION public.accounts_preparation_checks(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.accounts_preparation_checks(uuid) TO authenticated;

-- Keep all source decisions in a deterministic review snapshot. Privileged
-- maintenance is not a supported substitute for a controlled reopen.
CREATE FUNCTION taxlounge_review_private.snapshot(p_period uuid,p_tenant uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT jsonb_build_object(
  'period',to_jsonb(p)-ARRAY['status','updated_at'],
  'controls',to_jsonb(f)-ARRAY['status','prepared_by_user_id','prepared_at','reviewed_by_user_id','reviewed_at','review_statement','locked_snapshot','reopened_by_user_id','reopened_at','reopen_reason','updated_at'],
  'trial_balance',coalesce((SELECT jsonb_agg(to_jsonb(t) ORDER BY t.id) FROM public.trial_balance_entries t WHERE t.tenant_id=p_tenant AND t.period_id=p_period),'[]'::jsonb),
  'tax_computations',coalesce((SELECT jsonb_agg(to_jsonb(t) ORDER BY t.id) FROM public.tax_computations t WHERE t.tenant_id=p_tenant AND t.period_id=p_period),'[]'::jsonb),
  'confirmations',coalesce((SELECT jsonb_agg(to_jsonb(t) ORDER BY t.id) FROM public.year_end_checks t WHERE t.tenant_id=p_tenant AND t.period_id=p_period),'[]'::jsonb),
  'matches',coalesce((SELECT jsonb_agg(to_jsonb(t) ORDER BY t.id) FROM public.evidence_matches t WHERE t.tenant_id=p_tenant AND t.period_id=p_period),'[]'::jsonb),
  'duplicates',coalesce((SELECT jsonb_agg(to_jsonb(t) ORDER BY t.id) FROM public.duplicate_candidates t WHERE t.tenant_id=p_tenant AND t.period_id=p_period),'[]'::jsonb),
  'judgements',coalesce((SELECT jsonb_agg(to_jsonb(t) ORDER BY t.id) FROM public.accounting_judgements t WHERE t.tenant_id=p_tenant AND t.period_id=p_period),'[]'::jsonb)
 ) FROM public.accounts_periods p JOIN public.accounts_compliance_profiles f ON f.period_id=p.id AND f.tenant_id=p.tenant_id WHERE p.id=p_period AND p.tenant_id=p_tenant;
$$;
REVOKE ALL ON FUNCTION taxlounge_review_private.snapshot(uuid,uuid) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION taxlounge_review_private.mark_prepared(p_period_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE tenant uuid:=public.get_user_tenant_id(auth.uid()); checks jsonb; snap jsonb; prepared_time timestamptz:=clock_timestamp();
BEGIN
 PERFORM taxlounge_review_private.editable_period(tenant,p_period_id,NULL,true);
 checks:=taxlounge_review_private.preparation_checks(p_period_id);
 IF NOT coalesce((checks->>'ready')::boolean,false) THEN RAISE EXCEPTION 'Accounts preparation is blocked: %',checks->'blockers'; END IF;
 snap:=taxlounge_review_private.snapshot(p_period_id,tenant);
 IF snap IS NULL THEN RAISE EXCEPTION 'Preparation snapshot unavailable'; END IF;
 UPDATE public.accounts_compliance_profiles SET status='prepared',prepared_by_user_id=auth.uid(),prepared_at=prepared_time,reviewed_by_user_id=NULL,reviewed_at=NULL,review_statement=NULL,locked_snapshot=NULL,updated_at=now() WHERE tenant_id=tenant AND period_id=p_period_id;
 UPDATE public.accounts_periods SET status='review',updated_at=now() WHERE tenant_id=tenant AND id=p_period_id;
 INSERT INTO public.accounts_compliance_events(tenant_id,period_id,event_type,actor_user_id,snapshot,created_at) VALUES(tenant,p_period_id,'prepared',auth.uid(),jsonb_build_object('source',snap,'checks',checks,'version',2),prepared_time);
 RETURN checks;
END;
$$;
REVOKE ALL ON FUNCTION taxlounge_review_private.mark_prepared(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION taxlounge_review_private.mark_prepared(uuid) TO authenticated;
CREATE OR REPLACE FUNCTION public.mark_accounts_prepared(p_period_id uuid)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT taxlounge_review_private.mark_prepared(p_period_id); $$;

CREATE FUNCTION taxlounge_review_private.approve(p_period_id uuid,p_review_statement text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE tenant uuid:=public.get_user_tenant_id(auth.uid()); p public.accounts_periods%ROWTYPE; f public.accounts_compliance_profiles%ROWTYPE; checks jsonb; snap jsonb; prepared jsonb;
BEGIN
 IF NOT coalesce(taxlounge_review_private.allowed(tenant,'review'),false) THEN RAISE EXCEPTION 'Independent accounts reviewer required' USING ERRCODE='42501'; END IF;
 IF length(btrim(coalesce(p_review_statement,''))) NOT BETWEEN 12 AND 1000 THEN RAISE EXCEPTION 'Document the reviewer decision (12 to 1000 characters)'; END IF;
 SELECT * INTO p FROM public.accounts_periods WHERE tenant_id=tenant AND id=p_period_id FOR UPDATE;
 IF NOT FOUND OR p.status<>'review' THEN RAISE EXCEPTION 'Prepared accounting period unavailable' USING ERRCODE='42501'; END IF;
 SELECT * INTO f FROM public.accounts_compliance_profiles WHERE tenant_id=tenant AND period_id=p_period_id FOR UPDATE;
 IF NOT FOUND OR f.status<>'prepared' OR f.prepared_by_user_id IS NULL OR f.prepared_by_user_id=auth.uid() THEN RAISE EXCEPTION 'A different reviewer must review a prepared period'; END IF;
 SELECT e.snapshot INTO prepared FROM public.accounts_compliance_events e WHERE e.tenant_id=tenant AND e.period_id=p_period_id AND e.event_type='prepared' AND e.actor_user_id=f.prepared_by_user_id AND e.created_at=f.prepared_at ORDER BY e.created_at DESC,e.id DESC LIMIT 1;
 snap:=taxlounge_review_private.snapshot(p_period_id,tenant);
 IF snap IS NULL OR prepared->'version' IS DISTINCT FROM '2'::jsonb OR prepared->'source' IS DISTINCT FROM snap THEN RAISE EXCEPTION 'Prepared source changed or uses legacy review evidence. Reopen and prepare again'; END IF;
 checks:=taxlounge_review_private.preparation_checks(p_period_id);
 IF NOT coalesce((checks->>'ready')::boolean,false) THEN RAISE EXCEPTION 'Accounts approval is blocked: %',checks->'blockers'; END IF;
 UPDATE public.accounts_compliance_profiles SET status='locked',reviewed_by_user_id=auth.uid(),reviewed_at=now(),review_statement=btrim(p_review_statement),locked_snapshot=snap||jsonb_build_object('version',2,'source',snap,'checks',checks),reopened_by_user_id=NULL,reopened_at=NULL,reopen_reason=NULL,updated_at=now() WHERE tenant_id=tenant AND period_id=p_period_id;
 INSERT INTO public.accounts_compliance_events(tenant_id,period_id,event_type,actor_user_id,reason,snapshot) VALUES(tenant,p_period_id,'locked',auth.uid(),btrim(p_review_statement),jsonb_build_object('version',2,'source',snap,'checks',checks));
 RETURN jsonb_build_object('locked',true,'reviewed_at',now(),'checks',checks);
END;
$$;
REVOKE ALL ON FUNCTION taxlounge_review_private.approve(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION taxlounge_review_private.approve(uuid,text) TO authenticated;
CREATE OR REPLACE FUNCTION public.approve_accounts_period(p_period_id uuid,p_review_statement text)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT taxlounge_review_private.approve(p_period_id,p_review_statement); $$;

CREATE FUNCTION taxlounge_review_private.reopen(p_period_id uuid,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE tenant uuid:=public.get_user_tenant_id(auth.uid()); p public.accounts_periods%ROWTYPE; f public.accounts_compliance_profiles%ROWTYPE; previous jsonb;
BEGIN
 IF NOT coalesce(taxlounge_review_private.allowed(tenant,'review'),false) THEN RAISE EXCEPTION 'Accounts reviewer permission required' USING ERRCODE='42501'; END IF;
 IF length(btrim(coalesce(p_reason,''))) NOT BETWEEN 12 AND 1000 THEN RAISE EXCEPTION 'Document the reopen reason (12 to 1000 characters)'; END IF;
 SELECT * INTO p FROM public.accounts_periods WHERE tenant_id=tenant AND id=p_period_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Accounting period unavailable' USING ERRCODE='42501'; END IF;
 SELECT * INTO f FROM public.accounts_compliance_profiles WHERE tenant_id=tenant AND period_id=p_period_id FOR UPDATE;
 IF NOT FOUND OR f.status NOT IN ('prepared','locked') THEN RAISE EXCEPTION 'Only prepared or locked accounts can be reopened'; END IF;
 -- Never reopen a filed/closed period via the ordinary accounting workflow.
 IF p.status<>'review' THEN RAISE EXCEPTION 'Only a period under review can be reopened'; END IF;
 previous:=coalesce(f.locked_snapshot,(SELECT e.snapshot FROM public.accounts_compliance_events e WHERE e.tenant_id=tenant AND e.period_id=p_period_id AND e.event_type='prepared' ORDER BY e.created_at DESC,e.id DESC LIMIT 1),'{}'::jsonb);
 UPDATE public.accounts_compliance_profiles SET status='reopened',reopened_by_user_id=auth.uid(),reopened_at=now(),reopen_reason=btrim(p_reason),updated_at=now() WHERE tenant_id=tenant AND period_id=p_period_id;
 UPDATE public.accounts_periods SET status='in_progress',updated_at=now() WHERE tenant_id=tenant AND id=p_period_id;
 INSERT INTO public.accounts_compliance_events(tenant_id,period_id,event_type,actor_user_id,reason,snapshot) VALUES(tenant,p_period_id,'reopened',auth.uid(),btrim(p_reason),jsonb_build_object('previous_status',f.status,'previous_review',previous));
 RETURN jsonb_build_object('reopened',true,'reopened_at',now());
END;
$$;
REVOKE ALL ON FUNCTION taxlounge_review_private.reopen(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION taxlounge_review_private.reopen(uuid,text) TO authenticated;
CREATE OR REPLACE FUNCTION public.reopen_accounts_period(p_period_id uuid,p_reason text)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT taxlounge_review_private.reopen(p_period_id,p_reason); $$;
REVOKE ALL ON FUNCTION public.mark_accounts_prepared(uuid),public.approve_accounts_period(uuid,text),public.reopen_accounts_period(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.mark_accounts_prepared(uuid),public.approve_accounts_period(uuid,text),public.reopen_accounts_period(uuid,text) TO authenticated;
