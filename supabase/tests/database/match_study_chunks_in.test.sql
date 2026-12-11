-- Search within some files (migration 073): only the passages of the keys asked for come back,
-- nearest first, and nobody reads another PIN's. Rolled back at the end.

begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(5);

insert into auth.users (id, aud, role, email) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'authenticated', 'authenticated', 'a@scope.test'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'authenticated', 'authenticated', 'b@scope.test');
insert into device_owners (device_id, user_id) values
  ('scope-a', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
  ('scope-b', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');

-- One-hot vectors: the query is axis 1, so "near" is the passage on axis 1.
create temp table axis (n int, v extensions.vector);
insert into axis select n, (select array_agg(case when i = n then 1.0 else 0.0 end order by i) from generate_series(1, 384) i)::extensions.vector from generate_series(1, 3) n;
insert into study_chunks (device_id, file_key, chunk_index, page, content, embedding)
select d, k, 0, 1, k, (select v from axis where n = a)
from (values ('scope-a', 'near.pdf', 1), ('scope-a', 'other-course.pdf', 1), ('scope-a', 'far.pdf', 2), ('scope-b', 'b.pdf', 1)) as t(d, k, a);
grant select on axis to authenticated;

-- signed out
set local role anon;
select throws_ok($$ select * from match_study_chunks_in('scope-a', (select v from axis where n = 1), array['near.pdf'], 5) $$, '42501', null, 'signed-out searches are refused');
reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "role": "authenticated"}', true);
select results_eq(
  $$ select file_key from match_study_chunks_in('scope-a', (select v from axis where n = 1), array['near.pdf', 'far.pdf'], 5) $$,
  $$ values ('near.pdf'), ('far.pdf') $$,
  'only the files in scope come back, nearest first'
);
select is((select count(*)::int from match_study_chunks_in('scope-a', (select v from axis where n = 1), array['far.pdf'], 5)), 1, 'a scope of one far file still returns it');
select is((select count(*)::int from match_study_chunks_in('scope-a', (select v from axis where n = 1), array[]::text[], 5)), 0, 'an empty scope finds nothing');

select set_config('request.jwt.claims', '{"sub": "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", "role": "authenticated"}', true);
select is((select count(*)::int from match_study_chunks_in('scope-a', (select v from axis where n = 1), array['near.pdf'], 5)), 0, 'B reads none of A''s passages');

select * from finish();
rollback;
