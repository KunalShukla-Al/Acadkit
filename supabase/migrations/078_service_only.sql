-- What only the server touches, said by the grants as well as by having no policy.

-- sent_notifications is the reminder function's own log (service role).
-- No client reads or writes it, and now the grants say so too.
revoke all on public.sent_notifications from anon, authenticated;
comment on table public.sent_notifications is
  'Which reminders went out, written and read by send-reminders (service role) only.';

-- A trigger function runs as its trigger, whoever calls it: nothing needs to execute it by name.
revoke all on function private.desk_progress_keep_newer() from public, anon, authenticated;
