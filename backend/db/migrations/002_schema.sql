-- Card Universe on PostgreSQL 18: schemas, helper functions and tables.
-- Firestore path -> table map is documented in docs/POSTGRES_MIGRATION.md.

create schema if not exists cu authorization cu_owner;
create schema if not exists cu_auth authorization cu_owner;
revoke all on schema cu, cu_auth from public;

set role cu_owner;

-- ---------------------------------------------------------------------------
-- Request identity. The API verifies the access token, then sets
-- request.jwt.claims (transaction-local) before switching to cu_player. This is
-- the same convention PostgREST and Supabase use, so the policies stay portable.
-- ---------------------------------------------------------------------------
create or replace function cu.claims() returns jsonb
language sql stable parallel safe set search_path = '' as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
$$;

create or replace function cu.uid() returns text
language sql stable parallel safe set search_path = '' as $$
  select nullif(cu.claims() ->> 'sub', '')
$$;

create or replace function cu.verified() returns boolean
language sql stable parallel safe set search_path = '' as $$
  select cu.uid() is not null and coalesce(cu.claims() ->> 'email_verified', 'false') = 'true'
$$;

-- Administrators are listed in a table instead of being hard-coded in rules.
create table if not exists cu.admins (
  email text primary key check (email = lower(email) and position('@' in email) > 1)
);
insert into cu.admins(email) values ('brineplaychannel@gmail.com') on conflict do nothing;

create or replace function cu.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select cu.verified() and exists (
    select 1 from cu.admins a where a.email = lower(cu.claims() ->> 'email'))
$$;

-- ---------------------------------------------------------------------------
-- Save snapshot helpers. A save is the same list of {k,v} localStorage entries
-- the website has always written to players/{uid}.items.
-- ---------------------------------------------------------------------------
create or replace function cu.items_shape_ok(items jsonb) returns boolean
language sql immutable parallel safe set search_path = '' as $$
  select jsonb_typeof(items) = 'array'
     and jsonb_array_length(items) <= 250
     and octet_length(items::text) <= 600000
     and not exists (
       select 1 from jsonb_array_elements(items) e
        where jsonb_typeof(e) <> 'object'
           or jsonb_typeof(e -> 'k') is distinct from 'string'
           or jsonb_typeof(e -> 'v') is distinct from 'string'
           or (select count(*) from jsonb_object_keys(e)) <> 2)
     and (select count(distinct e ->> 'k') from jsonb_array_elements(items) e)
         = jsonb_array_length(items)
$$;

-- The same key allowlist cloud-sync.js enforces. New writes from players must
-- pass it; imported legacy saves only need the structural check above.
create or replace function cu.items_allowed(items jsonb) returns boolean
language sql immutable parallel safe set search_path = '' as $$
  select cu.items_shape_ok(items)
     and octet_length(items::text) <= 360000
     and not exists (
       select 1 from jsonb_array_elements(items) e
        where not (
          (e ->> 'k') in ('cu-economy-v1','cu-profile','card-universe-app-language',
                          'card-universe-rules-language','card-universe-hand-layout','card-motion-mode')
          or (e ->> 'k') ~* '^card-universe-score-v1:[a-z0-9-]+:[a-z0-9-]*:[2-6]$'))
$$;

create or replace function cu.economy_entry(items jsonb) returns text
language sql immutable parallel safe set search_path = '' as $$
  select e ->> 'v'
    from jsonb_array_elements(case when jsonb_typeof(items) = 'array' then items else '[]'::jsonb end) e
   where e ->> 'k' = 'cu-economy-v1'
   limit 1
$$;

-- Coin balance inside the economy JSON, or null when absent/unreadable.
create or replace function cu.coins_of(items jsonb) returns bigint
language plpgsql immutable parallel safe set search_path = '' as $$
declare
  raw text := cu.economy_entry(items);
  doc jsonb;
  n numeric;
begin
  if raw is null or not pg_input_is_valid(raw, 'jsonb') then return null; end if;
  doc := raw::jsonb;
  if jsonb_typeof(doc) <> 'object' or jsonb_typeof(doc -> 'coins') is distinct from 'number' then return null; end if;
  n := (doc ->> 'coins')::numeric;
  if n <> trunc(n) or n < 0 or n > 9007199254740991 then return null; end if;
  return n::bigint;
end $$;

