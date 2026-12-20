-- Card Universe on PostgreSQL 18: reminders as phone/browser notifications (Web Push).
-- A device that turns reminders on stores its push subscription here (cu.push_save).
-- The API's reminder worker, running as cu_arena, asks for the subscriptions that
-- are due (cu.push_due_daily, cu.push_due_weekend); each call marks what it returns
-- as sent, so a reminder goes out at most once per day or per tournament even with
-- several API instances. Subscriptions the push service reports as gone are
-- removed (cu.push_drop). Nobody can list subscriptions any other way.
--
-- Daily reward: sent at 18:00 in the device's time zone. For a signed-in player
-- it is skipped when the cloud save shows today's (UTC) reward already claimed.

set role cu_owner;

create table if not exists cu.push_subscriptions (
  endpoint      text primary key check (endpoint ~ '^https://' and char_length(endpoint) <= 1000),
  p256dh        text not null check (char_length(p256dh) between 20 and 200),
  auth          text not null check (char_length(auth) between 8 and 100),
  uid           text check (uid ~ '^[A-Za-z0-9_-]{1,128}$'),
  lang          text not null default 'en' check (lang ~ '^[a-z]{2}$'),
  tz_offset     integer not null default 0 check (tz_offset between -900 and 900), -- minutes east of UTC
  daily         boolean not null default true,
  weekend       boolean not null default true,
  last_daily    date,
  last_weekend  text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists push_subscriptions_uid on cu.push_subscriptions(uid);
alter table cu.push_subscriptions enable row level security;
alter table cu.push_subscriptions force row level security;
revoke all on cu.push_subscriptions from public;
drop policy if exists owner_all on cu.push_subscriptions;
create policy owner_all on cu.push_subscriptions for all to cu_owner using (true) with check (true);

-- Save or update this device's subscription. A signed-in caller links it to their
-- account (so the daily reminder can check their save); a guest's has no account.
create or replace function cu.push_save(p_endpoint text, p_p256dh text, p_auth text, p_lang text,
                                        p_tz integer, p_daily boolean, p_weekend boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v_uid text := nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub';
begin
  if p_endpoint is null or p_endpoint !~ '^https://' or char_length(p_endpoint) > 1000
     or p_p256dh is null or char_length(p_p256dh) not between 20 and 200
     or p_auth is null or char_length(p_auth) not between 8 and 100 then
    perform cu.fail('cu/invalid', 'Invalid push subscription.');
  end if;
  insert into cu.push_subscriptions(endpoint, p256dh, auth, uid, lang, tz_offset, daily, weekend)
  values (p_endpoint, p_p256dh, p_auth, v_uid,
          case when p_lang ~ '^[a-z]{2}$' then p_lang else 'en' end,
          greatest(-900, least(900, coalesce(p_tz, 0))), coalesce(p_daily, true), coalesce(p_weekend, true))
  on conflict (endpoint) do update set
    p256dh = excluded.p256dh, auth = excluded.auth,
    uid = coalesce(excluded.uid, cu.push_subscriptions.uid),
    lang = excluded.lang, tz_offset = excluded.tz_offset,
    daily = excluded.daily, weekend = excluded.weekend, updated_at = now();
end $$;

create or replace function cu.push_delete(p_endpoint text) returns void
language sql security definer set search_path = '' as $$
  delete from cu.push_subscriptions where endpoint = p_endpoint;
$$;

-- The UTC day of the last claimed daily reward in a save, or null.
create or replace function cu.daily_claimed_on(items jsonb) returns text
language plpgsql immutable parallel safe set search_path = '' as $$
declare raw text := cu.economy_entry(items); doc jsonb;
begin
  if raw is null or not pg_input_is_valid(raw, 'jsonb') then return null; end if;
  doc := raw::jsonb;
  if jsonb_typeof(doc) <> 'object' or jsonb_typeof(doc -> 'login') <> 'object' then return null; end if;
  return doc -> 'login' ->> 'last';
end $$;

-- Daily reminders due now: 18:00–18:59 on the device's clock, not sent today,
-- and (for a signed-in player) today's reward not yet claimed in the cloud save.
create or replace function cu.push_due_daily(p_now timestamptz, p_limit integer default 500)
returns table(endpoint text, p256dh text, auth text, lang text)
language sql security definer set search_path = '' as $$
  with due as (
    select s.endpoint
      from cu.push_subscriptions s
      left join cu.player_saves p on p.uid = s.uid
     where s.daily
       and extract(hour from (p_now at time zone 'UTC') + make_interval(mins => s.tz_offset)) = 18
       and (s.last_daily is null or s.last_daily < ((p_now at time zone 'UTC') + make_interval(mins => s.tz_offset))::date)
       and (p.uid is null or cu.daily_claimed_on(p.items) is distinct from to_char(p_now at time zone 'UTC', 'YYYY-MM-DD'))
     order by s.endpoint
     limit p_limit
     for update of s skip locked)
  update cu.push_subscriptions s
     set last_daily = ((p_now at time zone 'UTC') + make_interval(mins => s.tz_offset))::date
    from due where s.endpoint = due.endpoint
  returning s.endpoint, s.p256dh, s.auth, s.lang;
$$;

-- Weekend cup reminders for one tournament (p_id, such as 'wk-2026-12-19').
create or replace function cu.push_due_weekend(p_id text, p_limit integer default 500)
returns table(endpoint text, p256dh text, auth text, lang text)
language sql security definer set search_path = '' as $$
  with due as (
    select s.endpoint from cu.push_subscriptions s
     where s.weekend and s.last_weekend is distinct from p_id
     order by s.endpoint limit p_limit
     for update of s skip locked)
  update cu.push_subscriptions s set last_weekend = p_id
    from due where s.endpoint = due.endpoint
  returning s.endpoint, s.p256dh, s.auth, s.lang;
$$;

create or replace function cu.push_drop(p_endpoint text) returns void
language sql security definer set search_path = '' as $$
  delete from cu.push_subscriptions where endpoint = p_endpoint;
$$;

revoke all on function cu.push_save(text, text, text, text, integer, boolean, boolean), cu.push_delete(text),
  cu.push_due_daily(timestamptz, integer), cu.push_due_weekend(text, integer), cu.push_drop(text) from public;
grant execute on function cu.push_save(text, text, text, text, integer, boolean, boolean), cu.push_delete(text) to cu_anon, cu_player;
grant execute on function cu.push_due_daily(timestamptz, integer), cu.push_due_weekend(text, integer), cu.push_drop(text) to cu_arena;

reset role;
