-- Card Universe on PostgreSQL 18: Arena season rewards, weekend tournament
-- prizes, private tables and player profiles.
--
-- Rewards: the trusted Arena service pays coins (and exclusive items, such as
-- the Diamond season table) through the existing gift path. cu.reward_grant()
-- adds a 'reward' row to cu.coin_gifts for the player; their device claims it
-- with cu.gift_claim() exactly like a coin gift, which adds the coins and the
-- items to the save in one transaction. A reward's id is derived from its
-- reference (for example 'season:2026-11:<uid>'), so it can never be paid twice.
--
-- cu.online_rooms  onlineRooms/{code}: a private table waiting for its players.
--
-- Profiles: each player's record per game (data.games) is filled in from their
-- match history once here, then kept up to date by every finished match.

set role cu_owner;

alter table cu.coin_gifts add column if not exists items text[] not null default '{}';
alter table cu.coin_gifts drop constraint if exists coin_gifts_mode_check;
alter table cu.coin_gifts add constraint coin_gifts_mode_check check (mode in ('transfer','admin','reward'));
alter table cu.coin_gifts drop constraint if exists coin_gifts_items_check;
alter table cu.coin_gifts add constraint coin_gifts_items_check check (
  cardinality(items) <= 8 and (mode = 'reward' or cardinality(items) = 0));
grant select (items) on cu.coin_gifts to cu_player;

-- Add shop items to the economy entry's owned list, keeping everything else.
create or replace function cu.with_items(p_items jsonb, p_add text[]) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare
  raw text := cu.economy_entry(p_items);
  doc jsonb;
  owned jsonb;
  result jsonb;
  x text;
begin
  if p_add is null or cardinality(p_add) = 0 then return p_items; end if;
  doc := case when raw is null then '{"version":1,"coins":300}'::jsonb else raw::jsonb end;
  owned := case when jsonb_typeof(doc -> 'owned') = 'array' then doc -> 'owned' else '[]'::jsonb end;
  foreach x in array p_add loop
    if not owned ? x then owned := owned || to_jsonb(x); end if;
  end loop;
  doc := jsonb_set(doc, '{owned}', owned, true);
  select coalesce(jsonb_agg(e order by e ->> 'k' collate "C"), '[]'::jsonb) into result
    from (
      select e from jsonb_array_elements(p_items) e where e ->> 'k' <> 'cu-economy-v1'
      union all
      select jsonb_build_object('k', 'cu-economy-v1', 'v', doc::text)
    ) s(e);
  return result;
end $$;

-- Claim one pending gift or reward exactly once (same rules as before, plus
-- reward items). Returns null when there is nothing to claim.
create or replace function cu.gift_claim(p_id text, p_expected_revision bigint)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me text := cu.uid();
  g cu.coin_gifts;
  s cu.player_saves;
  balance bigint;
  next_items jsonb;
  next_rev bigint;
begin
  if not cu.verified() then perform cu.fail('cu/unauthenticated', 'Sign in with a verified email first.'); end if;
  select * into g from cu.coin_gifts where id = p_id for update;
  if not found or g.to_uid <> me or g.claimed_at is not null then return null; end if;
  select * into s from cu.player_saves where uid = me for update;
  if not found or s.revision <> p_expected_revision then
    perform cu.fail('cu/conflict', 'Your account changed. Gift will be retried.');
  end if;
  balance := cu.gift_balance(s.items);
  if balance + g.amount > 9007199254740991 then perform cu.fail('cu/too-large', 'Coin balance is too large.'); end if;
  next_items := cu.with_items(cu.with_coins(s.items, balance + g.amount), g.items);
  if not cu.items_shape_ok(next_items) then perform cu.fail('cu/too-large', 'Account save exceeds the supported size.'); end if;
  update cu.player_saves set items = next_items, last_gift = p_id, saved_at = now()
   where uid = me returning revision into next_rev;
  update cu.coin_gifts set claimed_at = now() where id = p_id;
  insert into cu.economy_audit(actor_uid, subject_uid, kind, amount, ref, balance_before, balance_after)
    values (me, me, case g.mode when 'admin' then 'admin-grant-claimed' when 'reward' then 'reward-claimed' else 'gift-claimed' end,
            g.amount, p_id, balance, balance + g.amount);
  return jsonb_build_object('received', g.amount, 'name', g.from_name, 'items', next_items, 'revision', next_rev,
                            'reward', g.mode = 'reward', 'owned', to_jsonb(g.items));
end $$;

-- Issue a reward (trusted Arena service only). Idempotent per reference.
create or replace function cu.reward_grant(p_uid text, p_amount integer, p_items text[], p_name text, p_ref text)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  ref_hash text := md5('cu-reward:' || p_ref);
  gid text;
  n integer;
begin
  if p_uid is null or p_uid !~ '^[A-Za-z0-9_-]{1,128}$' or p_uid = 'cu-rewards' then perform cu.fail('cu/invalid', 'Invalid reward player.'); end if;
  if p_amount is null or p_amount < 1 or p_amount > 1000000 then perform cu.fail('cu/invalid', 'Invalid reward amount.'); end if;
  if p_ref is null or char_length(p_ref) not between 1 and 300 then perform cu.fail('cu/invalid', 'Invalid reward reference.'); end if;
  gid := 'cu-rewards_' || substr(ref_hash, 1, 8) || '-' || substr(ref_hash, 9, 4) || '-' || substr(ref_hash, 13, 4)
         || '-' || substr(ref_hash, 17, 4) || '-' || substr(ref_hash, 21, 12);
  insert into cu.coin_gifts(id, from_uid, to_uid, amount, mode, link, room, seat, from_name, items)
    values (gid, 'cu-rewards', p_uid, p_amount, 'reward', substr(gid, 12)::uuid, '', '', left(coalesce(p_name, 'Reward'), 24), coalesce(p_items, '{}'))
    on conflict (id) do nothing;
  get diagnostics n = row_count;
  if n > 0 then
    insert into cu.economy_audit(actor_uid, subject_uid, kind, amount, ref)
      values ('cu-rewards', p_uid, 'reward-issued', p_amount, gid);
  end if;
  return n > 0;
end $$;

create table if not exists cu.online_rooms (            -- onlineRooms/{code}
  id text primary key, data jsonb not null, updated_at timestamptz not null default now());
alter table cu.online_rooms enable row level security;
alter table cu.online_rooms force row level security;
revoke all on cu.online_rooms from public;
drop policy if exists owner_all on cu.online_rooms;
create policy owner_all on cu.online_rooms for all to cu_owner using (true) with check (true);
drop policy if exists arena_all on cu.online_rooms;
create policy arena_all on cu.online_rooms for all to cu_arena using (true) with check (true);
grant select, insert, update on cu.online_rooms to cu_arena;

-- Per-game records for profiles, from the history kept so far.
update cu.online_players p set data = p.data || jsonb_build_object('games', g.games)
  from (
    select uid, jsonb_object_agg(game, jsonb_build_object('p', played, 'w', won)) as games
      from (select uid, data ->> 'game' as game, count(*)::int as played,
                   count(*) filter (where data ->> 'outcome' = 'win')::int as won
              from cu.online_history where data ->> 'game' is not null group by uid, data ->> 'game') h
     group by uid
  ) g
 where p.uid = g.uid and not (p.data ? 'games');

revoke all on function cu.with_items(jsonb, text[]) from public;
revoke all on function cu.reward_grant(text, integer, text[], text, text) from public;
grant execute on function cu.gift_claim(text, bigint) to cu_player;
grant execute on function cu.reward_grant(text, integer, text[], text, text) to cu_arena;

reset role;
