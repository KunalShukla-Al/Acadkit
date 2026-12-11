-- Open on the Mac (migration 071): the owner asks its Mac to open a file, and one request with the
-- path reaches mac:<pin>. Nobody else can ask for that PIN, and a path that could leave the study
-- folder is refused before anything is sent. Rolled back at the end.

begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(9);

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
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'authenticated', 'authenticated', 'a@open.test'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'authenticated', 'authenticated', 'b@open.test');
insert into device_owners (device_id, user_id) values
  ('open-a', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
  ('open-b', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');

-- signed out
set local role anon;
select throws_ok($$ select ask_mac_to_open('open-a', 'OS/u1.pdf') $$, '42501', null, 'signed-out requests are refused');
reset role;

-- signed in as B: A's Mac isn't B's to use
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", "role": "authenticated"}', true);
select throws_ok($$ select ask_mac_to_open('open-a', 'OS/u1.pdf') $$, '42501', 'not your account', 'B cannot open files on A''s Mac');

-- signed in as A
select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "role": "authenticated"}', true);
select throws_ok($$ select ask_mac_to_open('open-a', '/etc/passwd') $$, '22023', null, 'an absolute path is refused');
select throws_ok($$ select ask_mac_to_open('open-a', 'OS/../../.ssh/id_rsa') $$, '22023', null, 'a path that climbs out is refused');
select throws_ok($$ select ask_mac_to_open('open-a', 'OS\u1.pdf') $$, '22023', null, 'a backslash is refused');
select throws_ok($$ select ask_mac_to_open('open-a', '') $$, '22023', null, 'an empty path is refused');
select lives_ok($$ select ask_mac_to_open('open-a', 'Operating_Systems/Unit 3 deadlocks.pdf') $$, 'A asks its own Mac to open a file');
reset role;

select results_eq(
  $$select topic, payload->>'kind', payload->>'path' from realtime.messages where topic like 'mac:open-%'$$,
  $$values ('mac:open-a', 'open', 'Operating_Systems/Unit 3 deadlocks.pdf')$$,
  'one request, on A''s channel, with the path; nothing for the refused ones'
);
select ok((select bool_and(private and event = 'request' and extension = 'broadcast') from realtime.messages where topic = 'mac:open-a'), 'as a private broadcast request');

select * from finish();
rollback;
