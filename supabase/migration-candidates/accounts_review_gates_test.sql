BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(23);
INSERT INTO public.tenants(id,firm_name) VALUES
 ('14000000-0000-0000-0000-000000000001','Accounts review test'),
 ('14000000-0000-0000-0000-000000000002','Other practice');
INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES
 ('24000000-0000-0000-0000-000000000001','accounts-preparer@example.test','{"user_type":"portal"}'),
 ('24000000-0000-0000-0000-000000000002','accounts-reviewer@example.test','{"user_type":"portal"}'),
 ('24000000-0000-0000-0000-000000000003','accounts-viewer@example.test','{"user_type":"portal"}'),
 ('24000000-0000-0000-0000-000000000004','accounts-other@example.test','{"user_type":"portal"}');
INSERT INTO public.profiles(id,tenant_id) VALUES
 ('24000000-0000-0000-0000-000000000001','14000000-0000-0000-0000-000000000001'),
 ('24000000-0000-0000-0000-000000000002','14000000-0000-0000-0000-000000000001'),
 ('24000000-0000-0000-0000-000000000003','14000000-0000-0000-0000-000000000001'),
 ('24000000-0000-0000-0000-000000000004','14000000-0000-0000-0000-000000000002');
INSERT INTO public.user_roles(user_id,tenant_id,role) VALUES
 ('24000000-0000-0000-0000-000000000001','14000000-0000-0000-0000-000000000001','firm_owner'),
 ('24000000-0000-0000-0000-000000000002','14000000-0000-0000-0000-000000000001','firm_owner'),
 ('24000000-0000-0000-0000-000000000003','14000000-0000-0000-0000-000000000001','staff'),
 ('24000000-0000-0000-0000-000000000004','14000000-0000-0000-0000-000000000002','firm_owner');
INSERT INTO public.roles(tenant_id,name,permissions_json) VALUES
 ('14000000-0000-0000-0000-000000000001','Staff Accountant','{"accounts":{"view":true,"prepare":false}}');
INSERT INTO public.clients(id,tenant_id,legal_name,entity_type) VALUES
 ('34000000-0000-0000-0000-000000000001','14000000-0000-0000-0000-000000000001','Review client','ltd'),
 ('34000000-0000-0000-0000-000000000002','14000000-0000-0000-0000-000000000002','Other client','ltd');
INSERT INTO public.accounts_periods(id,tenant_id,client_id,period_start,period_end,status,accounts_standard) VALUES
 ('44000000-0000-0000-0000-000000000001','14000000-0000-0000-0000-000000000001','34000000-0000-0000-0000-000000000001','2025-04-01','2026-03-31','open','FRS 105');
INSERT INTO public.accounts_compliance_profiles(tenant_id,period_id,framework,entity_size,framework_eligibility_confirmed,comparatives_required,policy_data,disclosure_checks) VALUES
 ('14000000-0000-0000-0000-000000000001','44000000-0000-0000-0000-000000000001','frs105','micro',true,false,'{"basis_of_preparation":"Evidence reviewed","going_concern":"Evidence reviewed","turnover":"Evidence reviewed","tangible_fixed_assets":"Evidence reviewed"}','{"entity_eligibility":true,"related_parties":true,"commitments_contingencies":true,"post_balance_events":true,"average_employees":true,"director_or_member_advances":true}');
INSERT INTO public.trial_balance_entries(tenant_id,period_id,account_code,account_name,account_type,debit_pence,credit_pence) VALUES
 ('14000000-0000-0000-0000-000000000001','44000000-0000-0000-0000-000000000001','1000','Bank','asset',10000,0),
 ('14000000-0000-0000-0000-000000000001','44000000-0000-0000-0000-000000000001','4000','Sales returns','income',2000,0),
 ('14000000-0000-0000-0000-000000000001','44000000-0000-0000-0000-000000000001','3000','Capital','equity',0,12000);
