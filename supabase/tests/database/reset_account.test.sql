-- Reset this account (migration 068): the owner's reset takes every row of its PIN, the two
-- histories included, and leaves the sign-in and every other account alone; nobody else can run
-- it for that PIN. Rolled back at the end.

begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(11);

insert into auth.users (id, aud, role, email) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'authenticated', 'authenticated', 'a@reset.test'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'authenticated', 'authenticated', 'b@reset.test');
insert into device_owners (device_id, user_id) values
  ('rst-a', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
  ('rst-b', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');

-- each PIN: settings, a subject with a class, a portal history row, a forecast, Desk and plan
-- progress, and a payment
insert into settings (device_id) values ('rst-a'), ('rst-b');
insert into subjects (id, device_id, code, name, credits, type) values
  ('11111111-1111-4111-8111-111111111111', 'rst-a', '21CSC202J', 'OS', 4, 'theory'),
  ('22222222-2222-4222-8222-222222222222', 'rst-b', '21CSC202J', 'OS', 4, 'theory');
insert into attendance (device_id, subject_id, date, start_time, end_time, status) values
  ('rst-a', '11111111-1111-4111-8111-111111111111', '2026-11-02', '08:00:00', '08:50:00', 'present'),
  ('rst-b', '22222222-2222-4222-8222-222222222222', '2026-11-02', '08:00:00', '08:50:00', 'present');
insert into portal_snapshot_history (device_id, subject_code, conducted, absent, as_of) values
  ('rst-a', '21CSC202J', 40, 4, '2026-11-01'), ('rst-b', '21CSC202J', 40, 4, '2026-11-01');
insert into forecast_log (device_id, week_start, scope, model) values
  ('rst-a', '2026-11-02', 'sgpa', 't'), ('rst-b', '2026-11-02', 'sgpa', 't');
insert into desk_progress (device_id, item_key) values ('rst-a', 'OS/q1'), ('rst-b', 'OS/q1');
insert into plan_ticks (device_id, task_id) values ('rst-a', 't1'), ('rst-b', 't1');
insert into money_entries (device_id, key, account, direction, kind, date, amount_paise, party, source) values
  ('rst-a', 'manual:1', 'cash', 'out', 'cash', '2026-12-13', 4000, 'Tea', 'manual'),
  ('rst-b', 'manual:1', 'cash', 'out', 'cash', '2026-12-13', 4000, 'Tea', 'manual');
insert into money_rules (device_id, party_key, category) values ('rst-a', 'TEA', 'Food out');
insert into money_settings (device_id, budget_paise) values ('rst-a', 3000000);
insert into classroom_posts (device_id, message_id, kind, title, posted_at) values
  ('rst-a', '<1@classroom>', 'material', 'Unit 1 notes', now()), ('rst-b', '<1@classroom>', 'material', 'Unit 1 notes', now());

-- signed out
set local role anon;
select throws_ok($$ select reset_account('rst-a') $$, '42501', null, 'signed-out requests are refused');
reset role;

-- signed in as B: A's PIN isn't B's to reset
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", "role": "authenticated"}', true);
select throws_ok($$ select reset_account('rst-a') $$, '42501', 'not your account', 'B cannot reset A''s account');

-- signed in as A
select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "role": "authenticated"}', true);
select lives_ok($$ select reset_account('rst-a') $$, 'A resets its own account');
reset role;

select is((select count(*) from subjects where device_id = 'rst-a')::int, 0, 'A''s subjects are gone');
select is((select count(*) from attendance where device_id = 'rst-a')::int, 0, 'A''s attendance is gone');
select is(
  (select count(*) from portal_snapshot_history where device_id = 'rst-a')::int
    + (select count(*) from forecast_log where device_id = 'rst-a')::int,
  0, 'both of A''s histories are gone'
);
select is(
  (select count(*) from desk_progress where device_id = 'rst-a')::int
    + (select count(*) from plan_ticks where device_id = 'rst-a')::int
    + (select count(*) from settings where device_id = 'rst-a')::int,
  0, 'A''s Desk and plan progress and settings are gone'
);
select is(
  (select count(*) from money_entries where device_id = 'rst-a')::int
    + (select count(*) from money_rules where device_id = 'rst-a')::int
    + (select count(*) from money_settings where device_id = 'rst-a')::int,
  0, 'A''s Money is gone'
);
select is((select count(*) from classroom_posts where device_id = 'rst-a')::int, 0, 'A''s Classroom materials are gone');
select is((select count(*) from device_owners where device_id = 'rst-a')::int, 1, 'A stays signed in');
select is(
  (select count(*) from subjects where device_id = 'rst-b')::int
    + (select count(*) from portal_snapshot_history where device_id = 'rst-b')::int
    + (select count(*) from desk_progress where device_id = 'rst-b')::int
    + (select count(*) from money_entries where device_id = 'rst-b')::int,
  4, 'B''s account is untouched'
);

select * from finish();
rollback;
