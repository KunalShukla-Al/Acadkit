-- MyTube's synced document (migration 067): each account reads and writes only its own row,
-- and signed-out requests see nothing. Rolled back at the end.

begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(7);

insert into auth.users (id, aud, role, email) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'authenticated', 'authenticated', 'a@mytube.test'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'authenticated', 'authenticated', 'b@mytube.test');
insert into mytube_sync (owner, doc) values
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '{"likes": ["b"]}');

-- signed in as A
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "role": "authenticated"}', true);

select is((select count(*) from mytube_sync)::int, 0, 'A sees no row of B');
select lives_ok($$ insert into mytube_sync (doc) values ('{"likes": ["a"]}') $$, 'A creates its own row (owner defaults to A)');
select is((select owner from mytube_sync), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid, 'the new row is A''s');
select throws_ok(
  $$ insert into mytube_sync (owner, doc) values ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '{}') $$,
  '42501', null, 'A cannot write a row for B'
);
update mytube_sync set doc = '{}' where owner = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
select is((select doc from mytube_sync where owner = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'), null, 'A''s update of B''s row touches nothing visible');
update mytube_sync set rev = rev + 1, doc = '{"likes": ["a", "c"]}' where rev = 1;
select is((select rev from mytube_sync), 2::bigint, 'A advances its own rev');

-- signed out
reset role;
set local role anon;
select throws_ok($$ select count(*) from mytube_sync $$, '42501', null, 'signed-out requests are refused');

select * from finish();
rollback;
