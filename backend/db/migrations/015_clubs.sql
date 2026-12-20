-- Card Universe 7.0 on PostgreSQL 18: player clubs.
--
-- Document tables (same shape as the Arena's: keys + data jsonb), read and
-- written only by the trusted service (cu_arena, backend/clubs/service.cjs)
-- through the document store (src/arena-store.js routes):
--   cu.clubs         clubs/{id}            a club: identity, members, roles,
--                                          requests, invitations, bans, mutes,
--                                          quests, XP and weekly competition
--   cu.club_names    clubNames/{key}       lower-case name -> club (unique names)
--   cu.club_members  clubMembers/{uid}     a player's club, invitations,
--                                          requests, claimed rewards, counts
--   cu.club_days     clubDays/{uid}/{day}  a player's counted contributions
--                                          that day (dedup by match id, caps)
--   cu.club_weeks    clubWeeks/{week}      final top 3 of a weekly competition
-- Players never read these tables directly; the API answers with filtered
-- views (a non-member never sees requests, invitations, bans or chat).
--
-- cu.club_reports    reports about a club, a member or a chat message, for the
--                    administrators' review queue in admin.html.
--
-- Leaderboards read generated columns with indexes (all-time XP, this week's
-- XP, last week's XP), top 50 only.
--
-- Club chat reuses cu.arena_chat with rooms 'club:<id>'.
--
-- Realtime: a club change sends topic 'club:<id>' (t 'club'); a player's club
-- document sends a per-player notice (t 'club'); a club chat message sends
-- topic 'club:<id>' (t 'chat'). Notices carry no data.

set role cu_owner;

create table if not exists cu.clubs (                     -- clubs/{id}
  id           text primary key check (id ~ '^[0-9a-f-]{36}$'),
  data         jsonb not null,
  updated_at   timestamptz not null default now(),
  active       boolean generated always as (coalesce(data ->> 'status', 'active') = 'active') stored,
  name_key     text generated always as (lower(data ->> 'name')) stored,
  is_public    boolean generated always as (coalesce((data ->> 'public')::boolean, false)) stored,
  xp           bigint generated always as (coalesce((data ->> 'xp')::bigint, 0)) stored,
  week_id      text generated always as (data #>> '{week,id}') stored,
  week_xp      bigint generated always as (coalesce((data #>> '{week,xp}')::bigint, 0)) stored,
  prev_week_id text generated always as (data #>> '{lastWeek,id}') stored,
  prev_week_xp bigint generated always as (coalesce((data #>> '{lastWeek,xp}')::bigint, 0)) stored
);
create unique index if not exists clubs_name_unique on cu.clubs(name_key) where active;
create index if not exists clubs_xp on cu.clubs(xp desc, id) where active;
create index if not exists clubs_week on cu.clubs(week_id, week_xp desc, id) where active;
create index if not exists clubs_prev_week on cu.clubs(prev_week_id, prev_week_xp desc, id);

create table if not exists cu.club_names (                -- clubNames/{key}
  id text primary key, data jsonb not null);

create table if not exists cu.club_members (              -- clubMembers/{uid}
  uid        text primary key check (char_length(uid) between 1 and 128),
  data       jsonb not null,
  updated_at timestamptz not null default now(),
  club_id    text generated always as (data ->> 'club') stored
);
create index if not exists club_members_club on cu.club_members(club_id) where club_id is not null;
create index if not exists club_members_name on cu.club_members(lower(data ->> 'name'));

create table if not exists cu.club_days (                 -- clubDays/{uid}/{day}
  uid  text not null check (char_length(uid) between 1 and 128),
  day  text not null check (day ~ '^\d{4}-\d{2}-\d{2}$'),
  data jsonb not null,
  primary key (uid, day)
);
create index if not exists club_days_day on cu.club_days(day);

create table if not exists cu.club_weeks (                -- clubWeeks/{week}
  id text primary key, data jsonb not null);

create table if not exists cu.club_reports (
  id          bigint generated always as identity primary key,
  at          timestamptz not null default now(),
  reporter    text not null check (char_length(reporter) between 1 and 128),
  club_id     text not null check (club_id ~ '^[0-9a-f-]{36}$'),
  kind        text not null check (kind in ('club', 'member', 'message')),
  target_uid  text check (char_length(target_uid) <= 128),
  target_tag  text check (target_tag ~ '^[0-9a-f]{12}$'),
  target_name text check (char_length(target_name) <= 40),
  message_id  bigint,
  excerpt     text not null default '' check (char_length(excerpt) <= 400),
  reason      text not null check (reason in ('offensive', 'spam', 'cheating', 'harassment', 'other')),
  note        text not null default '' check (char_length(note) <= 200),
  status      text not null default 'open' check (status in ('open', 'dismissed', 'actioned')),
  action      text check (char_length(action) <= 40),
  resolved_at timestamptz,
  resolved_by text
);
create index if not exists club_reports_status on cu.club_reports(status, id desc);
create index if not exists club_reports_reporter on cu.club_reports(reporter, at desc);
-- One open report per reporter and target.
create unique index if not exists club_reports_once on cu.club_reports(
  reporter, club_id, kind, coalesce(target_uid, ''), coalesce(message_id, 0)) where status = 'open';

do $$
declare t text;
begin
  foreach t in array array['clubs','club_names','club_members','club_days','club_weeks','club_reports'] loop
    execute format('alter table cu.%I enable row level security', t);
    execute format('alter table cu.%I force row level security', t);
    execute format('revoke all on cu.%I from public', t);
    execute format('drop policy if exists owner_all on cu.%I', t);
    execute format('create policy owner_all on cu.%I for all to cu_owner using (true) with check (true)', t);
    execute format('drop policy if exists arena_all on cu.%I', t);
    execute format('create policy arena_all on cu.%I for all to cu_arena using (true) with check (true)', t);
  end loop;
end $$;
grant select, insert, update on cu.clubs, cu.club_names, cu.club_members, cu.club_weeks to cu_arena;
grant select, insert, update, delete on cu.club_days to cu_arena;
grant select, insert, update on cu.club_reports to cu_arena;

-- Club chat rooms in the Arena chat table.
alter table cu.arena_chat drop constraint if exists arena_chat_room_check;
alter table cu.arena_chat add constraint arena_chat_room_check
  check (room = 'lobby' or room ~ '^[0-9a-f-]{36}$' or room ~ '^club:[0-9a-f-]{36}$');

create or replace function cu.notify_live() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_table_name = 'arena_chat' then
    perform pg_notify('cu_events', jsonb_build_object(
      'topic', case when new.room = 'lobby' then 'arena' when new.room like 'club:%' then new.room else 'match:' || new.room end,
      't', 'chat', 'id', new.room)::text);
  elsif tg_table_name = 'online_matches' then
    perform pg_notify('cu_events', jsonb_build_object('topic', 'match:' || new.id, 't', 'live', 'id', new.id)::text);
    if tg_op = 'INSERT' or (old.data ->> 'finished') is distinct from (new.data ->> 'finished') then
      perform pg_notify('cu_events', jsonb_build_object('topic', 'arena', 't', 'live')::text);
    end if;
  else -- online_queues: someone started or stopped waiting at a table
    perform pg_notify('cu_events', jsonb_build_object('topic', 'arena', 't', 'live')::text);
  end if;
  return null;
end $$;
revoke all on function cu.notify_live() from public;

create or replace function cu.notify_club() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_table_name = 'clubs' then
    perform pg_notify('cu_events', jsonb_build_object('topic', 'club:' || new.id, 't', 'club', 'id', new.id)::text);
  else
    perform pg_notify('cu_events', jsonb_build_object('u', new.uid, 't', 'club')::text);
  end if;
  return null;
end $$;
revoke all on function cu.notify_club() from public;

drop trigger if exists notify_club on cu.clubs;
create trigger notify_club after insert or update on cu.clubs for each row execute function cu.notify_club();
drop trigger if exists notify_club on cu.club_members;
create trigger notify_club after insert or update on cu.club_members for each row execute function cu.notify_club();

reset role;
