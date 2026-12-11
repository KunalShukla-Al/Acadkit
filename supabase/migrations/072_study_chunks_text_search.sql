-- Search by exact terms, beside search by meaning (030).
--
-- gte-small finds a passage that says the same thing in other words, but it blurs the terms a
-- student types on purpose: a course code, a name, an acronym. "Dijkstra shortest path" ranked
-- passages that mention Dijkstra in passing above the notes that teach it (EVAL.md). Postgres's
-- full-text search matches the words themselves: English stems, so "deadlocks" finds "deadlock",
-- and codes such as 21CSC204J stay whole.

alter table study_chunks
  add column if not exists fts tsvector generated always as (to_tsvector('english', content)) stored;

create index if not exists idx_study_chunks_fts on study_chunks using gin (fts);

-- Passages with any of the query's words, those with all of them first, then by how densely the
-- words sit together (ts_rank_cd, scaled to 0-1). SECURITY INVOKER, so the select policy on
-- study_chunks applies: another PIN's passages return nothing.
create or replace function search_study_chunks(p_device text, query text, match_count int default 24)
returns table (file_key text, chunk_index int, page int, content text, rank real)
language sql
stable
security invoker
set search_path = public
as $$
  with q as (
    select plainto_tsquery('english', left(query, 500)) as every_word,
           (select to_tsquery('simple', string_agg(quote_literal(lexeme), ' | '))
              from unnest(to_tsvector('english', left(query, 500)))) as any_word
  )
  select c.file_key, c.chunk_index, c.page, c.content,
         (ts_rank_cd(c.fts, q.any_word, 32) + (c.fts @@ q.every_word)::int)::real as rank
  from study_chunks c, q
  where c.device_id = p_device and c.fts @@ q.any_word
  order by rank desc, c.file_key, c.chunk_index
  limit greatest(1, least(match_count, 50));
$$;

revoke all on function search_study_chunks(text, text, int) from public, anon;
grant execute on function search_study_chunks(text, text, int) to authenticated;
