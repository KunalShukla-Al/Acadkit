-- A payment the Mac's model proposes (migration 081): a suggestion of its own kind, which the
-- owner settles like any other.

begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(3);

insert into auth.users (id, aud, role, email) values
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'authenticated', 'authenticated', 'b@payments.test');
insert into device_owners (device_id, user_id) values ('2222', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');

select lives_ok(
  $$insert into suggestions (device_id, key, kind, payload, source, evidence) values
    ('2222', 'payment:aaaa', 'payment', '{"paise": 125050, "party": "A CAFE"}', 'money:text', 'A text at 14:40, read by this Mac''s model')$$,
  'the Mac proposes a payment'
);
select throws_ok(
  $$insert into suggestions (device_id, key, kind, payload) values ('2222', 'x', 'invoice', '{}')$$,
  '23514', null, 'a kind it does not know is refused'
);

set local role authenticated;
set local request.jwt.claims = '{"sub": "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", "role": "authenticated", "aal": "aal1"}';

update suggestions set status = 'accepted', decided_at = now() where key = 'payment:aaaa';
select is((select status from suggestions where key = 'payment:aaaa'), 'accepted', 'the owner adds it');

select * from finish();
rollback;
