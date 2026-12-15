-- Two-step sign-in, enforced by the database. An account with a verified
-- authenticator owns its PINs only in a session that has given a code
-- (the token's aal is aal2), so a password alone reads and writes nothing.
-- private.owns_device backs every owner policy, the realtime topics, the
-- study files' storage policies and the account RPCs, so one check here
-- covers them all. device_owners checks it too, so such a session can't
-- even list its PINs.

create or replace function private.second_factor_ok()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  -- CASE settles the order: a session that gave its code never reads the factors.
  select case
    when (select auth.jwt()) ->> 'aal' = 'aal2' then true
    else not exists (
      select 1 from auth.mfa_factors f
      where f.user_id = (select auth.uid()) and f.status = 'verified'
    )
  end;
$$;

revoke all on function private.second_factor_ok() from public, anon;
grant execute on function private.second_factor_ok() to authenticated, service_role;

create or replace function private.owns_device(device text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.device_owners
    where device_id = device and user_id = (select auth.uid())
  ) and private.second_factor_ok();
$$;

alter policy own_device_select on public.device_owners
  using (user_id = (select auth.uid()) and (select private.second_factor_ok()));
alter policy own_device_insert on public.device_owners
  with check (user_id = (select auth.uid()) and (select private.second_factor_ok()));
alter policy own_device_delete on public.device_owners
  using (user_id = (select auth.uid()) and (select private.second_factor_ok()));
