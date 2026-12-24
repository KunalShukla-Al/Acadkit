-- Money is gone from the app, the Mac and the connector: its tables, its payment suggestions, its
-- sent reminders and the assistant key's Money switch go with it. The daily tracker had no tables.

drop table if exists public.money_entries, public.money_rules, public.money_upcoming,
  public.money_subscriptions, public.money_settings;

delete from public.suggestions where kind = 'payment';
alter table public.suggestions drop constraint if exists suggestions_kind_check;
alter table public.suggestions add constraint suggestions_kind_check check (kind in ('deadline', 'plan', 'paper'));

delete from public.sent_notifications
  where kind in ('money_unread', 'money_proposal', 'money_statement', 'money_pace', 'money_week', 'money_card');

-- The switch was the one thing an owner could update on a key.
drop policy if exists feed_tokens_owner_update on public.feed_tokens;
alter table public.feed_tokens drop column if exists money;

-- Reset this account (migration 079), without the Money rows.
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
  delete from public.classroom_posts where device_id = pin;
  delete from public.subjects where device_id = pin;
  delete from public.settings where device_id = pin;
end;
$$;
