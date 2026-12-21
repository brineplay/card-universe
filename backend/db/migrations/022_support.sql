-- Card Universe 7.4 on PostgreSQL 18: the support center (feedback and bug reports).
--
-- cu.support_reports   one report: bug or feedback, a category, optional device
--                      info the player chose to send (app version, browser,
--                      system, screen size, page, language), its status and who
--                      has the next word. A signed-in player's report is tied to
--                      their account (uid); a guest's report is tied to a random
--                      key kept on their device, stored here only as its
--                      SHA-256 (device). Nothing else about the player is kept:
--                      no email, no IP address, no user-agent string.
-- cu.support_messages  the conversation: the player's report, their follow-ups
--                      and the team's replies. Which administrator replied is
--                      kept for the team (admin) and never shown to players.
--
-- Players never read these tables directly. The API (src/support.js) runs as the
-- trusted service role (cu_arena), checks who owns a report, applies the rate
-- limits and spam checks, and answers administrators only after cu.is_admin().
-- Closed reports are removed 180 days after they were closed.

set role cu_owner;

create table if not exists cu.support_reports (
  id            bigint generated always as identity primary key,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  uid           text check (char_length(uid) between 1 and 128),
  device        text check (device ~ '^[0-9a-f]{64}$'),
  kind          text not null check (kind in ('bug', 'feedback')),
  category      text not null check (category in ('games', 'online', 'account', 'shop', 'coach', 'app', 'other')),
  info          jsonb not null default '{}'::jsonb check (jsonb_typeof(info) = 'object' and pg_column_size(info) <= 1200),
  body_key      text not null check (char_length(body_key) = 64),  -- sha256 of the first message, for duplicates
  status        text not null default 'open' check (status in ('open', 'closed')),
  waiting       text not null default 'team' check (waiting in ('team', 'player')),
  player_unread boolean not null default false,                    -- a team reply the player has not opened yet
  closed_at     timestamptz,
  closed_by     text check (closed_by in ('player', 'team')),
  check (uid is not null or device is not null)
);
create index if not exists support_reports_uid on cu.support_reports(uid, id desc) where uid is not null;
create index if not exists support_reports_device on cu.support_reports(device, id desc) where device is not null;
create index if not exists support_reports_queue on cu.support_reports(status, waiting, updated_at desc);
create index if not exists support_reports_created on cu.support_reports(created_at);
create index if not exists support_reports_closed on cu.support_reports(closed_at) where status = 'closed';

create table if not exists cu.support_messages (
  id         bigint generated always as identity primary key,
  report_id  bigint not null references cu.support_reports(id) on delete cascade,
  at         timestamptz not null default now(),
  from_team  boolean not null default false,
  admin      text check (char_length(admin) <= 200),
  body       text not null check (char_length(body) between 1 and 2000)
);
create index if not exists support_messages_report on cu.support_messages(report_id, id);

do $$
declare t text;
begin
  foreach t in array array['support_reports', 'support_messages'] loop
    execute format('alter table cu.%I enable row level security', t);
    execute format('alter table cu.%I force row level security', t);
    execute format('revoke all on cu.%I from public', t);
    execute format('drop policy if exists owner_all on cu.%I', t);
    execute format('create policy owner_all on cu.%I for all to cu_owner using (true) with check (true)', t);
    execute format('drop policy if exists arena_all on cu.%I', t);
    execute format('create policy arena_all on cu.%I for all to cu_arena using (true) with check (true)', t);
  end loop;
end $$;
grant select, insert, update, delete on cu.support_reports, cu.support_messages to cu_arena;

reset role;
