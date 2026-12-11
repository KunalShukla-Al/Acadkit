-- Exact-term search (migration 072): course codes, names and stemmed words find their passages,
-- those with every word come first, and nobody reads another PIN's passages. Rolled back at the end.

begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(8);

insert into auth.users (id, aud, role, email) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'authenticated', 'authenticated', 'a@fts.test'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'authenticated', 'authenticated', 'b@fts.test');
insert into device_owners (device_id, user_id) values
  ('fts-a', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
  ('fts-b', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');

-- A vector the tests don't use: every passage needs one.
insert into study_chunks (device_id, file_key, chunk_index, page, content, embedding)
select d, k, i, p, c, array_fill(0.01, array[384])::extensions.vector
from (values
  ('fts-a', 'a/syllabus.pdf', 0, 1, 'Course code 21CSC204J Design and Analysis of Algorithms'),
  ('fts-a', 'a/graphs.pdf', 0, 4, 'Dijkstra''s algorithm finds the shortest path from one source'),
  ('fts-a', 'a/graphs.pdf', 1, 5, 'A shortest path can also come from Bellman-Ford'),
  ('fts-a', 'a/os.pdf', 0, 2, 'Deadlocks happen when processes wait on each other'),
  ('fts-b', 'b/secret.pdf', 0, 1, 'Dijkstra notes that belong to someone else')
) as t(d, k, i, p, c);

select has_index('public', 'study_chunks', 'idx_study_chunks_fts', 'passages have a full-text index');

-- signed out
set local role anon;
select throws_ok($$ select * from search_study_chunks('fts-a', 'Dijkstra') $$, '42501', null, 'signed-out searches are refused');
reset role;

-- signed in as A
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "role": "authenticated"}', true);
select is((select file_key from search_study_chunks('fts-a', '21CSC204J') limit 1), 'a/syllabus.pdf', 'a course code finds its passage');
select is((select page from search_study_chunks('fts-a', 'Dijkstra shortest path') limit 1), 4, 'the passage with every word comes first');
select is((select count(*)::int from search_study_chunks('fts-a', 'Dijkstra shortest path')), 2, 'a passage with some of the words still comes back');
select is((select file_key from search_study_chunks('fts-a', 'deadlock') limit 1), 'a/os.pdf', 'English stems: deadlock finds deadlocks');
select is((select count(*)::int from search_study_chunks('fts-a', 'the of and')), 0, 'a query of only stop words finds nothing');

-- signed in as B, asking for A's PIN
select set_config('request.jwt.claims', '{"sub": "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", "role": "authenticated"}', true);
select is((select count(*)::int from search_study_chunks('fts-a', 'Dijkstra')), 0, 'B reads none of A''s passages');

select * from finish();
rollback;
