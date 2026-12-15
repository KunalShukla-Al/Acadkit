-- Two-step sign-in (migration 077): an account with a verified authenticator
-- gets its data only in a session that has given a code (aal2). One
-- transaction, rolled back at the end; it never touches the hosted project.

begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(11);

insert into auth.users (id, aud, role, email) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'authenticated', 'authenticated', 'a@mfa.test');
insert into device_owners (device_id, user_id) values ('1111', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
insert into subjects (device_id, code, name, credits, type) values ('1111', '21CSC202J', 'Operating Systems', 4, 'theory');

-- No authenticator yet: the password's session is enough.
set local role authenticated;
set local request.jwt.claims to '{"sub": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "role": "authenticated", "aal": "aal1"}';
select is((select count(*) from subjects)::int, 1, 'without an authenticator, a password session reads its subjects');

-- A set-up that was never confirmed doesn't count.
reset role;
insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at)
  values (gen_random_uuid(), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'half done', 'totp', 'unverified', now(), now());
set local role authenticated;
select is((select count(*) from subjects)::int, 1, 'an unconfirmed authenticator changes nothing');

-- A verified authenticator: the password's session gets nothing.
reset role;
insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at)
  values (gen_random_uuid(), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'AcadKit', 'totp', 'verified', now(), now());
set local role authenticated;
select is(private.owns_device('1111'), false, 'without its code, the account owns no PIN');
select is((select count(*) from subjects)::int, 0, 'without its code, no subjects');
select is((select count(*) from device_owners)::int, 0, 'without its code, not even the list of PINs');
select throws_ok(
  $$insert into subjects (device_id, code, name, credits, type) values ('1111', 'X', 'Planted', 3, 'theory')$$,
  '42501', null, 'without its code, nothing can be written'
);
select throws_ok(
  $$select private.reset_account('1111')$$,
  '42501', null, 'without its code, the account cannot be reset'
);

-- The same account after its code: everything is back.
set local request.jwt.claims to '{"sub": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "role": "authenticated", "aal": "aal2"}';
select is(private.owns_device('1111'), true, 'with its code, the account owns its PIN');
select is((select count(*) from subjects)::int, 1, 'with its code, its subjects');
select is((select count(*) from device_owners)::int, 1, 'with its code, its PINs');

-- No client can touch the reminders' log (migration 078).
select throws_ok($$select * from sent_notifications$$, '42501', null, 'sent_notifications is the service role''s alone');

select * from finish();
rollback;
