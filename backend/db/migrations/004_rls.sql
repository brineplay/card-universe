-- Card Universe on PostgreSQL 18: privileges and row-level security.
--
-- Default deny: RLS is enabled and FORCED on every table (so even the owning
-- role is filtered unless a policy names it), and each request role receives
-- only the column privileges it needs. Comments name the Firestore rule each
-- policy reproduces, and where it is stricter.

set role cu_owner;

grant usage on schema cu to cu_anon, cu_player, cu_arena;
grant usage on schema cu_auth to cu_auth_service;
grant execute on function cu.claims(), cu.uid(), cu.verified(), cu.is_admin() to cu_anon, cu_player, cu_arena;

do $$
declare t text;
begin
  foreach t in array array[
    'cu.admins','cu.player_saves','cu.public_config','cu.party_gift_links','cu.coin_gifts','cu.economy_audit',
    'cu.online_players','cu.online_player_views','cu.online_history','cu.online_season_scores',
    'cu.online_season_ranked','cu.online_matches','cu.online_queues','cu.online_tournaments',
    'cu.online_codes','cu.online_rank_limits',
    'cu_auth.users','cu_auth.refresh_tokens','cu_auth.email_tokens','cu_auth.rate_limits'] loop
    execute format('alter table %s enable row level security', t);
    execute format('alter table %s force row level security', t);
    execute format('revoke all on %s from public', t);
  end loop;
end $$;

