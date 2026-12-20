-- Card Universe on PostgreSQL 18: phone and browser notifications for people, not
-- only reminders (Web Push, builds on 014_push.sql).
--
-- 1. Each device chooses its notification types (cu.push_subscriptions.topics):
--      messages    a new private message
--      friends     a friend request, or a request that was accepted
--      challenges  a friend invites you to a game or to their private table
--      club        a clubmate finishes a club quest, a club invites you, someone
--                  asks to join your club (owners and moderators), you were let in
--      quests      new daily quests (and weekly quests on Monday), around noon
--      season      a new season pass season starts, or the season ends in 3 days
--    The daily reward and weekend cup reminders keep their own columns (014).
--    Older app versions send no topics; their devices keep what they had.
-- 2. The trusted services queue a notice for a player (cu.push_queue) in the same
--    transaction as the change that caused it. A notice only waits in the queue
--    when the player has a device with that type switched on. The API's worker
--    takes due notices (cu.push_take), checks they still matter (the message is
--    still unread, the request still open) and sends them to the player's devices
--    (cu.push_targets). One notice per player, type and source waits at a time,
--    and a source notifies again only after a short pause, so a burst of messages
--    makes one notification instead of ten.
-- 3. A device that signs out is unlinked from the account (p_unlink), so a shared
--    phone stops getting the previous player's messages.

set role cu_owner;

alter table cu.push_subscriptions add column if not exists topics text[] not null default '{}';
alter table cu.push_subscriptions add column if not exists last_quests date;
alter table cu.push_subscriptions add column if not exists last_season text;

create table if not exists cu.push_outbox (
  id          bigint generated always as identity primary key,
  uid         text not null check (uid ~ '^[A-Za-z0-9_-]{1,128}$'),
  topic       text not null check (topic in ('messages', 'friends', 'challenges', 'club')),
  key         text not null check (char_length(key) between 1 and 200),
  data        jsonb not null default '{}'::jsonb check (pg_column_size(data) <= 4000),
  due_at      timestamptz not null default now(),
  sent_at     timestamptz,
  created_at  timestamptz not null default now()
);
-- At most one waiting notice per player, type and source.
create unique index if not exists push_outbox_waiting on cu.push_outbox(uid, topic, key) where sent_at is null;
create index if not exists push_outbox_due on cu.push_outbox(due_at) where sent_at is null;
create index if not exists push_outbox_sent on cu.push_outbox(uid, topic, key, sent_at) where sent_at is not null;
alter table cu.push_outbox enable row level security;
alter table cu.push_outbox force row level security;
revoke all on cu.push_outbox from public;
drop policy if exists owner_all on cu.push_outbox;
create policy owner_all on cu.push_outbox for all to cu_owner using (true) with check (true);

create or replace function cu.push_topics(p_topics text[]) returns text[]
language sql immutable parallel safe set search_path = '' as $$
  select coalesce(array_agg(distinct t order by t), '{}')
    from unnest(coalesce(p_topics, '{}')) t
   where t in ('messages', 'friends', 'challenges', 'club', 'quests', 'season');
$$;

