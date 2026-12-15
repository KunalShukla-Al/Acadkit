-- The portal check (scripts/portal-check.mjs): my attendance against the portal's at 13:00 and
-- 18:00, read on the Mac. Off until I turn it on. "shadow" only reports what it finds; "on" also
-- saves the portal's numbers as snapshots and shows my own count with the portal's beside it.

alter table settings
  add column if not exists portal_check text not null default 'off'
  check (portal_check in ('off', 'shadow', 'on'));
