-- Money's goals (migration 080): a list on the settings row, held to its shape and size,
-- and the owner's to write.

begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(5);

insert into auth.users (id, aud, role, email) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'authenticated', 'authenticated', 'a@goals.test');
insert into device_owners (device_id, user_id) values ('1111', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
insert into money_settings (device_id) values ('1111');

select is((select goals from money_settings where device_id = '1111'), '[]'::jsonb, 'a settings row starts with no goals');

set local role authenticated;
set local request.jwt.claims = '{"sub": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "role": "authenticated", "aal": "aal1"}';

select lives_ok(
  $$update money_settings set goals = '[{"id": "g1", "name": "Laptop", "target_paise": 6000000, "monthly_paise": 2000000, "from": "2026-10-01", "saved_paise": 0}]' where device_id = '1111'$$,
  'the owner sets a goal'
);
select throws_ok($$update money_settings set goals = '{"id": "g1"}' where device_id = '1111'$$, '23514', null, 'goals are a list');
select throws_ok(
  $$update money_settings set goals = (select jsonb_agg(jsonb_build_object('id', i)) from generate_series(1, 21) i) where device_id = '1111'$$,
  '23514', null, 'at most 20 of them'
);
select throws_ok($$update money_settings set goals = null where device_id = '1111'$$, '23502', null, 'never null');

select * from finish();
rollback;
