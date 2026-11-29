-- MyTube, my YouTube learning feed (github.com/KunalShukla-Al/mytube), syncs between my Mac and
-- my phone through this project: one document per account, holding its history, likes, notes
-- and the events its recommender learns from. MyTube signs in with the same account, so a row
-- belongs to the signed-in user, not to a device PIN. `rev` lets a device write only if nobody
-- wrote since it read; the other device then merges and tries again.

create table if not exists mytube_sync (
  owner uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  doc jsonb not null default '{}'::jsonb check (pg_column_size(doc) < 3000000),
  rev bigint not null default 1 check (rev >= 1),
  updated_at timestamptz not null default now()
);

alter table mytube_sync enable row level security;

drop policy if exists "mytube_sync_owner" on mytube_sync;
create policy "mytube_sync_owner" on mytube_sync
  for all to authenticated
  using (owner = (select auth.uid()))
  with check (owner = (select auth.uid()));

revoke all on mytube_sync from anon;
grant select, insert, update on mytube_sync to authenticated;
