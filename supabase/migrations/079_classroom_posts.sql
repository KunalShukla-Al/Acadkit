-- Classroom's materials for a class, read from its emails on the Mac (scripts/classroom.mjs) and
-- shown on the subject's page in Study. A row is a pointer: the title, when it was posted and a
-- link into Classroom, which keeps the post and its files. Numbered after 077 and 078 (#150).

create table if not exists public.classroom_posts (
  id uuid primary key default gen_random_uuid(),
  device_id text not null,
  -- The email's Message-ID: one row per post, however many copies of the email Mail keeps.
  message_id text not null check (length(message_id) between 1 and 300),
  kind text not null check (kind in ('material')),
  subject_code text check (length(subject_code) <= 20),
  class_name text check (length(class_name) <= 120),
  title text not null check (length(title) between 1 and 200),
  link text check (link ~ '^https://classroom\.google\.com/' and length(link) <= 300),
  posted_at timestamptz not null,
  unique (device_id, message_id)
);

create index if not exists classroom_posts_by_subject on public.classroom_posts (device_id, subject_code, posted_at desc);

-- The owner reads them and may hide one; only the Mac writes, as the service role. Each write
-- broadcasts on pin:<pin> (migration 056), so a new one shows without a reload.
alter table public.classroom_posts enable row level security;
drop policy if exists classroom_posts_owner_reads on public.classroom_posts;
create policy classroom_posts_owner_reads on public.classroom_posts
  for select to authenticated using (private.owns_device(device_id));
drop policy if exists classroom_posts_owner_hides on public.classroom_posts;
create policy classroom_posts_owner_hides on public.classroom_posts
  for delete to authenticated using (private.owns_device(device_id));
revoke all on public.classroom_posts from anon;
revoke insert, update on public.classroom_posts from authenticated;

do $$
declare
  op text;
begin
  foreach op in array array['insert', 'update', 'delete'] loop
    execute format('drop trigger if exists %I on public.classroom_posts', 'classroom_posts_broadcast_' || op);
    execute format(
      'create trigger %I after %s on public.classroom_posts referencing %s table as changed for each statement execute function private.broadcast_change()',
      'classroom_posts_broadcast_' || op, op, case op when 'delete' then 'old' else 'new' end
    );
  end loop;
end;
$$;

-- Reset (migration 068, last in 074) clears them with the rest of the account.
create or replace function private.reset_account(pin text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.owns_device(pin) then
    raise exception 'not your account' using errcode = '42501';
  end if;

  -- children first; subjects would cascade to the first three anyway
  delete from public.attendance where device_id = pin;
  delete from public.marks where device_id = pin;
  delete from public.timetable_slots where device_id = pin;
  delete from public.deadlines where device_id = pin;
  delete from public.plan_ticks where device_id = pin;
  delete from public.desk_progress where device_id = pin;
  delete from public.syllabus_progress where device_id = pin;
  delete from public.portal_snapshot_history where device_id = pin;
  delete from public.portal_snapshots where device_id = pin;
  delete from public.forecast_log where device_id = pin;
  delete from public.semester_archives where device_id = pin;
  delete from public.active_days where device_id = pin;
  delete from public.reading_now where device_id = pin;
  delete from public.suggestions where device_id = pin;
  delete from public.study_uploads where device_id = pin;
  delete from public.study_file_deletions where device_id = pin;
  delete from public.feed_tokens where device_id = pin;
  delete from public.money_entries where device_id = pin;
  delete from public.money_rules where device_id = pin;
  delete from public.money_upcoming where device_id = pin;
  delete from public.money_subscriptions where device_id = pin;
  delete from public.money_settings where device_id = pin;
  delete from public.classroom_posts where device_id = pin;
  delete from public.subjects where device_id = pin;
  delete from public.settings where device_id = pin;
end;
$$;
