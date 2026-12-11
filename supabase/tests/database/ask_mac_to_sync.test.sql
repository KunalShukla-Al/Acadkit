-- Pull to sync (migration 070): the owner asks its Mac to sync, and one request reaches the Mac's
-- private channel, mac:<pin>. Nobody else can ask for that PIN, and the app still can't send on
-- the channel itself. Rolled back at the end.

begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(7);

-- Without the Realtime service (CI leaves it out), nothing makes today's messages partition.
do $$
begin
  insert into realtime.messages (topic, extension, payload, event, private) values ('probe', 'broadcast', '{}', 'probe', true);
  delete from realtime.messages where topic = 'probe';
exception when others then
  execute format('create table realtime.messages_pgtap partition of realtime.messages for values from (%L) to (%L)', now() - interval '1 day', now() + interval '1 day');
end;
$$;

insert into auth.users (id, aud, role, email) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'authenticated', 'authenticated', 'a@ask.test'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'authenticated', 'authenticated', 'b@ask.test');
insert into device_owners (device_id, user_id) values
  ('ask-a', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
  ('ask-b', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');

-- signed out
set local role anon;
select throws_ok($$ select ask_mac_to_sync('ask-a') $$, '42501', null, 'signed-out requests are refused');
reset role;

-- signed in as B: A's Mac isn't B's to wake
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", "role": "authenticated"}', true);
select throws_ok($$ select ask_mac_to_sync('ask-a') $$, '42501', 'not your account', 'B cannot ask A''s Mac to sync');

-- signed in as A
select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "role": "authenticated"}', true);
select lives_ok($$ select ask_mac_to_sync('ask-a') $$, 'A asks its own Mac to sync');
select throws_ok(
  $$ insert into realtime.messages (topic, extension, payload, event, private) values ('mac:ask-a', 'broadcast', '{"kind": "sync"}', 'request', true) $$,
  '42501', null, 'but A still cannot send on the channel itself'
);
reset role;

select results_eq(
  $$select topic, payload->>'kind' from realtime.messages where topic like 'mac:ask-%'$$,
  $$values ('mac:ask-a', 'sync')$$,
  'one request, on A''s Mac''s channel, asking for a sync'
);
select ok((select bool_and(private and event = 'request' and extension = 'broadcast') from realtime.messages where topic = 'mac:ask-a'), 'as a private broadcast request, like an upload''s');
select is_empty($$select 1 from realtime.messages where topic = 'mac:ask-b'$$, 'B''s Mac hears nothing');

select * from finish();
rollback;
