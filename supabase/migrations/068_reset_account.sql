-- Settings → Data → Reset this account, as one transaction through every table the account owns
-- (docs/account.md). The app can't do it row by row: under row-level security it may not delete
-- portal_snapshot_history (only screenshot rows), forecast_log, active_days, reading_now or
-- suggestions. So the reset runs as the table owner, for a PIN the caller owns, and does nothing
-- but delete that PIN's rows.
--
-- Kept: device_owners (the sign-in), push_subscriptions (this phone's notifications), study_chunks
-- and the study-files bucket (they mirror the Mac's study folder), error_log and
-- sent_notifications (operational, not the account's data).
--
-- The owner's rights live in private (which the API doesn't serve), like owns_device (049); the
-- app calls the public function, which runs as the caller and hands over.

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
  delete from public.subjects where device_id = pin;
  delete from public.settings where device_id = pin;
end;
$$;

revoke all on function private.reset_account(text) from public, anon;
grant execute on function private.reset_account(text) to authenticated;

create or replace function public.reset_account(pin text) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  perform private.reset_account(pin);
end;
$$;

revoke all on function public.reset_account(text) from public, anon;
grant execute on function public.reset_account(text) to authenticated;
