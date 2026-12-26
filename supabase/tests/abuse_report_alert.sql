-- Abuse report alert (change: add-native-backend, design D6).
--
-- The trigger only hands the report to pg_net; locally Vault has no `notify_hook_url`, so it must
-- stay silent there and never block the report. With Vault set (simulated inside the
-- transaction) it queues exactly one request per report, and per repeat a day or more after the
-- last mail about it (a sooner repeat is stored without a second mail, and a reporter gets ten
-- mails a day at most, #100), and none when a deletion anonymizes the row.
--
-- pgTAP. Seed identities: Patrick 1111, Reni 3333.

\set ON_ERROR_STOP on
\set patrick '11111111-1111-1111-1111-111111111111'
\set reni '33333333-3333-3333-3333-333333333333'

begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

delete from public.abuse_reports;
delete from vault.secrets where name in ('notify_hook_url', 'notify_webhook_secret');

-- 1. Without Vault: the report is recorded, nothing is queued.
create temp table queued_before as select count(*)::int n from net.http_request_queue;
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'patrick', 'role', 'authenticated')::text, true);
select lives_ok($$ select public.report_user('33333333-3333-3333-3333-333333333333'::uuid, 'spam') $$, 'report recorded without Vault');
reset role;
select is(
  (select count(*)::int from net.http_request_queue) - (select n from queued_before),
  0, 'nothing queued without Vault'
);

-- 2. With Vault: one request per report, and per repeat a day after the last mail, to
--    /moderation/report. The report of step 1 was never mailed, so its repeat is.
select vault.create_secret('https://worker.example', 'notify_hook_url');
select vault.create_secret('s3cret', 'notify_webhook_secret');
truncate queued_before;
insert into queued_before select count(*)::int from net.http_request_queue;
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'patrick', 'role', 'authenticated')::text, true);
select public.report_user(:'reni'::uuid, 'spam again');
reset role;
select is(
  (select count(*)::int from net.http_request_queue where url = 'https://worker.example/moderation/report')
    - 0,
  1, 'a report that was never mailed queues one alert when it is repeated'
);
select is(
  (select (convert_from(body, 'utf8')::jsonb)->>'reason' from net.http_request_queue
    where url = 'https://worker.example/moderation/report' order by id desc limit 1),
  'spam again', 'the alert carries the reason'
);
set local role authenticated;
select public.report_user(:'reni'::uuid, 'and again, at once');
reset role;
select is(
  (select count(*)::int from net.http_request_queue where url = 'https://worker.example/moderation/report'),
  1, 'a repeat within the day is stored without a second alert'
);
-- Repeats renew created_at: the day runs from the last mail, or a reporter who repeats twice a day
-- would never be heard again. Last mail 20 hours ago: still quiet. 30 hours ago: mailed.
update public.abuse_reports set alerted_at = now() - interval '20 hours' where reported_user_id = :'reni';
set local role authenticated;
select public.report_user(:'reni'::uuid, 'still going on');
reset role;
select is(
  (select count(*)::int from net.http_request_queue where url = 'https://worker.example/moderation/report'),
  1, 'a repeat 20 hours after the last mail stays quiet'
);
update public.abuse_reports set alerted_at = now() - interval '30 hours' where reported_user_id = :'reni';
set local role authenticated;
select public.report_user(:'reni'::uuid, 'and still');
reset role;
select is(
  (select count(*)::int from net.http_request_queue where url = 'https://worker.example/moderation/report'),
  2, 'a repeat 30 hours after the last mail is mailed, however recent the last repeat'
);
-- Ten mails a day from one reporter: with nine more reports mailed today, a new one stays quiet.
insert into public.abuse_reports (reporter_user_id, reported_user_id, reason, alerted_at)
select :'patrick', null, 'filler', now() from generate_series(1, 9);
set local role authenticated;
select public.report_user('22222222-2222-2222-2222-222222222222'::uuid, 'the eleventh');
reset role;
select is(
  (select count(*)::int from net.http_request_queue where url = 'https://worker.example/moderation/report'),
  2, 'the eleventh mail of a day from one reporter is not sent'
);


-- 3. Anonymizing on account deletion is not a report.
update public.abuse_reports set reporter_user_id = null where reported_user_id = :'reni';
select is(
  (select count(*)::int from net.http_request_queue where url = 'https://worker.example/moderation/report'),
  2, 'anonymizing queues nothing'
);

select * from finish();
rollback;