SELECT is(has_function_privilege('anon','public.mark_accounts_prepared(uuid)','EXECUTE'),false,'Anonymous preparation denied');
SELECT is(has_function_privilege('authenticated','public.run_accounts_intelligence(uuid,uuid)','EXECUTE'),false,'Unsafe legacy matcher retired for API callers');
SELECT set_config('request.jwt.claim.sub','24000000-0000-0000-0000-000000000001',true);
SET LOCAL ROLE authenticated;
SELECT is((public.accounts_preparation_checks('44000000-0000-0000-0000-000000000001')->>'ready')::boolean,false,'Incomplete checklist blocks preparation');
SELECT throws_ok($$SELECT public.mark_accounts_prepared('44000000-0000-0000-0000-000000000001')$$,'P0001',NULL,'Direct preparation cannot skip checklist');
SELECT is(public.seed_year_end_checks('44000000-0000-0000-0000-000000000001'),12,'Required checklist seeded');
SELECT throws_ok($$UPDATE public.year_end_checks SET status='complete',notes='short',completed_by_user_id=auth.uid(),completed_at=now()$$,'42501',NULL,'Incomplete notes rejected');
UPDATE public.year_end_checks SET status='complete',notes='Original supporting evidence reviewed.',completed_by_user_id=auth.uid(),completed_at=now();
SELECT is((public.accounts_preparation_checks('44000000-0000-0000-0000-000000000001')->>'ready')::boolean,true,'Signed debit-normal income reconciles');
UPDATE public.trial_balance_entries SET debit_pence=9000,adjustment_debit_pence=1000 WHERE account_code='1000';
SELECT is((public.accounts_preparation_checks('44000000-0000-0000-0000-000000000001')->>'ready')::boolean,false,'Offsetting base and adjustment errors rejected');
UPDATE public.trial_balance_entries SET debit_pence=10000,adjustment_debit_pence=0 WHERE account_code='1000';
SELECT set_config('request.jwt.claim.sub','24000000-0000-0000-0000-000000000003',true);
SELECT throws_ok($$SELECT public.mark_accounts_prepared('44000000-0000-0000-0000-000000000001')$$,'42501',NULL,'View-only staff cannot prepare');
SELECT throws_ok($$UPDATE public.trial_balance_entries SET debit_pence=9999 WHERE account_code='1000'$$,'42501',NULL,'View-only staff cannot change TB');
SELECT set_config('request.jwt.claim.sub','24000000-0000-0000-0000-000000000004',true);
SELECT throws_ok($$SELECT public.accounts_preparation_checks('44000000-0000-0000-0000-000000000001')$$,'42501',NULL,'Cross-tenant readiness denied');
SELECT set_config('request.jwt.claim.sub','24000000-0000-0000-0000-000000000001',true);
SELECT lives_ok($$SELECT public.mark_accounts_prepared('44000000-0000-0000-0000-000000000001')$$,'Prepared snapshot created');
SELECT throws_ok($$UPDATE public.year_end_checks SET notes='Changing evidence after preparation'$$,'42501',NULL,'Prepared checklist immutable');
SELECT throws_ok($$UPDATE public.trial_balance_entries SET account_name='Edited after preparation' WHERE account_code='1000'$$,'42501',NULL,'Prepared trial balance immutable');
SELECT throws_ok($$SELECT public.approve_accounts_period('44000000-0000-0000-0000-000000000001','Reviewed supporting evidence.')$$,'P0001',NULL,'Self approval rejected');
SELECT set_config('request.jwt.claim.sub','24000000-0000-0000-0000-000000000002',true);
SELECT lives_ok($$SELECT public.reopen_accounts_period('44000000-0000-0000-0000-000000000001','Return for additional evidence.')$$,'Independent reviewer can return prepared period');
SELECT is((SELECT status FROM public.accounts_compliance_profiles WHERE period_id='44000000-0000-0000-0000-000000000001'),'reopened','Returned period is editable');
SELECT set_config('request.jwt.claim.sub','24000000-0000-0000-0000-000000000001',true);
SELECT lives_ok($$SELECT public.mark_accounts_prepared('44000000-0000-0000-0000-000000000001')$$,'Reopened period prepared again');
SELECT set_config('request.jwt.claim.sub','24000000-0000-0000-0000-000000000002',true);
SELECT lives_ok($$SELECT public.approve_accounts_period('44000000-0000-0000-0000-000000000001','Independently reviewed supporting evidence.')$$,'Different reviewer locks unchanged source');
SELECT is((SELECT status FROM public.accounts_compliance_profiles WHERE period_id='44000000-0000-0000-0000-000000000001'),'locked','Recorded lock state');
SELECT throws_ok($$UPDATE public.year_end_checks SET status='in_progress',completed_by_user_id=NULL,completed_at=NULL$$,'42501',NULL,'Locked checklist protected');
SELECT lives_ok($$SELECT public.reopen_accounts_period('44000000-0000-0000-0000-000000000001','New evidence requires a correction.')$$,'Controlled locked-period reopen');
SELECT is((SELECT count(*)::integer FROM public.accounts_compliance_events WHERE period_id='44000000-0000-0000-0000-000000000001'),5,'All lifecycle actions retain audit events');
SELECT * FROM finish();
ROLLBACK;