-- ---------------------------------------------------------------------------
-- players/{uid}  ->  cu.player_saves
-- ---------------------------------------------------------------------------
create table if not exists cu.player_saves (
  uid           text primary key check (uid ~ '^[A-Za-z0-9_-]{1,128}$'),
  version       smallint not null default 1 check (version = 1),
  items         jsonb not null default '[]' check (cu.items_shape_ok(items)),
  revision      bigint not null default 1 check (revision >= 1),
  saved_at      timestamptz not null default now(),
  last_gift     text check (char_length(last_gift) <= 180),
  -- Read-only mirror of the economy coin balance, for support and audits.
  coin_balance  bigint generated always as (cu.coins_of(items)) stored,
  created_at    timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- publicConfig/game  ->  cu.public_config
-- ---------------------------------------------------------------------------
create table if not exists cu.public_config (
  id             text primary key default 'game' check (id = 'game'),
  daily          text not null default 'balanced' check (daily in ('relaxed','balanced','challenge')),
  weekly         text not null default 'balanced' check (weekly in ('relaxed','balanced','challenge')),
  reward_percent integer not null default 100 check (reward_percent in (75,100,125,150)),
  announcement   text not null default '' check (char_length(announcement) <= 240),
  updated_at     timestamptz not null default now(),
  updated_by     text
);

-- ---------------------------------------------------------------------------
-- partyGiftLinks/{id}  ->  cu.party_gift_links
-- ---------------------------------------------------------------------------
create table if not exists cu.party_gift_links (
  id         uuid primary key,
  uid        text not null check (uid ~ '^[A-Za-z0-9_-]{1,128}$'),
  room       text not null check (room ~ '^[0-9]{8}$'),
  seat       text not null check (char_length(seat) between 1 and 128),
  name       text not null default '' check (char_length(name) <= 24),
  created_at timestamptz not null default now()
);
create index if not exists party_gift_links_created on cu.party_gift_links(created_at);

-- ---------------------------------------------------------------------------
-- coinGifts/{id}  ->  cu.coin_gifts
-- ---------------------------------------------------------------------------
create table if not exists cu.coin_gifts (
  id         text primary key,
  from_uid   text not null,
  to_uid     text not null,
  amount     integer not null check (amount between 1 and 1000000),
  mode       text not null check (mode in ('transfer','admin')),
  link       uuid not null,
  room       text not null,
  seat       text not null,
  from_name  text not null default '' check (char_length(from_name) <= 24),
  created_at timestamptz not null default now(),
  claimed_at timestamptz,
  check (from_uid <> to_uid),
  check (left(id, char_length(from_uid) + 1) = from_uid || '_'
         and substr(id, char_length(from_uid) + 2) ~ '^[0-9a-f-]{36}$')
);
create index if not exists coin_gifts_pending on cu.coin_gifts(to_uid) where claimed_at is null;

-- ---------------------------------------------------------------------------
-- Append-only economy audit: every server-side coin movement is recorded.
-- ---------------------------------------------------------------------------
create table if not exists cu.economy_audit (
  id          bigint generated always as identity primary key,
  at          timestamptz not null default now(),
  actor_uid   text,
  subject_uid text not null,
  kind        text not null,
  amount      bigint not null,
  ref         text,
  balance_before bigint,
  balance_after  bigint
);

create or replace function cu.forbid_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'cu/append-only: % is append-only', tg_table_name using errcode = '42501';
end $$;

drop trigger if exists economy_audit_append_only on cu.economy_audit;
create trigger economy_audit_append_only before update or delete on cu.economy_audit
  for each row execute function cu.forbid_change();

-- ---------------------------------------------------------------------------
-- Arena (server-authoritative). Documents keep the exact shape service.cjs
-- reads and writes, so the trusted game logic is reused without changes.
-- ---------------------------------------------------------------------------
create table if not exists cu.online_players (          -- onlinePlayers/{uid}
  uid text primary key, data jsonb not null, updated_at timestamptz not null default now());
create table if not exists cu.online_player_views (     -- onlinePlayers/{uid}/views/{id}
  uid text not null, match_id text not null, data jsonb not null,
  updated_at timestamptz not null default now(), primary key (uid, match_id));
create table if not exists cu.online_history (          -- onlinePlayers/{uid}/history/{id}
  uid text not null, match_id text not null, data jsonb not null,
  at bigint generated always as ((data ->> 'at')::bigint) stored,
  primary key (uid, match_id));
create index if not exists online_history_recent on cu.online_history(uid, at desc);
create table if not exists cu.online_season_scores (    -- onlineSeasons/{s}/scores/{uid}
  season text not null, uid text not null, data jsonb not null,
  primary key (season, uid));
create table if not exists cu.online_season_ranked (    -- onlineSeasons/{s}/ranked/{uid}
  season text not null, uid text not null, data jsonb not null,
  points integer generated always as ((data ->> 'points')::integer) stored,
  primary key (season, uid));
create index if not exists online_season_ranked_top on cu.online_season_ranked(season, points desc);
create table if not exists cu.online_matches (          -- onlineMatches/{id}
  id text primary key, data jsonb not null, updated_at timestamptz not null default now());
create table if not exists cu.online_queues (           -- onlineQueues/{key}
  id text primary key, data jsonb not null);
create table if not exists cu.online_tournaments (      -- onlineTournaments/{id}
  id text primary key, data jsonb not null);
create table if not exists cu.online_codes (            -- onlineCodes/{code}
  id text primary key, data jsonb not null);
create table if not exists cu.online_rank_limits (      -- onlineRankLimits/{day_pair}
  id text primary key, data jsonb not null);

reset role;
