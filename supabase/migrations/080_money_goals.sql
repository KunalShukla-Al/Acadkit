-- Savings goals on Money's settings row (docs/money.md): each is set aside on the 1st like a
-- monthly payment. The app checks each goal's fields; the table holds the list to an array of
-- at most 20, in at most 16 KB.
alter table public.money_settings add column if not exists goals jsonb not null default '[]'::jsonb;

alter table public.money_settings drop constraint if exists money_settings_goals_check;
alter table public.money_settings add constraint money_settings_goals_check check (
  case when jsonb_typeof(goals) = 'array' then jsonb_array_length(goals) <= 20 and pg_column_size(goals) <= 16384 else false end
);
