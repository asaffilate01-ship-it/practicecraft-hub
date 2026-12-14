-- Candidate only: intentionally outside supabase/migrations.
-- CI generates an isolated migration from this file; never apply to a live project from this branch.
CREATE OR REPLACE FUNCTION public.create_balanced_journal_draft(
 p_client_id uuid, p_draft_id uuid, p_date date, p_reference text, p_narration text, p_lines jsonb
) RETURNS uuid
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
 v_actor uuid := auth.uid();
 v_tenant uuid;
 v_line jsonb;
 v_account uuid;
 v_debit numeric;
 v_credit numeric;
 v_total_debit numeric := 0;
 v_total_credit numeric := 0;
 v_period_count integer := 0;
 v_period record;
 v_existing public.journal_entries%ROWTYPE;
BEGIN
 IF v_actor IS NULL THEN RAISE EXCEPTION 'Journal draft permission required' USING ERRCODE='42501'; END IF;
 v_tenant := public.get_user_tenant_id(v_actor);
 IF v_tenant IS NULL OR NOT coalesce(public.taxlounge_bank_permission(v_tenant,'edit'),false) THEN
   RAISE EXCEPTION 'Journal draft permission required' USING ERRCODE='42501';
 END IF;
 IF p_client_id IS NULL OR p_draft_id IS NULL OR p_date IS NULL OR NOT EXISTS (
   SELECT 1 FROM public.clients c WHERE c.id=p_client_id AND c.tenant_id=v_tenant
 ) THEN RAISE EXCEPTION 'Authorised client and draft date required' USING ERRCODE='42501'; END IF;
 IF length(coalesce(p_reference,''))>128 OR length(coalesce(p_narration,''))>1000 THEN
   RAISE EXCEPTION 'Draft reference or narration exceeds limit' USING ERRCODE='22023';
 END IF;
 -- Exactly one visible accounting period, locked for the transaction. No writes to a period.
 FOR v_period IN SELECT id,status FROM public.accounts_periods
   WHERE tenant_id=v_tenant AND client_id=p_client_id AND p_date BETWEEN period_start AND period_end
   ORDER BY id FOR SHARE
 LOOP
   v_period_count := v_period_count+1;
   IF v_period.status NOT IN ('open','in_progress') OR EXISTS (
      SELECT 1 FROM public.accounts_compliance_profiles f WHERE f.tenant_id=v_tenant AND f.period_id=v_period.id AND f.status IN ('prepared','locked')
   ) THEN RAISE EXCEPTION 'Accounting period is not open' USING ERRCODE='22023'; END IF;
 END LOOP;
 IF v_period_count<>1 THEN RAISE EXCEPTION 'Exactly one open accounting period required' USING ERRCODE='22023'; END IF;
 IF jsonb_typeof(p_lines) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Journal lines must be an array' USING ERRCODE='22023'; END IF;
 IF jsonb_array_length(p_lines) NOT BETWEEN 2 AND 100 THEN RAISE EXCEPTION 'Journal requires 2 to 100 lines' USING ERRCODE='22023'; END IF;
 -- All values are validated before any insert. Integer minor units avoid decimal rounding.
 FOR v_line IN SELECT value FROM jsonb_array_elements(p_lines) LOOP
   IF jsonb_typeof(v_line) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Invalid journal line' USING ERRCODE='22023'; END IF;
   IF NOT (v_line ?& ARRAY['account_id','debit_pence','credit_pence','description'])
       OR (v_line - ARRAY['account_id','debit_pence','credit_pence','description']) <> '{}'::jsonb
       OR jsonb_typeof(v_line->'account_id') IS DISTINCT FROM 'string'
       OR jsonb_typeof(v_line->'debit_pence') IS DISTINCT FROM 'number'
       OR jsonb_typeof(v_line->'credit_pence') IS DISTINCT FROM 'number'
       OR coalesce(jsonb_typeof(v_line->'description'),'missing') NOT IN ('string','null')
       OR length(coalesce(v_line->>'description',''))>500
       OR (v_line->>'account_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
   THEN RAISE EXCEPTION 'Invalid journal line' USING ERRCODE='22023'; END IF;
   v_account := (v_line->>'account_id')::uuid;
   v_debit := (v_line->>'debit_pence')::numeric;
   v_credit := (v_line->>'credit_pence')::numeric;
   IF v_debit<0 OR v_credit<0 OR v_debit>99999999999 OR v_credit>99999999999
       OR trunc(v_debit)<>v_debit OR trunc(v_credit)<>v_credit
       OR (v_debit>0)=(v_credit>0) THEN RAISE EXCEPTION 'Invalid whole-pence debit or credit' USING ERRCODE='22023'; END IF;
   PERFORM 1 FROM public.chart_of_accounts a WHERE a.id=v_account AND a.tenant_id=v_tenant AND a.is_active FOR SHARE;
   IF NOT FOUND THEN RAISE EXCEPTION 'Ledger account unavailable' USING ERRCODE='42501'; END IF;
   v_total_debit := v_total_debit+v_debit;
   v_total_credit := v_total_credit+v_credit;
 END LOOP;
 IF v_total_debit=0 OR v_total_debit<>v_total_credit THEN RAISE EXCEPTION 'Journal must balance' USING ERRCODE='22023'; END IF;
 -- Serialise retries of the same request ID. A matching unposted draft is a
 -- confirmation only; differences, partial drafts or posted records never overwrite.
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_draft_id::text,0));
 SELECT * INTO v_existing FROM public.journal_entries j WHERE j.id=p_draft_id AND j.tenant_id=v_tenant FOR SHARE;
 IF FOUND THEN
   IF v_existing.created_by IS DISTINCT FROM v_actor OR v_existing.client_id IS DISTINCT FROM p_client_id
      OR v_existing.entry_date IS DISTINCT FROM p_date OR v_existing.reference IS DISTINCT FROM nullif(btrim(p_reference),'')
      OR v_existing.narration IS DISTINCT FROM nullif(btrim(p_narration),'') OR v_existing.is_posted IS DISTINCT FROM false
      OR EXISTS (
        (SELECT l.account_id,l.debit*100,l.credit*100,l.description FROM public.journal_lines l WHERE l.journal_entry_id=p_draft_id
         EXCEPT ALL
         SELECT (value->>'account_id')::uuid,(value->>'debit_pence')::numeric,(value->>'credit_pence')::numeric,nullif(btrim(value->>'description'),'') FROM jsonb_array_elements(p_lines))
        UNION ALL
        (SELECT (value->>'account_id')::uuid,(value->>'debit_pence')::numeric,(value->>'credit_pence')::numeric,nullif(btrim(value->>'description'),'') FROM jsonb_array_elements(p_lines)
         EXCEPT ALL
         SELECT l.account_id,l.debit*100,l.credit*100,l.description FROM public.journal_lines l WHERE l.journal_entry_id=p_draft_id)
      ) THEN RAISE EXCEPTION 'Draft identifier requires independent reconciliation' USING ERRCODE='23505'; END IF;
   RETURN p_draft_id;
 END IF;
 -- No visible matching draft. The primary key rejects conflicting concurrent or foreign IDs.
 INSERT INTO public.journal_entries(id,tenant_id,client_id,entry_date,reference,narration,created_by,is_posted)
 VALUES(p_draft_id,v_tenant,p_client_id,p_date,nullif(btrim(p_reference),''),nullif(btrim(p_narration),''),v_actor,false);
 INSERT INTO public.journal_lines(journal_entry_id,account_id,debit,credit,description)
 SELECT p_draft_id,(value->>'account_id')::uuid,(value->>'debit_pence')::numeric/100,
        (value->>'credit_pence')::numeric/100,nullif(btrim(value->>'description'),'')
 FROM jsonb_array_elements(p_lines);
 RETURN p_draft_id;
END;
$$;
REVOKE ALL ON FUNCTION public.create_balanced_journal_draft(uuid,uuid,date,text,text,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.create_balanced_journal_draft(uuid,uuid,date,text,text,jsonb) TO authenticated;
