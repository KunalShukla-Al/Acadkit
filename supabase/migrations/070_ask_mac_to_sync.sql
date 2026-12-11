-- Pull down on Study to make the Mac sync now. The app asks for a PIN it owns, and the request goes
-- to the Mac's private channel, mac:<pin>, as a delete's or an upload's does (054). The Mac runs a
-- tick at once (scripts/mac/watch.mjs), which syncs whatever changed.
--
-- The app still can't send on the channel itself (055): it can only ask through this function,
-- which sends one request and stores nothing. The owner's rights live in private, like
-- reset_account (068); the app calls the public function, which runs as the caller and hands over.

create or replace function private.ask_mac_to_sync(pin text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.owns_device(pin) then
    raise exception 'not your account' using errcode = '42501';
  end if;
  perform realtime.send(jsonb_build_object('kind', 'sync'), 'request', 'mac:' || pin, true);
end;
$$;

revoke all on function private.ask_mac_to_sync(text) from public, anon;
grant execute on function private.ask_mac_to_sync(text) to authenticated;

create or replace function public.ask_mac_to_sync(pin text) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  perform private.ask_mac_to_sync(pin);
end;
$$;

revoke all on function public.ask_mac_to_sync(text) from public, anon;
grant execute on function public.ask_mac_to_sync(text) to authenticated;
