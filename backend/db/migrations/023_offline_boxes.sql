-- Card Universe 7.5.1: mystery boxes and card packs without a connection.
--
-- While a verified player is online, the API hands their devices a few sealed draws per box
-- (POST /v1/boxes/draws, src/boxes.js): the rarities of a future opening, rolled here with the box's odds.
-- An opening made on a device without a connection must use the next unused draw, so turning the connection
-- off (or clearing the app and signing in again) can never re-roll a box: the server keeps handing out the
-- same unused draws until they are used, and each draw is used once, oldest first, so a draw cannot be
-- skipped either. When the device is back online it reports each offline opening
-- (POST /v1/boxes/offline); the API checks it against its draw and the box rules, makes sure the cloud save
-- holds it exactly once, and records it here and in cu.box_opens / cu.economy_audit.
--
-- cu.box_draws  one row per sealed draw, in the order they must be used (created_at). used_at / used_by: when
--               and by which opening it was used.

set role cu_owner;

create table if not exists cu.box_draws (
  uid        text not null,
  id         text not null check (id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  box        text not null check (box ~ '^[a-z]{1,16}$'),
  rarities   jsonb not null check (jsonb_typeof(rarities) = 'array'),
  created_at timestamptz not null default clock_timestamp(),
  used_at    timestamptz,
  used_by    text,
  primary key (uid, id)
);
create index if not exists box_draws_unused on cu.box_draws (uid, box, created_at) where used_at is null;
alter table cu.box_draws enable row level security;
alter table cu.box_draws force row level security;
revoke all on cu.box_draws from public;
drop policy if exists owner_all on cu.box_draws;
create policy owner_all on cu.box_draws for all to cu_owner using (true) with check (true);
drop policy if exists player_read_own on cu.box_draws;
create policy player_read_own on cu.box_draws for select to cu_player using (uid = cu.uid() and cu.verified());
drop policy if exists player_insert_own on cu.box_draws;
create policy player_insert_own on cu.box_draws for insert to cu_player
  with check (uid = cu.uid() and cu.verified() and used_at is null);
drop policy if exists player_use_own on cu.box_draws;
create policy player_use_own on cu.box_draws for update to cu_player
  using (uid = cu.uid() and cu.verified() and used_at is null)
  with check (uid = cu.uid() and cu.verified() and used_at is not null);
grant select (uid, id, box, rarities, created_at, used_at, used_by) on cu.box_draws to cu_player;
grant insert (uid, id, box, rarities) on cu.box_draws to cu_player;
grant update (used_at, used_by) on cu.box_draws to cu_player;

-- Record one offline opening for the calling player, like cu.box_record() (018) but with its own audit kind,
-- so offline openings can be told apart. A second row with the same id is refused by the primary key.
create or replace function cu.box_record_offline(p_id text, p_box text, p_cost integer, p_refund integer,
  p_balance_before bigint, p_balance_after bigint, p_result jsonb)
returns void
language plpgsql security definer set search_path = '' as $$
declare me text := cu.uid();
begin
  if me is null or not cu.verified() then perform cu.fail('cu/unauthenticated', 'Sign in with a verified email first.'); end if;
  insert into cu.box_opens(uid, id, box, cost, refund, result) values (me, p_id, p_box, p_cost, p_refund, p_result);
  insert into cu.economy_audit(actor_uid, subject_uid, kind, amount, ref, balance_before, balance_after)
    values (me, me, 'box-opened-offline', p_refund - p_cost, p_box || ':' || p_id, p_balance_before, p_balance_after);
end $$;
revoke all on function cu.box_record_offline(text, text, integer, integer, bigint, bigint, jsonb) from public;
grant execute on function cu.box_record_offline(text, text, integer, integer, bigint, bigint, jsonb) to cu_player;

reset role;
