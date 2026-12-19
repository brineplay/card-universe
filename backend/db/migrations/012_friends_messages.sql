-- Card Universe on PostgreSQL 18: finding players, friend invite links and
-- private messages.
--
-- cu.online_tags          onlineTags/{tag}: a player's public tag (the opaque
--                         id already shown in chat) -> their account, so a
--                         player found by name can be messaged or added.
-- cu.online_friend_links  onlineFriendLinks/{code}: a player's invite link
--                         and short code. Whoever opens it becomes their friend
--                         with one tap. Links last 7 days and can be renewed.
-- cu.direct_messages      private messages between two players. Only the
--                         trusted Arena service (cu_arena) reads and writes it,
--                         after checking blocks and the "messages from"
--                         setting. Messages are kept for 30 days.
--
-- Realtime: a new message, or a conversation being read, sends a per-player
-- notice ('t' = 'dm') to both players; clients re-read through the API.

set role cu_owner;

create table if not exists cu.online_tags (             -- onlineTags/{tag}
  id text primary key, data jsonb not null);
create table if not exists cu.online_friend_links (     -- onlineFriendLinks/{code}
  id text primary key, data jsonb not null);

-- Every player who already opened Arena gets their tag now, so they can be
-- found and messaged before they come back. Same hash as tagFor() in
-- arena/service.cjs: the first 12 hex digits of sha256('cu-public:' || uid).
insert into cu.online_tags(id, data)
  select substr(encode(sha256(convert_to('cu-public:' || uid, 'UTF8')), 'hex'), 1, 12), jsonb_build_object('uid', uid)
    from cu.online_players
  on conflict (id) do nothing;

create table if not exists cu.direct_messages (
  id        bigint generated always as identity primary key,
  from_uid  text not null check (char_length(from_uid) between 1 and 128),
  to_uid    text not null check (char_length(to_uid) between 1 and 128 and to_uid <> from_uid),
  pair      text generated always as (case when from_uid < to_uid collate "C" then from_uid || '/' || to_uid else to_uid || '/' || from_uid end) stored,
  body      text not null check (char_length(body) between 1 and 200),
  at        timestamptz not null default now(),
  read_at   timestamptz
);
create index if not exists direct_messages_pair on cu.direct_messages(pair, id desc);
create index if not exists direct_messages_from on cu.direct_messages(from_uid, at desc);
create index if not exists direct_messages_to on cu.direct_messages(to_uid, at desc);
create index if not exists direct_messages_unread on cu.direct_messages(to_uid) where read_at is null;
create index if not exists direct_messages_age on cu.direct_messages(at);

do $$
declare t text;
begin
  foreach t in array array['online_tags','online_friend_links','direct_messages'] loop
    execute format('alter table cu.%I enable row level security', t);
    execute format('alter table cu.%I force row level security', t);
    execute format('revoke all on cu.%I from public', t);
    execute format('drop policy if exists owner_all on cu.%I', t);
    execute format('create policy owner_all on cu.%I for all to cu_owner using (true) with check (true)', t);
    execute format('drop policy if exists arena_all on cu.%I', t);
    execute format('create policy arena_all on cu.%I for all to cu_arena using (true) with check (true)', t);
  end loop;
end $$;
grant select, insert, update on cu.online_tags, cu.online_friend_links to cu_arena;
grant select, insert, update, delete on cu.direct_messages to cu_arena;

create or replace function cu.notify_dm() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform pg_notify('cu_events', jsonb_build_object('u', new.from_uid, 't', 'dm')::text);
  end if;
  perform pg_notify('cu_events', jsonb_build_object('u', new.to_uid, 't', 'dm')::text);
  return null;
end $$;
revoke all on function cu.notify_dm() from public;

drop trigger if exists notify_dm on cu.direct_messages;
create trigger notify_dm after insert or update of read_at on cu.direct_messages
  for each row execute function cu.notify_dm();

reset role;
