-- Card Universe 7.3 on PostgreSQL 18: monthly championships.
--
-- Document tables (keys + data jsonb, like the Arena's), written only by the
-- trusted service (cu_arena, backend/arena/championship.cjs) through the
-- document store (src/arena-store.js routes):
--   cu.champ_events    champs/{YYYY-MM_game}       a championship: schedule,
--                                                   status, pause, qualified
--                                                   players, check-ins, brackets
--   cu.champ_entries   champEntries/{champ}/{uid}  a player's entry: division,
--                                                   points, W/D/L, counters
--   cu.champ_players   champPlayers/{uid}          trophy cabinet and record
--   cu.champ_limits    champLimits/{key}           pair counters (anti-collusion)
--   cu.champ_log       champLog/{uuid}             append-only audit rows
--   cu.champ_disputes  champDisputes/{id}          reports about a match
-- Players may read their own entries and cabinet (RLS, owner-scoped); every
-- other read goes through the API, which never returns account ids.
--
-- Standings are kept on write: generated columns of champ_entries carry the
-- points and tie-breaks, and one index answers "top N of a division" and
-- "how many are ahead of me" without scanning.
--
-- Realtime: a championship change sends topic 'champ:<YYYY-MM>' (t 'champ')
-- unless only its sweep time moved; a player's entry or cabinet sends a
-- per-player notice (t 'champ'). Notices carry no data.
-- Nothing existing is changed: no player data is touched by this migration.

set role cu_owner;

create table if not exists cu.champ_events (               -- champs/{id}
  id         text primary key check (id ~ '^\d{4}-\d{2}_[a-z0-9-]{1,24}$'),
  data       jsonb not null,
  updated_at timestamptz not null default now(),
  month      text generated always as (data ->> 'month') stored,
  game       text generated always as (data ->> 'game') stored,
  status     text generated always as (data ->> 'status') stored
);
create index if not exists champ_events_month on cu.champ_events(month, status);
create index if not exists champ_events_history on cu.champ_events(game, month desc) where status in ('finished', 'cancelled');

create table if not exists cu.champ_entries (              -- champEntries/{champ}/{uid}
  champ_id   text not null check (champ_id ~ '^\d{4}-\d{2}_[a-z0-9-]{1,24}$'),
  uid        text not null check (char_length(uid) between 1 and 128),
  data       jsonb not null,
  updated_at timestamptz not null default now(),
  division   text generated always as (data ->> 'division') stored,
  points     integer generated always as (coalesce((data ->> 'points')::integer, 0)) stored,
  wins       integer generated always as (coalesce((data ->> 'wins')::integer, 0)) stored,
  counted    integer generated always as (coalesce((data ->> 'counted')::integer, 0)) stored,
  reached    bigint generated always as (coalesce((data ->> 'reached')::bigint, 0)) stored,
  dq         boolean generated always as (coalesce((data ->> 'dq')::boolean, false)) stored,
  primary key (champ_id, uid)
);
create index if not exists champ_entries_rank on cu.champ_entries(champ_id, division, points desc, wins desc, reached, uid) where not dq;
create index if not exists champ_entries_uid on cu.champ_entries(uid, champ_id);

create table if not exists cu.champ_players (              -- champPlayers/{uid}
  uid        text primary key check (char_length(uid) between 1 and 128),
  data       jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists cu.champ_limits (               -- champLimits/{key}
  id   text primary key check (char_length(id) <= 120),
  data jsonb not null,
  day  text generated always as (data ->> 'day') stored
);
create index if not exists champ_limits_day on cu.champ_limits(day);

create table if not exists cu.champ_log (                  -- champLog/{uuid}
  id       text primary key check (id ~ '^[0-9a-f-]{36}$'),
  data     jsonb not null,
  at       timestamptz not null default now(),
  champ_id text generated always as (data ->> 'champ') stored,
  kind     text generated always as (data ->> 'kind') stored
);
create index if not exists champ_log_champ on cu.champ_log(champ_id, at desc);
drop trigger if exists champ_log_append_only on cu.champ_log;
create trigger champ_log_append_only before update or delete on cu.champ_log
  for each row execute function cu.forbid_change();

create table if not exists cu.champ_disputes (             -- champDisputes/{id}
  id         text primary key check (id ~ '^[0-9a-f]{32}$'),
  data       jsonb not null,
  updated_at timestamptz not null default now(),
  status     text generated always as (data ->> 'status') stored,
  at         bigint generated always as (coalesce((data ->> 'at')::bigint, 0)) stored
);
create index if not exists champ_disputes_status on cu.champ_disputes(status, at desc);

do $$
declare t text;
begin
  foreach t in array array['champ_events','champ_entries','champ_players','champ_limits','champ_log','champ_disputes'] loop
    execute format('alter table cu.%I enable row level security', t);
    execute format('alter table cu.%I force row level security', t);
    execute format('revoke all on cu.%I from public', t);
    execute format('drop policy if exists owner_all on cu.%I', t);
    execute format('create policy owner_all on cu.%I for all to cu_owner using (true) with check (true)', t);
    execute format('drop policy if exists arena_all on cu.%I', t);
    execute format('create policy arena_all on cu.%I for all to cu_arena using (true) with check (true)', t);
    execute format('grant select, insert, update on cu.%I to cu_arena', t);
  end loop;
  -- A player reads only their own entries and cabinet (verified accounts, like the Arena tables).
  foreach t in array array['champ_entries','champ_players'] loop
    execute format('grant select on cu.%I to cu_player', t);
    execute format('drop policy if exists player_read_own on cu.%I', t);
    execute format('create policy player_read_own on cu.%I for select to cu_player using (uid = cu.uid() and cu.verified())', t);
  end loop;
end $$;
grant delete on cu.champ_limits to cu_arena;

create or replace function cu.notify_champ() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_table_name = 'champ_events' then
    perform pg_notify('cu_events', jsonb_build_object('topic', 'champ:' || new.month, 't', 'champ', 'id', new.id)::text);
  elsif tg_table_name = 'champ_entries' then
    perform pg_notify('cu_events', jsonb_build_object('u', new.uid, 't', 'champ', 'id', new.champ_id)::text);
  else
    perform pg_notify('cu_events', jsonb_build_object('u', new.uid, 't', 'champ')::text);
  end if;
  return null;
end $$;
revoke all on function cu.notify_champ() from public;

drop trigger if exists notify_champ on cu.champ_events;
create trigger notify_champ after insert on cu.champ_events for each row execute function cu.notify_champ();
-- The finals sweep moves sweepAt every minute; that alone is not news.
drop trigger if exists notify_champ_update on cu.champ_events;
create trigger notify_champ_update after update on cu.champ_events for each row
  when ((old.data - 'sweepAt') is distinct from (new.data - 'sweepAt')) execute function cu.notify_champ();
drop trigger if exists notify_champ on cu.champ_entries;
create trigger notify_champ after insert or update on cu.champ_entries for each row execute function cu.notify_champ();
drop trigger if exists notify_champ on cu.champ_players;
create trigger notify_champ after insert on cu.champ_players for each row execute function cu.notify_champ();
drop trigger if exists notify_champ_update on cu.champ_players;
create trigger notify_champ_update after update on cu.champ_players for each row
  when ((old.data - 'lastOp') is distinct from (new.data - 'lastOp')) execute function cu.notify_champ();

reset role;
