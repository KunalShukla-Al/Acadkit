-- The college's calendar for the semester (scripts/portal-check.mjs reads the portal's Academic
-- Calendar): each class day's order and each weekday holiday, which replace the weekday rotation.
-- Null until the Mac reads one with the check on; declared holidays still layer on top.

alter table settings add column if not exists calendar jsonb;
