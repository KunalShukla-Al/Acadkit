-- Money (docs/money.md): what I spend and receive. The Mac writes what ICICI's texts, emails and
-- statements say (scripts/lib/money.mjs), and the phone writes what I log by hand. Only the parsed
-- fields are stored: never a message's text, and never a balance.

create table if not exists money_entries (
  id uuid primary key default gen_random_uuid(),
  device_id text not null,
  -- One payment, one key, whichever source brings it first (entryKey, packages/core/src/icici.ts):
  -- its bank reference, or else its account, direction, day, amount and the start of its name.
  -- A payment logged by hand is `manual:<id>`.
  key text not null check (length(key) between 1 and 200),
  -- `cash` is the wallet: cash spent, logged by hand.
  account text not null check (account in ('savings', 'credit', 'cash')),
  direction text not null check (direction in ('out', 'in')),
  kind text not null check (kind in (
    'upi', 'card', 'autopay', 'standing', 'bill', 'emi', 'transfer', 'cash', 'deposit', 'interest', 'charge', 'refund'
  )),
  date date not null,
  amount_paise bigint not null check (amount_paise > 0),
  -- Who was paid, or who paid, as ICICI writes it.
  party text not null check (length(party) between 1 and 120),
  -- A reversal names the key of the payment it undoes.
  reverses text check (length(reverses) <= 200),
  source text not null check (source in ('text', 'email', 'statement', 'manual')),
  -- Null until set on this entry: its name's rule decides (money_rules).
  category text check (length(category) between 1 and 40),
  monthly boolean,
  -- Null until asked or set.
  one_off boolean,
  -- The payment a credit pays back.
  settles uuid references money_entries (id) on delete set null,
  note text check (length(note) <= 280),
  -- When the text or email arrived, or when I logged it.
  logged_at timestamptz not null default now(),
  unique (device_id, key)
);

create index if not exists money_entries_by_date on money_entries (device_id, date);

-- What one tap teaches about a name, under every spelling that starts the same (partyKey): its
-- category, whether it's paid monthly, and the person it is. Two spellings of one person share the
-- person's name, and so one balance.
create table if not exists money_rules (
  device_id text not null,
  party_key text not null check (length(party_key) between 1 and 120),
  category text check (length(category) between 1 and 40),
  monthly boolean,
  person text check (length(person) between 1 and 80),
  primary key (device_id, party_key)
);

-- Payments announced but not yet taken, keyed like an entry: one however many texts announce it.
create table if not exists money_upcoming (
  device_id text not null,
  key text not null check (length(key) between 1 and 200),
  due date not null,
  amount_paise bigint not null check (amount_paise > 0),
  party text not null check (length(party) between 1 and 120),
  primary key (device_id, key)
);

-- Standing instructions (`si:<id>`) and UPI mandates (`mandate:<name>`).
create table if not exists money_subscriptions (
  device_id text not null,
  ref text not null check (length(ref) between 1 and 200),
  party text not null check (length(party) between 1 and 120),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  -- In the currency's smallest unit (paise, cents); null when there's no ceiling.
  max_amount bigint check (max_amount > 0),
  frequency text not null check (frequency in ('monthly', 'yearly', 'as presented', 'other')),
  starts date,
  ends date,
  -- When ICICI said it was cancelled or paused.
  ended_on date,
  primary key (device_id, ref)
);

create table if not exists money_settings (
  device_id text primary key,
  budget_paise bigint check (budget_paise > 0),
  categories text[] not null default array[
    'Food out', 'Groceries', 'Travel', 'Shopping', 'Bills & subscriptions', 'Smokes & drinks', 'People', 'Study', 'Other'
  ] check (cardinality(categories) between 1 and 30),
  -- On, the card's own spends count and paying its bill is a transfer. Off while the card is
  -- paused (until Aug 2027), paying its bill counts as an EMI.
  card_in_use boolean not null default false
);

-- The owner reads and writes every Money row; the Mac writes as the service role. Each write
-- broadcasts on pin:<pin> (migration 056).
do $$
declare
  t text;
  op text;
begin
  foreach t in array array['money_entries', 'money_rules', 'money_upcoming', 'money_subscriptions', 'money_settings'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_owner', t);
    execute format(
      'create policy %I on public.%I for all to authenticated using (private.owns_device(device_id)) with check (private.owns_device(device_id))',
      t || '_owner', t
    );
    foreach op in array array['insert', 'update', 'delete'] loop
      execute format('drop trigger if exists %I on public.%I', t || '_broadcast_' || op, t);
      execute format(
        'create trigger %I after %s on public.%I referencing %s table as changed for each statement execute function private.broadcast_change()',
        t || '_broadcast_' || op, op, t, case op when 'delete' then 'old' else 'new' end
      );
    end loop;
  end loop;
end;
$$;

-- Reset this account (migration 068), now with the Money rows.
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
  delete from public.subjects where device_id = pin;
  delete from public.settings where device_id = pin;
end;
$$;
