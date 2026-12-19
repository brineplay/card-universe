-- Card Universe on PostgreSQL 18: anonymous usage statistics.
--
-- Firestore: statsDays/{YYYY-MM-DD} and statsVisitors/{20-char device id}.
-- Pages write through cu.stats_record() (anonymous, validated, counters only
-- go up). Only a verified administrator can read anything back: visitor rows
-- hold a display name and a coin count.

set role cu_owner;

create table if not exists cu.stats_days (
  day           date primary key,
  views         bigint not null default 0 check (views >= 0),
  visits        bigint not null default 0 check (visits >= 0),
  visitors      bigint not null default 0 check (visitors >= 0),
  new_visitors  bigint not null default 0 check (new_visitors >= 0),
  matches       bigint not null default 0 check (matches >= 0),
  wins          bigint not null default 0 check (wins >= 0),
  -- {"pages":{"index":12},"hours":{"h09":3},...}: one map per breakdown.
  maps          jsonb  not null default '{}'::jsonb check (jsonb_typeof(maps) = 'object')
);

create table if not exists cu.stats_visitors (
  id       text primary key check (id ~ '^[a-z0-9]{20}$'),
  first    timestamptz,
  seen     timestamptz,
  page     text    not null default '' check (length(page) <= 24),
  playing  text    not null default '' check (length(playing) <= 24),
  tz       text    not null default '' check (length(tz) <= 48),
  lang     text    not null default '' check (length(lang) <= 16),
  device   text    not null default '' check (length(device) <= 16),
  app      boolean not null default false,
  name     text    not null default '' check (length(name) <= 24),
  coins    bigint  not null default 0 check (coins >= 0),
  account  boolean not null default false,
  views    bigint  not null default 0 check (views >= 0),
  visits   bigint  not null default 0 check (visits >= 0),
  days     bigint  not null default 0 check (days >= 0),
  matches  bigint  not null default 0 check (matches >= 0)
);
create index if not exists stats_visitors_seen on cu.stats_visitors (seen desc);
create index if not exists stats_visitors_first on cu.stats_visitors (first);

alter table cu.stats_days enable row level security;
alter table cu.stats_days force row level security;
alter table cu.stats_visitors enable row level security;
alter table cu.stats_visitors force row level security;
drop policy if exists owner_all on cu.stats_days;
create policy owner_all on cu.stats_days for all to cu_owner using (true) with check (true);
drop policy if exists owner_all on cu.stats_visitors;
create policy owner_all on cu.stats_visitors for all to cu_owner using (true) with check (true);

-- Reads: verified administrators only. No direct writes for anyone.
grant select on cu.stats_days, cu.stats_visitors to cu_player;
drop policy if exists admin_read on cu.stats_days;
create policy admin_read on cu.stats_days for select to cu_player using (cu.is_admin());
drop policy if exists admin_read on cu.stats_visitors;
create policy admin_read on cu.stats_visitors for select to cu_player using (cu.is_admin());

-- One statistics write. Arguments are already shape-checked by the API; this
-- re-checks every name and limit so the table can only ever be counted up.
create or replace function cu.stats_record(p_kind text, p_id text, p_add jsonb, p_bump jsonb, p_set jsonb, p_stamp text[])
returns void language plpgsql security definer set search_path = '' as $$
declare
  k text; v jsonb; n bigint;
  day_counters constant text[] := array['views','visits','visitors','new_visitors','matches','wins'];
  day_maps constant text[] := array['pages','hours','refs','devices','apps','langs','regions','games','starts'];
  visitor_counters constant text[] := array['views','visits','days','matches'];