-- 014's cu.push_save stays for API instances that are still running the old code
-- during a deploy. This one also takes the device's notification types (null keeps
-- the saved ones) and, for a device that signed out, removes the account link.
create or replace function cu.push_save(p_endpoint text, p_p256dh text, p_auth text, p_lang text,
                                        p_tz integer, p_daily boolean, p_weekend boolean,
                                        p_topics text[], p_unlink boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v_uid text := nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub';
begin
  if p_endpoint is null or p_endpoint !~ '^https://' or char_length(p_endpoint) > 1000
     or p_p256dh is null or char_length(p_p256dh) not between 20 and 200
     or p_auth is null or char_length(p_auth) not between 8 and 100 then
    perform cu.fail('cu/invalid', 'Invalid push subscription.');
  end if;
  insert into cu.push_subscriptions(endpoint, p256dh, auth, uid, lang, tz_offset, daily, weekend, topics)
  values (p_endpoint, p_p256dh, p_auth, v_uid,
          case when p_lang ~ '^[a-z]{2}$' then p_lang else 'en' end,
          greatest(-900, least(900, coalesce(p_tz, 0))), coalesce(p_daily, true), coalesce(p_weekend, true),
          cu.push_topics(p_topics))
  on conflict (endpoint) do update set
    p256dh = excluded.p256dh, auth = excluded.auth,
    uid = case when excluded.uid is not null then excluded.uid
               when coalesce(p_unlink, false) then null
               else cu.push_subscriptions.uid end,
    lang = excluded.lang, tz_offset = excluded.tz_offset,
    daily = excluded.daily, weekend = excluded.weekend,
    topics = case when p_topics is null then cu.push_subscriptions.topics else excluded.topics end,
    updated_at = now();
end $$;

-- Queue a notice for p_uid (called by the Arena, club and message services).
-- It is sent after p_delay seconds, and no sooner than p_pause seconds after the
-- last notice from the same source; a waiting notice is refreshed instead of
-- doubled. Nothing is queued when none of the player's devices wants this type.
create or replace function cu.push_queue(p_uid text, p_topic text, p_key text, p_data jsonb,
                                         p_delay integer default 0, p_pause integer default 0) returns void
language plpgsql security definer set search_path = '' as $$
declare v_last timestamptz;
begin
  if p_uid is null or not exists (
       select 1 from cu.push_subscriptions s where s.uid = p_uid and p_topic = any(s.topics)) then
    return;
  end if;
  select max(o.sent_at) into v_last from cu.push_outbox o
   where o.uid = p_uid and o.topic = p_topic and o.key = p_key and o.sent_at is not null;
  insert into cu.push_outbox(uid, topic, key, data, due_at)
  values (p_uid, p_topic, left(p_key, 200), coalesce(p_data, '{}'::jsonb),
          greatest(now() + make_interval(secs => greatest(0, least(3600, coalesce(p_delay, 0)))),
                   coalesce(v_last + make_interval(secs => greatest(0, least(3600, coalesce(p_pause, 0)))), now())))
  on conflict (uid, topic, key) where sent_at is null do update set data = excluded.data;
end $$;

-- Notices that are due, marked as sent as they are taken (safe with several API
-- instances). Notices sent more than two days ago are cleared now and then.
create or replace function cu.push_take(p_limit integer default 100)
returns table(id bigint, uid text, topic text, key text, data jsonb, created_at timestamptz)
language plpgsql security definer set search_path = '' as $$
begin
  if random() < 0.02 then
    delete from cu.push_outbox o where o.sent_at < now() - interval '2 days';
  end if;
  return query
  with due as (
    select o.id from cu.push_outbox o
     where o.sent_at is null and o.due_at <= now()
     order by o.due_at limit greatest(1, least(500, coalesce(p_limit, 100)))
     for update skip locked)
  update cu.push_outbox o set sent_at = now()
    from due where o.id = due.id
  returning o.id, o.uid, o.topic, o.key, o.data, o.created_at;
end $$;

-- The player's devices that want this type of notice.
create or replace function cu.push_targets(p_uid text, p_topic text)
returns table(endpoint text, p256dh text, auth text, lang text)
language sql stable security definer set search_path = '' as $$
  select s.endpoint, s.p256dh, s.auth, s.lang from cu.push_subscriptions s
   where s.uid = p_uid and p_topic = any(s.topics)
   order by s.updated_at desc limit 10;
$$;

-- New quests: once per UTC day (quests change at 00:00 UTC), between 12:00 and
-- 21:59 on the device's clock and at least an hour after the change. A signed-in
-- player who already claimed today's daily reward has been in the app today and
-- is skipped.
create or replace function cu.push_due_quests(p_now timestamptz, p_limit integer default 500)
returns table(endpoint text, p256dh text, auth text, lang text)
language sql security definer set search_path = '' as $$
  with due as (
    select s.endpoint
      from cu.push_subscriptions s
      left join cu.player_saves p on p.uid = s.uid
     where 'quests' = any(s.topics)
       and extract(hour from (p_now at time zone 'UTC')) >= 1
       and extract(hour from (p_now at time zone 'UTC') + make_interval(mins => s.tz_offset)) between 12 and 21
       and (s.last_quests is null or s.last_quests < (p_now at time zone 'UTC')::date)
       and (p.uid is null or cu.daily_claimed_on(p.items) is distinct from to_char(p_now at time zone 'UTC', 'YYYY-MM-DD'))
     order by s.endpoint
     limit p_limit
     for update of s skip locked)
  update cu.push_subscriptions s
     set last_quests = (p_now at time zone 'UTC')::date
    from due where s.endpoint = due.endpoint
  returning s.endpoint, s.p256dh, s.auth, s.lang;
$$;

-- Season pass news (p_id such as 's2-start' or 's1-end'): once per device and
-- event, from p_hour on the device's clock until 22:00. The worker decides which
-- event is current.
create or replace function cu.push_due_season(p_now timestamptz, p_id text, p_hour integer, p_limit integer default 500)
returns table(endpoint text, p256dh text, auth text, lang text)
language sql security definer set search_path = '' as $$
  with due as (
    select s.endpoint from cu.push_subscriptions s
     where 'season' = any(s.topics)
       and s.last_season is distinct from p_id
       and extract(hour from (p_now at time zone 'UTC') + make_interval(mins => s.tz_offset)) between p_hour and 21
     order by s.endpoint limit p_limit
     for update of s skip locked)
  update cu.push_subscriptions s set last_season = p_id
    from due where s.endpoint = due.endpoint
  returning s.endpoint, s.p256dh, s.auth, s.lang;
$$;

-- One device, for the "Send a test notification" button in Settings.
create or replace function cu.push_device(p_endpoint text)
returns table(endpoint text, p256dh text, auth text, lang text)
language sql stable security definer set search_path = '' as $$
  select s.endpoint, s.p256dh, s.auth, s.lang from cu.push_subscriptions s where s.endpoint = p_endpoint;
$$;

revoke all on function cu.push_topics(text[]), cu.push_device(text),
  cu.push_save(text, text, text, text, integer, boolean, boolean, text[], boolean),
  cu.push_queue(text, text, text, jsonb, integer, integer), cu.push_take(integer), cu.push_targets(text, text),
  cu.push_due_quests(timestamptz, integer), cu.push_due_season(timestamptz, text, integer, integer) from public;
grant execute on function cu.push_topics(text[]) to cu_anon, cu_player, cu_arena;
grant execute on function cu.push_save(text, text, text, text, integer, boolean, boolean, text[], boolean) to cu_anon, cu_player;
grant execute on function cu.push_queue(text, text, text, jsonb, integer, integer), cu.push_take(integer), cu.push_targets(text, text),
  cu.push_due_quests(timestamptz, integer), cu.push_due_season(timestamptz, text, integer, integer), cu.push_device(text) to cu_arena;

reset role;
