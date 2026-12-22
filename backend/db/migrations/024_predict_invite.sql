-- Card Universe: predict and win, invite rewards and replays from local games.
--
-- cu.arena_predictions  arenaPredict/{matchId}: the winner picks made for a live Arena match
--                       ({picks:[{u, s, at}], n:[picks per seat], settled}). Written by the
--                       Arena service when a player predicts, settled when the match ends.
-- cu.predict_players    predictPlayers/{uid}: one player's predictions (today's count, right
--                       and total, streak, best streak, coins won, the 30 most recent picks).
-- cu.invite_owners      inviteOwners/{uid}: a player who invites friends (the friends who
--                       joined with their link, rewards paid per month, the network and device
--                       the link was opened from, kept only as salted hashes).
-- cu.invite_refs        inviteRefs/{uid}: the friend who brought this new player, and how far
--                       the new player is (games counted, paid, or why it doesn't count).
-- cu.replay_shares      also keeps replays of local games (party, bots, nearby) sent to a friend
--                       or shared as a short link: {kind:'local', uid, z: deflated record}.
--
-- cu.invite_account(uid) tells the API when an account was made, whether it is disabled and a
-- hash of its normalized email (cu_arena only), so a new player can be told apart from an old
-- one and the same person on two accounts can be recognized without reading anyone's email.
--
-- Everything is written by the trusted API as cu_arena. Players read only their own rows.

set role cu_owner;

create table if not exists cu.arena_predictions (           -- arenaPredict/{matchId}
  id         text primary key check (id ~ '^[0-9a-f-]{36}$'),
  data       jsonb not null check (jsonb_typeof(data) = 'object' and pg_column_size(data) <= 65536),
  updated_at timestamptz not null default now()
);
create table if not exists cu.predict_players (             -- predictPlayers/{uid}
  uid        text primary key check (char_length(uid) between 1 and 128),
  data       jsonb not null check (jsonb_typeof(data) = 'object' and pg_column_size(data) <= 32768),
  updated_at timestamptz not null default now()
);
create table if not exists cu.invite_owners (               -- inviteOwners/{uid}
  uid        text primary key check (char_length(uid) between 1 and 128),
  data       jsonb not null check (jsonb_typeof(data) = 'object' and pg_column_size(data) <= 32768),
  updated_at timestamptz not null default now()
);
create table if not exists cu.invite_refs (                 -- inviteRefs/{uid}
  uid        text primary key check (char_length(uid) between 1 and 128),
  data       jsonb not null check (jsonb_typeof(data) = 'object' and pg_column_size(data) <= 8192),
  updated_at timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['arena_predictions','predict_players','invite_owners','invite_refs'] loop
    execute format('alter table cu.%I enable row level security', t);
    execute format('alter table cu.%I force row level security', t);
    execute format('revoke all on cu.%I from public', t);
    execute format('drop policy if exists owner_all on cu.%I', t);
    execute format('create policy owner_all on cu.%I for all to cu_owner using (true) with check (true)', t);
    execute format('drop policy if exists arena_all on cu.%I', t);
    execute format('create policy arena_all on cu.%I for all to cu_arena using (true) with check (true)', t);
    execute format('grant select, insert, update on cu.%I to cu_arena', t);
  end loop;
  foreach t in array array['predict_players','invite_owners','invite_refs'] loop
    execute format('grant select on cu.%I to cu_player', t);
    execute format('drop policy if exists player_read_own on cu.%I', t);
    execute format('create policy player_read_own on cu.%I for select to cu_player using (uid = cu.uid() and cu.verified())', t);
  end loop;
end $$;

-- Shared local replays are bigger than an Arena share row (the whole deflated record).
alter table cu.replay_shares drop constraint if exists replay_shares_size_check;
alter table cu.replay_shares add constraint replay_shares_size_check check (pg_column_size(data) <= 65536);
alter table cu.replay_shares add column if not exists created_at timestamptz not null default now();
create index if not exists replay_shares_local_by on cu.replay_shares ((data ->> 'uid'), created_at) where data ->> 'kind' = 'local';

-- When an account was made, whether it is disabled, and a hash of its email with Gmail's dots and
-- +tags removed (the same mailbox gives the same hash). The salt keeps the hash useless elsewhere.
create or replace function cu.invite_account(p_uid text)
returns table(created_at timestamptz, disabled boolean, mail text)
language sql stable security definer set search_path = '' as $$
  select u.created_at, u.disabled,
         case when u.email is null then null else md5('cu-invite:' || (
           select case when d in ('gmail.com', 'googlemail.com') then replace(split_part(l, '+', 1), '.', '') || '@gmail.com'
                       else split_part(l, '+', 1) || '@' || d end
             from (select split_part(u.email, '@', 1) as l, split_part(u.email, '@', 2) as d) e)) end
    from cu_auth.users u where u.id = p_uid
$$;
revoke all on function cu.invite_account(text) from public;
grant execute on function cu.invite_account(text) to cu_arena;

reset role;
