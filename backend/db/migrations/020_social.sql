-- Card Universe 7.3 on PostgreSQL 18: social features.
--
-- cu.social_profiles   one row per player who used the friends screen or was
--                      seen online: privacy settings, pinned friends, outgoing
--                      friend requests, a small activity feed (local wins and
--                      achievements, at most 12 entries) and last_seen.
--                      last_seen is written when a player goes offline, at most
--                      once every 10 minutes (presence itself lives in the API's
--                      memory, never in the database).
-- cu.arena_replays     onlineReplays/{uid}/{matchId}: the compact action log of
--                      a finished Arena match (seed, moves, end, final-state
--                      hash; deflated), one row per player. At most 20 per
--                      player: older rows are removed by a trigger.
-- cu.replay_shares     replayShares/{token}: share links a player made for one
--                      of their replays (revoked links keep the row, marked).
-- cu.club_reports      also takes reports about an Arena opponent (kind
--                      'player', no club), reviewed in the same admin queue.
-- cu.push_for_user()   the push subscriptions of one player, for challenge
--                      notifications sent by the API (cu_arena only).
--
-- Everything is written by the trusted API as cu_arena. A player may read only
-- their own social profile and replays.

set role cu_owner;

create table if not exists cu.social_profiles (
  uid        text primary key check (char_length(uid) between 1 and 128),
  data       jsonb not null default '{}'::jsonb check (jsonb_typeof(data) = 'object' and pg_column_size(data) <= 16384),
  last_seen  timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists cu.arena_replays (              -- onlineReplays/{uid}/{matchId}
  uid        text not null check (char_length(uid) between 1 and 128),
  match_id   text not null check (match_id ~ '^[0-9a-f-]{36}$'),
  data       jsonb not null check (pg_column_size(data) <= 65536),
  at         bigint generated always as ((data ->> 'at')::bigint) stored,
  primary key (uid, match_id)
);
create index if not exists arena_replays_recent on cu.arena_replays(uid, at desc);

create table if not exists cu.replay_shares (              -- replayShares/{token}
  id   text primary key check (id ~ '^[A-Za-z0-9]{12}$'),
  data jsonb not null
);

do $$
declare t text;
begin
  foreach t in array array['social_profiles','arena_replays','replay_shares'] loop
    execute format('alter table cu.%I enable row level security', t);
    execute format('alter table cu.%I force row level security', t);
    execute format('revoke all on cu.%I from public', t);
    execute format('drop policy if exists owner_all on cu.%I', t);
    execute format('create policy owner_all on cu.%I for all to cu_owner using (true) with check (true)', t);
    execute format('drop policy if exists arena_all on cu.%I', t);
    execute format('create policy arena_all on cu.%I for all to cu_arena using (true) with check (true)', t);
  end loop;
  foreach t in array array['social_profiles','arena_replays'] loop
    execute format('grant select on cu.%I to cu_player', t);
    execute format('drop policy if exists player_read_own on cu.%I', t);
    execute format('create policy player_read_own on cu.%I for select to cu_player using (uid = cu.uid() and cu.verified())', t);
  end loop;
end $$;
grant select, insert, update on cu.social_profiles, cu.replay_shares to cu_arena;
grant select, insert, update, delete on cu.arena_replays to cu_arena;

-- Keep the newest 20 replays of a player.
create or replace function cu.replays_cap() returns trigger
language plpgsql set search_path = '' as $$
begin
  delete from cu.arena_replays r
   where r.uid = new.uid
     and r.match_id not in (select x.match_id from cu.arena_replays x where x.uid = new.uid order by x.at desc, x.match_id desc limit 20);
  return null;
end $$;
revoke all on function cu.replays_cap() from public;
drop trigger if exists replays_cap on cu.arena_replays;
create trigger replays_cap after insert on cu.arena_replays for each row execute function cu.replays_cap();

-- Reports about an Arena opponent go to the club report queue without a club.
alter table cu.club_reports alter column club_id drop not null;
alter table cu.club_reports drop constraint if exists club_reports_kind_check;
alter table cu.club_reports add constraint club_reports_kind_check check (kind in ('club', 'member', 'message', 'player'));
alter table cu.club_reports drop constraint if exists club_reports_player_check;
alter table cu.club_reports add constraint club_reports_player_check
  check ((kind = 'player') = (club_id is null) and (kind <> 'player' or target_uid is not null));
create unique index if not exists club_reports_player_once on cu.club_reports(reporter, target_uid)
  where status = 'open' and kind = 'player';

-- Challenge notifications: the push subscriptions of one player.
create or replace function cu.push_for_user(p_uid text)
returns table(endpoint text, p256dh text, auth text, lang text)
language sql security definer set search_path = '' as $$
  select s.endpoint, s.p256dh, s.auth, s.lang from cu.push_subscriptions s
   where s.uid = p_uid order by s.updated_at desc limit 5
$$;
revoke all on function cu.push_for_user(text) from public;
grant execute on function cu.push_for_user(text) to cu_arena;

reset role;
