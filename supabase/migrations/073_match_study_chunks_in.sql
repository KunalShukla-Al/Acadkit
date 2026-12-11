-- Search by meaning within some files: a course, a unit, a kind of file.
--
-- Subject search asked match_study_chunks (030) for the 24 passages nearest the query across every
-- file, then kept the subject's. When other courses filled those 24, the subject's own answer never
-- came back. The app now sends the files in scope (their keys, from the manifest), and this ranks
-- only their passages. The ranking is exact: a scope is at most a few thousand passages, and the
-- HNSW index, asked to filter, can return fewer than it should.

create or replace function match_study_chunks_in(
  p_device text,
  query_embedding extensions.vector(384),
  p_keys text[],
  match_count int default 24
)
returns table (file_key text, chunk_index int, page int, content text, similarity double precision)
language sql
stable
security invoker
set search_path = public, extensions
as $$
  -- OFFSET 0 keeps the ORDER BY off the HNSW index, so every passage in scope is ranked.
  select file_key, chunk_index, page, content, 1 - distance as similarity
  from (
    select c.file_key, c.chunk_index, c.page, c.content, c.embedding <=> query_embedding as distance
    from study_chunks c
    where c.device_id = p_device and c.file_key = any(p_keys)
    offset 0
  ) scoped
  order by distance
  limit greatest(1, least(match_count, 50));
$$;

revoke all on function match_study_chunks_in(text, extensions.vector, text[], int) from public, anon;
grant execute on function match_study_chunks_in(text, extensions.vector, text[], int) to authenticated;
