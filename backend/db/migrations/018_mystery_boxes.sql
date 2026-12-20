-- Card Universe: mystery boxes and card packs.
--
-- A verified player opens a box through POST /v1/boxes/open (src/boxes.js). In one transaction as the player,
-- the API locks the player's save, checks the revision the device last synced (so a box is never opened on
-- top of progress the server has not seen), rolls the box on the server with the shared rules
-- (boxes/boxes-data.js), writes the new coins and items into the save and records the opening here.
--
-- cu.box_opens  one row per opening, keyed by the device's random request id. A request that is sent again
--               (for example after the answer was lost) finds its row and gets the same result back instead
--               of paying or rolling a second time. Players can read their own rows; only cu.box_record()
--               writes them, together with an economy_audit row.

set role cu_owner;

create table if not exists cu.box_opens (
  uid        text not null,
  id         text not null check (id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  box        text not null check (box ~ '^[a-z]{1,16}$'),
  cost       integer not null check (cost >= 0),
  refund     integer not null check (refund >= 0),
  result     jsonb not null,
  created_at timestamptz not null default now(),
  primary key (uid, id)
);
create index if not exists box_opens_uid_time on cu.box_opens (uid, created_at desc);
alter table cu.box_opens enable row level security;
alter table cu.box_opens force row level security;
revoke all on cu.box_opens from public;
drop policy if exists owner_all on cu.box_opens;
create policy owner_all on cu.box_opens for all to cu_owner using (true) with check (true);
drop policy if exists player_read_own on cu.box_opens;
create policy player_read_own on cu.box_opens for select to cu_player using (uid = cu.uid() and cu.verified());
grant select (uid, id, box, cost, refund, result, created_at) on cu.box_opens to cu_player;

drop trigger if exists box_opens_append_only on cu.box_opens;
create trigger box_opens_append_only before update or delete on cu.box_opens
  for each row execute function cu.forbid_change();

-- Record one opening for the calling player (the API calls this right after it wrote the save, in the same
-- transaction). A second row with the same id is refused by the primary key, so it can never pay twice.
create or replace function cu.box_record(p_id text, p_box text, p_cost integer, p_refund integer,
  p_balance_before bigint, p_balance_after bigint, p_result jsonb)
returns void
language plpgsql security definer set search_path = '' as $$
declare me text := cu.uid();
begin
  if me is null or not cu.verified() then perform cu.fail('cu/unauthenticated', 'Sign in with a verified email first.'); end if;
  insert into cu.box_opens(uid, id, box, cost, refund, result) values (me, p_id, p_box, p_cost, p_refund, p_result);
  insert into cu.economy_audit(actor_uid, subject_uid, kind, amount, ref, balance_before, balance_after)
    values (me, me, 'box-opened', p_refund - p_cost, p_box || ':' || p_id, p_balance_before, p_balance_after);
end $$;
revoke all on function cu.box_record(text, text, integer, integer, bigint, bigint, jsonb) from public;
grant execute on function cu.box_record(text, text, integer, integer, bigint, bigint, jsonb) to cu_player;

reset role;
