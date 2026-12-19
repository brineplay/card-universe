-- Card Universe on PostgreSQL 18: moving a device's progress to the new address.
-- When the game moves from its old address (GitHub Pages) to carduniverse.app,
-- the browser keeps the old address's storage separate, so a guest who never
-- signed in would lose their progress. The old page uploads its storage once
-- (cu.handoff_put) and opens the new address with the returned id; the new page
-- takes it (cu.handoff_take). An id is 244 random bits, works once and expires
-- after an hour. Nobody can list or read handoffs any other way.

set role cu_owner;

create table if not exists cu.handoffs (
  id         text primary key check (id ~ '^[0-9a-f]{64}$'),
  items      jsonb not null,
  created_at timestamptz not null default now()
);
alter table cu.handoffs enable row level security;
alter table cu.handoffs force row level security;
revoke all on cu.handoffs from public;
drop policy if exists owner_all on cu.handoffs;
create policy owner_all on cu.handoffs for all to cu_owner using (true) with check (true);

create or replace function cu.handoff_put(p_items jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare v_id text;
begin
  if jsonb_typeof(p_items) is distinct from 'array'
     or jsonb_array_length(p_items) = 0
     or jsonb_array_length(p_items) > 500
     or octet_length(p_items::text) > 2000000
     or exists (select 1 from jsonb_array_elements(p_items) e
                 where jsonb_typeof(e) <> 'object'
                    or jsonb_typeof(e -> 'k') is distinct from 'string'
                    or jsonb_typeof(e -> 'v') is distinct from 'string'
                    or length(e ->> 'k') > 200
                    or (select count(*) from jsonb_object_keys(e)) <> 2) then
    perform cu.fail('cu/invalid', 'Invalid progress.');
  end if;
  delete from cu.handoffs where created_at < now() - interval '1 hour';
  v_id := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into cu.handoffs(id, items) values (v_id, p_items);
  return v_id;
end $$;

create or replace function cu.handoff_take(p_id text) returns jsonb
language sql security definer set search_path = '' as $$
  delete from cu.handoffs where id = p_id and created_at >= now() - interval '1 hour' returning items;
$$;

revoke all on function cu.handoff_put(jsonb), cu.handoff_take(text) from public;
grant execute on function cu.handoff_put(jsonb), cu.handoff_take(text) to cu_anon;

reset role;
