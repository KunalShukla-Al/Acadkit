-- The assistant connector (supabase/functions/connect, docs/connector.md): an
-- AI assistant such as Muse reads the account with the key in feed_tokens
-- (047), counted by feed_use (052). Money stays out of its reach until the
-- owner turns it on for the key.

alter table public.feed_tokens add column if not exists money boolean not null default false;

-- The owner may change that switch and nothing else: not the key's value, its PIN or its count.
drop policy if exists feed_tokens_owner_update on public.feed_tokens;
create policy feed_tokens_owner_update on public.feed_tokens
  for update to authenticated
  using (private.owns_device(device_id)) with check (private.owns_device(device_id));
grant update (money) on public.feed_tokens to authenticated;

-- The connector searches as the service role; signed-in accounts keep the grants they have.
grant execute on function public.match_study_chunks(text, extensions.vector, int) to service_role;
grant execute on function public.match_study_chunks_in(text, extensions.vector, text[], int) to service_role;
grant execute on function public.search_study_chunks(text, text, int) to service_role;