-- The owner role keeps full access for migrations and imports.
do $$
declare t text;
begin
  foreach t in array array[
    'admins','player_saves','public_config','party_gift_links','coin_gifts','economy_audit',
    'online_players','online_player_views','online_history','online_season_scores',
    'online_season_ranked','online_matches','online_queues','online_tournaments',
    'online_codes','online_rank_limits'] loop
    execute format('drop policy if exists owner_all on cu.%I', t);
    execute format('create policy owner_all on cu.%I for all to cu_owner using (true) with check (true)', t);
  end loop;
  foreach t in array array['users','refresh_tokens','email_tokens','rate_limits'] loop
    execute format('drop policy if exists owner_all on cu_auth.%I', t);
    execute format('create policy owner_all on cu_auth.%I for all to cu_owner using (true) with check (true)', t);
    execute format('drop policy if exists service_all on cu_auth.%I', t);
    execute format('create policy service_all on cu_auth.%I for all to cu_auth_service using (true) with check (true)', t);
    execute format('grant select, insert, update, delete on cu_auth.%I to cu_auth_service', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- cu.player_saves  (Firestore: players/{uid})
--   get: owner with verified email               -> select policy
--   list: never                                  -> a player can only ever see their own row
--   create/update: owner, version 1, <=250 items -> insert/update policies + checks
--   savedAt == request.time                      -> trigger forces now()
--   Stricter: revision is server-managed (compare-and-swap), last_gift and the
--   coin mirror are server-only, keys are allowlisted, an existing coin wallet
--   cannot be dropped by a write, and players cannot delete their save.
-- ---------------------------------------------------------------------------
grant select (uid, version, items, revision, saved_at) on cu.player_saves to cu_player;
grant insert (uid, items) on cu.player_saves to cu_player;
grant update (items) on cu.player_saves to cu_player;

drop policy if exists player_read_own on cu.player_saves;
create policy player_read_own on cu.player_saves for select to cu_player
  using (uid = cu.uid() and cu.verified());
drop policy if exists player_create_own on cu.player_saves;
create policy player_create_own on cu.player_saves for insert to cu_player
  with check (uid = cu.uid() and cu.verified());
drop policy if exists player_update_own on cu.player_saves;
create policy player_update_own on cu.player_saves for update to cu_player
  using (uid = cu.uid() and cu.verified())
  with check (uid = cu.uid() and cu.verified());

create or replace function cu.player_saves_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user = 'cu_player' then
    if not cu.items_allowed(new.items) then
      raise exception 'cu/invalid-save: the save contains unsupported keys or is too large' using errcode = '22023';
    end if;
    if tg_op = 'UPDATE' and cu.economy_entry(old.items) is not null and cu.economy_entry(new.items) is null then
      raise exception 'cu/would-reset: a save cannot drop its coin wallet' using errcode = '22023';
    end if;
    new.saved_at := now();
    new.version := 1;
    if tg_op = 'INSERT' then
      new.revision := 1;
    else
      new.revision := old.revision + 1;
      new.last_gift := old.last_gift;
      new.created_at := old.created_at;
    end if;
  elsif tg_op = 'UPDATE' and new.revision is not distinct from old.revision then
    new.revision := old.revision + 1;
  end if;
  return new;
end $$;

drop trigger if exists player_saves_guard on cu.player_saves;
create trigger player_saves_guard before insert or update on cu.player_saves
  for each row execute function cu.player_saves_guard();

-- ---------------------------------------------------------------------------
-- cu.public_config  (Firestore: publicConfig/game)
--   get: anyone; create/update: verified admin with enumerated values
--   updatedAt == request.time -> trigger; delete: never.
-- ---------------------------------------------------------------------------
grant select (id, daily, weekly, reward_percent, announcement, updated_at) on cu.public_config to cu_anon, cu_player;
grant insert (id, daily, weekly, reward_percent, announcement),
      update (daily, weekly, reward_percent, announcement) on cu.public_config to cu_player;

drop policy if exists public_read on cu.public_config;
create policy public_read on cu.public_config for select to cu_anon, cu_player using (true);
drop policy if exists admin_insert on cu.public_config;
create policy admin_insert on cu.public_config for insert to cu_player with check (cu.is_admin());
drop policy if exists admin_update on cu.public_config;
create policy admin_update on cu.public_config for update to cu_player
  using (cu.is_admin()) with check (cu.is_admin());

create or replace function cu.public_config_stamp() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  new.updated_by := cu.uid();
  return new;
end $$;
drop trigger if exists public_config_stamp on cu.public_config;
create trigger public_config_stamp before insert or update on cu.public_config
  for each row execute function cu.public_config_stamp();

-- ---------------------------------------------------------------------------
-- cu.party_gift_links  (Firestore: partyGiftLinks/{id})
--   create: verified owner, room/seat/name validated, createdAt == now -> insert policy + defaults
--   get by id within 2 h: cu.gift_link_get() (security definer, single row)
--   list/update/delete: never. Stricter: a player cannot enumerate other
--   players' links at all, and the lookup returns a pseudonym, not the UID.
-- ---------------------------------------------------------------------------
grant insert (id, uid, room, seat, name) on cu.party_gift_links to cu_player;
drop policy if exists player_create_link on cu.party_gift_links;
create policy player_create_link on cu.party_gift_links for insert to cu_player
  with check (uid = cu.uid() and cu.verified() and created_at > now() - interval '1 minute');

-- ---------------------------------------------------------------------------
-- cu.coin_gifts  (Firestore: coinGifts/{id})
--   get: sender or recipient; list: recipient   -> one select policy
--   create/claim: only through cu.gift_send / cu.gift_claim (security definer),
--   which move coins inside the same transaction. Stricter than Firestore: the
--   server computes the new balance from the save itself instead of trusting a
--   client-written coinBalance mirror.
-- ---------------------------------------------------------------------------
grant select (id, amount, mode, from_name, created_at, claimed_at, room, seat, link, from_uid, to_uid)
  on cu.coin_gifts to cu_player;
drop policy if exists party_read_gift on cu.coin_gifts;
create policy party_read_gift on cu.coin_gifts for select to cu_player
  using (cu.verified() and (to_uid = cu.uid() or from_uid = cu.uid()));

-- cu.economy_audit and cu.admins: no player access at all (owner only).

-- ---------------------------------------------------------------------------
-- Arena  (Firestore: online*)
--   onlinePlayers/{uid}, views, history, season scores: owner may read
--   matches, queues, tournaments, codes, ranked, rank limits: no client access
--   every write: trusted server only (cu_arena)
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['online_players','online_player_views','online_history','online_season_scores'] loop
    execute format('grant select on cu.%I to cu_player', t);
    execute format('drop policy if exists player_read_own on cu.%I', t);
    execute format('create policy player_read_own on cu.%I for select to cu_player using (uid = cu.uid() and cu.verified())', t);
  end loop;
  foreach t in array array[
    'online_players','online_player_views','online_history','online_season_scores','online_season_ranked',
    'online_matches','online_queues','online_tournaments','online_codes','online_rank_limits'] loop
    execute format('grant select, insert, update on cu.%I to cu_arena', t);
    execute format('drop policy if exists arena_all on cu.%I', t);
    execute format('create policy arena_all on cu.%I for all to cu_arena using (true) with check (true)', t);
  end loop;
end $$;

reset role;