begin
  if jsonb_typeof(p_add) <> 'object' or jsonb_typeof(p_bump) <> 'object' or jsonb_typeof(p_set) <> 'object' then
    perform cu.fail('cu/invalid', 'Invalid statistics.');
  end if;
  for k, v in select * from jsonb_each(p_add) loop
    n := (v #>> '{}')::bigint;
    if n < 0 or n > 1 then perform cu.fail('cu/invalid', 'Invalid statistics.'); end if;
  end loop;

  if p_kind = 'statsDays' then
    if p_id !~ '^\d{4}-\d{2}-\d{2}$' or p_id::date not between current_date - 1 and current_date + 1 then
      perform cu.fail('cu/invalid', 'Invalid statistics day.');
    end if;
    if exists (select 1 from jsonb_object_keys(p_add) x where x <> all (day_counters))
       or exists (select 1 from jsonb_each(p_bump) b where b.key <> all (day_maps) or jsonb_typeof(b.value) <> 'string'
                  or length(b.value #>> '{}') > 48 or (b.value #>> '{}') !~ '^[A-Za-z0-9_/+.-]+$')
       or p_set <> '{}'::jsonb or cardinality(p_stamp) > 0 then
      perform cu.fail('cu/invalid', 'Invalid statistics.');
    end if;
    insert into cu.stats_days as d (day) values (p_id::date) on conflict (day) do nothing;
    update cu.stats_days set
      views        = views        + coalesce((p_add ->> 'views')::bigint, 0),
      visits       = visits       + coalesce((p_add ->> 'visits')::bigint, 0),
      visitors     = visitors     + coalesce((p_add ->> 'visitors')::bigint, 0),
      new_visitors = new_visitors + coalesce((p_add ->> 'new_visitors')::bigint, 0),
      matches      = matches      + coalesce((p_add ->> 'matches')::bigint, 0),
      wins         = wins         + coalesce((p_add ->> 'wins')::bigint, 0)
    where day = p_id::date;
    -- Each breakdown map keeps at most 200 entries, so a bad client cannot grow it forever.
    for k, v in select key, value from jsonb_each(p_bump) loop
      update cu.stats_days set maps = jsonb_set(maps, array[k],
          coalesce(maps -> k, '{}'::jsonb) || jsonb_build_object(v #>> '{}', coalesce((maps -> k ->> (v #>> '{}'))::bigint, 0) + 1), true)
        where day = p_id::date
          and ((maps -> k) ? (v #>> '{}') or (select count(*) from jsonb_object_keys(coalesce(maps -> k, '{}'::jsonb))) < 200);
    end loop;
  elsif p_kind = 'statsVisitors' then
    if p_id !~ '^[a-z0-9]{20}$' then perform cu.fail('cu/invalid', 'Invalid statistics visitor.'); end if;
    if exists (select 1 from jsonb_object_keys(p_add) x where x <> all (visitor_counters))
       or p_bump <> '{}'::jsonb
       or exists (select 1 from jsonb_object_keys(p_set) x where x <> all (array['page','playing','tz','lang','device','app','name','coins','account']))
       or exists (select 1 from unnest(p_stamp) x where x <> all (array['seen','first'])) then
      perform cu.fail('cu/invalid', 'Invalid statistics.');
    end if;
    -- A new record always gets its first-seen time, even if the device lost its "new" flag.
    insert into cu.stats_visitors as s (id, first) values (p_id, now())
      on conflict (id) do nothing;
    update cu.stats_visitors set
      first   = coalesce(first, case when 'first' = any (p_stamp) then now() end),
      seen    = case when 'seen' = any (p_stamp) then now() else seen end,
      page    = coalesce(left(p_set ->> 'page', 24), page),
      playing = coalesce(left(p_set ->> 'playing', 24), playing),
      tz      = coalesce(left(p_set ->> 'tz', 48), tz),
      lang    = coalesce(left(p_set ->> 'lang', 16), lang),
      device  = coalesce(left(p_set ->> 'device', 16), device),
      app     = coalesce((p_set ->> 'app')::boolean, app),
      name    = coalesce(left(p_set ->> 'name', 24), name),
      coins   = coalesce(greatest(0, least((p_set ->> 'coins')::numeric, 9007199254740991))::bigint, coins),
      account = coalesce((p_set ->> 'account')::boolean, account),
      views   = views   + coalesce((p_add ->> 'views')::bigint, 0),
      visits  = visits  + coalesce((p_add ->> 'visits')::bigint, 0),
      days    = days    + coalesce((p_add ->> 'days')::bigint, 0),
      matches = matches + coalesce((p_add ->> 'matches')::bigint, 0)
    where id = p_id;
  else
    perform cu.fail('cu/invalid', 'Invalid statistics kind.');
  end if;
end $$;

-- Headline numbers for the admin page, including the number of cloud saves
-- (Firestore counted the players collection), without opening saves to reads.
create or replace function cu.stats_totals(p_midnight timestamptz) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not cu.is_admin() then perform cu.fail('cu/forbidden', 'Administrator only.'); end if;
  return jsonb_build_object(
    'accounts',  (select count(*) from cu.player_saves),
    'visitors',  (select count(*) from cu.stats_visitors),
    'today',     (select count(*) from cu.stats_visitors where seen >= p_midnight),
    'week',      (select count(*) from cu.stats_visitors where seen >= now() - interval '7 days'),
    'month',     (select count(*) from cu.stats_visitors where seen >= now() - interval '30 days'),
    'newWeek',   (select count(*) from cu.stats_visitors where first >= now() - interval '7 days'),
    'returning', (select count(*) from cu.stats_visitors where visits >= 2));
end $$;

revoke all on function cu.stats_record(text, text, jsonb, jsonb, jsonb, text[]) from public;
revoke all on function cu.stats_totals(timestamptz) from public;
grant execute on function cu.stats_record(text, text, jsonb, jsonb, jsonb, text[]) to cu_anon;
grant execute on function cu.stats_totals(timestamptz) to cu_player;

reset role;
