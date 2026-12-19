-- Card Universe on PostgreSQL 18: Arena chat and the current matches list.
--
-- cu.arena_chat holds the Arena lobby chat (room 'lobby') and each table's
-- chat (room = match id). Only the trusted Arena service (cu_arena) reads and
-- writes it, after checking that the player may use that room; players never
-- read the table directly. Messages are kept for two days.
--
-- Realtime: besides the per-player notices from cu.notify_change(), these
-- triggers send topic notices that every API instance forwards to the streams
-- that asked for the topic:
--   'arena'          the lobby chat changed, or a table opened, started or finished
--   'match:<id>'     that table moved (spectators re-read it) or its chat changed
-- Notices carry no data; clients re-read through the API.

set role cu_owner;

create table if not exists cu.arena_chat (
  id    bigint generated always as identity primary key,
  room  text not null check (room = 'lobby' or room ~ '^[0-9a-f-]{36}$'),
  uid   text not null check (char_length(uid) between 1 and 128),
  name  text not null check (char_length(name) between 1 and 40),
  tag   text not null check (tag ~ '^[0-9a-f]{12}$'),
  body  text not null check (char_length(body) between 1 and 200),
  at    timestamptz not null default now()
);
create index if not exists arena_chat_room on cu.arena_chat(room, id desc);
create index if not exists arena_chat_sender on cu.arena_chat(uid, at desc);
create index if not exists arena_chat_age on cu.arena_chat(at);

-- The current matches list reads unfinished tables, newest move first.
create index if not exists online_matches_live on cu.online_matches(updated_at desc) where (data ->> 'finished') = 'false';

alter table cu.arena_chat enable row level security;
alter table cu.arena_chat force row level security;
revoke all on cu.arena_chat from public;
drop policy if exists owner_all on cu.arena_chat;
create policy owner_all on cu.arena_chat for all to cu_owner using (true) with check (true);
grant select, insert, delete on cu.arena_chat to cu_arena;
drop policy if exists arena_all on cu.arena_chat;
create policy arena_all on cu.arena_chat for all to cu_arena using (true) with check (true);

create or replace function cu.notify_live() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_table_name = 'arena_chat' then
    perform pg_notify('cu_events', jsonb_build_object(
      'topic', case when new.room = 'lobby' then 'arena' else 'match:' || new.room end, 't', 'chat', 'id', new.room)::text);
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

do $$
declare t text;
begin
  foreach t in array array['arena_chat','online_matches','online_queues'] loop
    execute format('drop trigger if exists notify_live on cu.%I', t);
    execute format('create trigger notify_live after insert or update on cu.%I for each row execute function cu.notify_live()', t);
  end loop;
end $$;

reset role;
