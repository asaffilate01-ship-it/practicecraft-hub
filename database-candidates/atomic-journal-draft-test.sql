BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(12);
INSERT INTO public.tenants(id,firm_name) VALUES ('91000000-0000-0000-0000-000000000001','Journal test practice'),('91000000-0000-0000-0000-000000000002','Foreign practice');
INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES
 ('92000000-0000-0000-0000-000000000001','journal-owner@example.test','{"user_type":"portal"}'),
 ('92000000-0000-0000-0000-000000000002','journal-portal@example.test','{"user_type":"portal"}');
INSERT INTO public.profiles(id,tenant_id) SELECT id,'91000000-0000-0000-0000-000000000001'::uuid FROM auth.users WHERE id::text LIKE '92000000-%';
INSERT INTO public.user_roles(user_id,tenant_id,role) VALUES ('92000000-0000-0000-0000-000000000001','91000000-0000-0000-0000-000000000001','firm_owner');
INSERT INTO public.clients(id,tenant_id,legal_name) VALUES
 ('93000000-0000-0000-0000-000000000001','91000000-0000-0000-0000-000000000001','Journal client'),
 ('93000000-0000-0000-0000-000000000002','91000000-0000-0000-0000-000000000002','Foreign client');
INSERT INTO public.chart_of_accounts(id,tenant_id,code,name,account_type) VALUES
 ('94000000-0000-0000-0000-000000000001','91000000-0000-0000-0000-000000000001','1000','Cash','asset'),
 ('94000000-0000-0000-0000-000000000002','91000000-0000-0000-0000-000000000001','4000','Sales','income'),
 ('94000000-0000-0000-0000-000000000003','91000000-0000-0000-0000-000000000002','1000','Other cash','asset');
INSERT INTO public.accounts_periods(id,tenant_id,client_id,period_start,period_end,status) VALUES
 ('95000000-0000-0000-0000-000000000001','91000000-0000-0000-0000-000000000001','93000000-0000-0000-0000-000000000001','2026-01-01','2026-12-31','open');
CREATE TEMP TABLE journal_test_payloads(kind text, lines jsonb);
INSERT INTO journal_test_payloads VALUES ('balanced','[{"account_id":"94000000-0000-0000-0000-000000000001","debit_pence":1200,"credit_pence":0,"description":null},{"account_id":"94000000-0000-0000-0000-000000000002","debit_pence":0,"credit_pence":1200,"description":"Sale"}]');
INSERT INTO journal_test_payloads SELECT 'unbalanced',jsonb_set(lines,'{1,credit_pence}','1199') FROM journal_test_payloads WHERE kind='balanced';
INSERT INTO journal_test_payloads SELECT 'foreign',jsonb_set(lines,'{1,account_id}','"94000000-0000-0000-0000-000000000003"') FROM journal_test_payloads WHERE kind='balanced';
INSERT INTO journal_test_payloads SELECT 'fraction',jsonb_set(lines,'{1,credit_pence}','1200.5') FROM journal_test_payloads WHERE kind='balanced';
GRANT SELECT ON journal_test_payloads TO authenticated;
SELECT is(has_function_privilege('anon','public.create_balanced_journal_draft(uuid,uuid,date,text,text,jsonb)','EXECUTE'),false,'Anonymous cannot execute draft RPC');
SELECT set_config('request.jwt.claim.sub','92000000-0000-0000-0000-000000000002',true);
SET LOCAL ROLE authenticated;
SELECT throws_ok($$SELECT public.create_balanced_journal_draft('93000000-0000-0000-0000-000000000001','96000000-0000-0000-0000-000000000001','2026-12-12','test',NULL,(SELECT lines FROM journal_test_payloads WHERE kind='balanced'))$$,'42501','Journal draft permission required','Portal cannot create a journal');
SELECT set_config('request.jwt.claim.sub','92000000-0000-0000-0000-000000000001',true);
SELECT throws_ok($$SELECT public.create_balanced_journal_draft('93000000-0000-0000-0000-000000000002','96000000-0000-0000-0000-000000000001','2026-12-12','test',NULL,(SELECT lines FROM journal_test_payloads WHERE kind='balanced'))$$,'42501','Authorised client and draft date required','Foreign client denied');
SELECT throws_ok($$SELECT public.create_balanced_journal_draft('93000000-0000-0000-0000-000000000001','96000000-0000-0000-0000-000000000001','2027-01-01','test',NULL,(SELECT lines FROM journal_test_payloads WHERE kind='balanced'))$$,'22023','Exactly one open accounting period required','Missing period denied');
SELECT throws_ok($$SELECT public.create_balanced_journal_draft('93000000-0000-0000-0000-000000000001','96000000-0000-0000-0000-000000000001','2026-12-12','test',NULL,(SELECT lines FROM journal_test_payloads WHERE kind='unbalanced'))$$,'22023','Journal must balance','Unbalanced journal denied');
SELECT throws_ok($$SELECT public.create_balanced_journal_draft('93000000-0000-0000-0000-000000000001','96000000-0000-0000-0000-000000000001','2026-12-12','test',NULL,(SELECT lines FROM journal_test_payloads WHERE kind='foreign'))$$,'42501','Ledger account unavailable','Foreign account denied');
SELECT throws_ok($$SELECT public.create_balanced_journal_draft('93000000-0000-0000-0000-000000000001','96000000-0000-0000-0000-000000000001','2026-12-12','test',NULL,(SELECT lines FROM journal_test_payloads WHERE kind='fraction'))$$,'22023','Invalid whole-pence debit or credit','Fractional pence denied');
SELECT is((SELECT count(*)::integer FROM public.journal_entries WHERE id='96000000-0000-0000-0000-000000000001'),0,'Rejected requests leave no header');
SELECT lives_ok($$SELECT public.create_balanced_journal_draft('93000000-0000-0000-0000-000000000001','96000000-0000-0000-0000-000000000001','2026-12-12','test',NULL,(SELECT lines FROM journal_test_payloads WHERE kind='balanced'))$$,'Balanced authorised draft saved');
SELECT is((SELECT is_posted FROM public.journal_entries WHERE id='96000000-0000-0000-0000-000000000001'),false,'Never marks posted');
SELECT is((SELECT count(*)::integer FROM public.journal_lines WHERE journal_entry_id='96000000-0000-0000-0000-000000000001'),2,'Both lines persisted');
SELECT throws_ok($$SELECT public.create_balanced_journal_draft('93000000-0000-0000-0000-000000000001','96000000-0000-0000-0000-000000000001','2026-12-12','test',NULL,(SELECT lines FROM journal_test_payloads WHERE kind='balanced'))$$,'23505',NULL,'Repeated draft ID cannot create another draft');
SELECT * FROM finish();
ROLLBACK;
