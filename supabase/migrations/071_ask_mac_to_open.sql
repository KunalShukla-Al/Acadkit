-- Open on the Mac, from a file's long-press menu: the app asks for a PIN it owns, and one request
-- goes to the Mac's private channel, mac:<pin>, with the file's path in the study folder. The Mac
-- opens it as a double-click in the Finder would (scripts/mac/open.mjs), after checking the path
-- stays inside the study folder.
--
-- The path is checked here too: relative, no "." or ".." parts, no backslashes, at most 1024
-- characters. Like ask_mac_to_sync (070), the owner's rights live in private, and the app calls
-- the public function, which runs as the caller and hands over.

create or replace function private.ask_mac_to_open(pin text, path text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.owns_device(pin) then
    raise exception 'not your account' using errcode = '42501';
  end if;
  if path is null or path = '' or length(path) > 1024 or path like '/%' or position(E'\\' in path) > 0
     or ('/' || path || '/') ~ '/\.{1,2}/' or position('//' in path) > 0 then
    raise exception 'not a path in the study folder' using errcode = '22023';
  end if;
  perform realtime.send(jsonb_build_object('kind', 'open', 'path', path), 'request', 'mac:' || pin, true);
end;
$$;

revoke all on function private.ask_mac_to_open(text, text) from public, anon;
grant execute on function private.ask_mac_to_open(text, text) to authenticated;

create or replace function public.ask_mac_to_open(pin text, path text) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  perform private.ask_mac_to_open(pin, path);
end;
$$;

revoke all on function public.ask_mac_to_open(text, text) from public, anon;
grant execute on function public.ask_mac_to_open(text, text) to authenticated;
