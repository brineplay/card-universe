-- Card Universe on PostgreSQL 18: trusted server-side operations and realtime.
--
-- Party coin gifts move coins between two players' saves, which a row policy
-- alone cannot express, so they run as SECURITY DEFINER functions. Each one
-- re-checks identity from the request claims, locks the rows it changes, and
-- writes an audit row in the same transaction.

set role cu_owner;

-- A stable pseudonym that identifies a gift recipient to the sender without
-- revealing their account UID (Firestore exposed the raw UID).
create or replace function cu.gift_ref(p_uid text) returns text
language sql immutable parallel safe set search_path = '' as $$
  select 'g_' || left(encode(sha256(convert_to('cu-gift:' || p_uid, 'UTF8')), 'hex'), 32)
$$;

create or replace function cu.fail(p_code text, p_message text) returns void
language plpgsql set search_path = '' as $$
begin
  raise exception '%: %', p_code, p_message using errcode = 'P0001';
end $$;

-- Replace the economy entry's coin count, keeping every other field and key.
create or replace function cu.with_coins(p_items jsonb, p_coins bigint) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare
  raw text := cu.economy_entry(p_items);
  doc jsonb;
  result jsonb;
begin
  doc := case when raw is null then '{"version":1}'::jsonb else raw::jsonb end;
  doc := jsonb_set(doc, '{coins}', to_jsonb(p_coins), true);
  select coalesce(jsonb_agg(e order by e ->> 'k' collate "C"), '[]'::jsonb) into result
    from (
      select e from jsonb_array_elements(p_items) e where e ->> 'k' <> 'cu-economy-v1'
      union all
      select jsonb_build_object('k', 'cu-economy-v1', 'v', doc::text)
    ) s(e);
  return result;
end $$;

-- Coins for gifting: a save without a wallet starts at 300, like economy.js.
create or replace function cu.gift_balance(p_items jsonb) returns bigint
language plpgsql immutable set search_path = '' as $$
declare raw text := cu.economy_entry(p_items); n bigint;
begin
  if raw is null then return 300; end if;
  n := cu.coins_of(p_items);
  if n is null then
    perform cu.fail('cu/invalid-balance', 'Invalid coin balance. Check your account save.');
  end if;
  if coalesce(raw::jsonb ->> 'version', '') <> '1' then
    perform cu.fail('cu/invalid-balance', 'Invalid coin balance. Check your account save.');
  end if;
  return n;
end $$;

-- partyGiftLinks get (by id, not list): the link must be under two hours old.
create or replace function cu.gift_link_get(p_id uuid)
returns table (to_ref text, room text, seat text, name text)
language plpgsql stable security definer set search_path = '' as $$
declare l cu.party_gift_links;
begin
  if not cu.verified() then perform cu.fail('cu/unauthenticated', 'Sign in with a verified email first.'); end if;
  select * into l from cu.party_gift_links g where g.id = p_id and g.created_at > now() - interval '2 hours';
  if not found then perform cu.fail('cu/expired', 'This player''s gift link expired.'); end if;
  if l.uid = cu.uid() then perform cu.fail('cu/mismatch', 'This gift link does not match the selected player.'); end if;
  return query select cu.gift_ref(l.uid), l.room, l.seat, l.name;
end $$;

-- Send a gift. 'transfer' deducts from the sender's save in the same
-- transaction; 'admin' is a verified administrator's grant with no deduction.
-- p_expected_revision is the sender's save revision the client last synced:
-- a different revision means another device changed the save first.
create or replace function cu.gift_send(
  p_id text, p_to_ref text, p_amount integer, p_mode text, p_link uuid,
  p_room text, p_seat text, p_name text, p_expected_revision bigint)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me text := cu.uid();
  g cu.coin_gifts;
  l cu.party_gift_links;
  s cu.player_saves;
  balance bigint;
  next_items jsonb;
  next_rev bigint;
begin
  if not cu.verified() then perform cu.fail('cu/unauthenticated', 'Sign in with a verified email to gift coins.'); end if;
  if p_amount is null or p_amount < 1 or p_amount > 1000000 then
    perform cu.fail('cu/invalid', 'Enter a whole coin amount from 1 to 1,000,000.');
  end if;
  if p_mode not in ('transfer','admin') then perform cu.fail('cu/invalid', 'Invalid gift mode.'); end if;
  if left(p_id, char_length(me) + 1) <> me || '_' or substr(p_id, char_length(me) + 2) !~ '^[0-9a-f-]{36}$' then
    perform cu.fail('cu/forbidden', 'Gift request belongs to another account.');
  end if;

  -- Idempotent replay of the same request.
  select * into g from cu.coin_gifts where id = p_id;
  if found then
    if g.from_uid <> me or g.amount <> p_amount or g.mode <> p_mode or g.link <> p_link then
      perform cu.fail('cu/used', 'Gift request already used.');
    end if;
    return jsonb_build_object('sent', true, 'replayed', true);
  end if;

  select * into l from cu.party_gift_links where id = p_link for share;
  if not found or l.created_at <= now() - interval '2 hours' then
    perform cu.fail('cu/expired', 'This player''s gift link expired.');
  end if;
  if l.room <> p_room or l.seat <> p_seat or cu.gift_ref(l.uid) <> p_to_ref or l.uid = me then
    perform cu.fail('cu/mismatch', 'This gift link does not match the selected player.');
  end if;

  if p_mode = 'admin' then
    if not cu.is_admin() then perform cu.fail('cu/forbidden', 'Administrator access denied.'); end if;
  else
    select * into s from cu.player_saves where uid = me for update;
    if not found or s.revision <> p_expected_revision then
      perform cu.fail('cu/conflict', 'Your account changed. Try again after sync.');
    end if;
    balance := cu.gift_balance(s.items);
    if balance < p_amount then perform cu.fail('cu/insufficient', 'Not enough coins.'); end if;
    next_items := cu.with_coins(s.items, balance - p_amount);
    if not cu.items_shape_ok(next_items) then perform cu.fail('cu/too-large', 'Account save exceeds the supported size.'); end if;
    update cu.player_saves set items = next_items, last_gift = p_id, saved_at = now()
     where uid = me returning revision into next_rev;
    insert into cu.economy_audit(actor_uid, subject_uid, kind, amount, ref, balance_before, balance_after)
      values (me, me, 'gift-sent', -p_amount, p_id, balance, balance - p_amount);
  end if;

  insert into cu.coin_gifts(id, from_uid, to_uid, amount, mode, link, room, seat, from_name)
    values (p_id, me, l.uid, p_amount, p_mode, p_link, p_room, p_seat, left(coalesce(p_name, 'Player'), 24));
  if p_mode = 'admin' then
    insert into cu.economy_audit(actor_uid, subject_uid, kind, amount, ref)
      values (me, l.uid, 'admin-grant-issued', p_amount, p_id);
  end if;

  if next_items is null then return jsonb_build_object('sent', true); end if;
  return jsonb_build_object('sent', true, 'items', next_items, 'revision', next_rev);
end $$;

-- Claim one pending gift exactly once. Returns null when there is nothing to
-- claim (already claimed, not ours, or missing), so a replay never pays twice.
create or replace function cu.gift_claim(p_id text, p_expected_revision bigint)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me text := cu.uid();
  g cu.coin_gifts;
  s cu.player_saves;
  balance bigint;
  next_items jsonb;
  next_rev bigint;
begin
  if not cu.verified() then perform cu.fail('cu/unauthenticated', 'Sign in with a verified email first.'); end if;
  select * into g from cu.coin_gifts where id = p_id for update;
  if not found or g.to_uid <> me or g.claimed_at is not null then return null; end if;
  select * into s from cu.player_saves where uid = me for update;
  if not found or s.revision <> p_expected_revision then
    perform cu.fail('cu/conflict', 'Your account changed. Gift will be retried.');
  end if;
  balance := cu.gift_balance(s.items);
  if balance + g.amount > 9007199254740991 then perform cu.fail('cu/too-large', 'Coin balance is too large.'); end if;
  next_items := cu.with_coins(s.items, balance + g.amount);
  if not cu.items_shape_ok(next_items) then perform cu.fail('cu/too-large', 'Account save exceeds the supported size.'); end if;
  update cu.player_saves set items = next_items, last_gift = p_id, saved_at = now()
   where uid = me returning revision into next_rev;
  update cu.coin_gifts set claimed_at = now() where id = p_id;
  insert into cu.economy_audit(actor_uid, subject_uid, kind, amount, ref, balance_before, balance_after)
    values (me, me, case when g.mode = 'admin' then 'admin-grant-claimed' else 'gift-claimed' end,
            g.amount, p_id, balance, balance + g.amount);
  return jsonb_build_object('received', g.amount, 'name', g.from_name, 'items', next_items, 'revision', next_rev);
end $$;

-- Housekeeping, safe to run from a scheduler: links are useless after 2 hours.
create or replace function cu.cleanup_expired() returns integer
language sql security definer set search_path = '' as $$
  with gone as (delete from cu.party_gift_links where created_at < now() - interval '1 day' returning 1)
  select count(*)::integer from gone
$$;

-- ---------------------------------------------------------------------------
-- Realtime: replaces Firestore onSnapshot. A notification carries only the
-- owning UID and what changed, never data; each client then re-reads through
-- its own row-level security.
-- ---------------------------------------------------------------------------
create or replace function cu.notify_change() returns trigger
language plpgsql set search_path = '' as $$
declare r jsonb := to_jsonb(new); payload jsonb;
begin
  payload := case tg_table_name
    when 'player_saves'         then jsonb_build_object('u', r ->> 'uid', 't', 'save')
    when 'online_players'       then jsonb_build_object('u', r ->> 'uid', 't', 'arena')
    when 'online_player_views'  then jsonb_build_object('u', r ->> 'uid', 't', 'view', 'id', r ->> 'match_id')
    when 'online_season_scores' then jsonb_build_object('u', r ->> 'uid', 't', 'score', 'id', r ->> 'season')
    when 'online_history'       then jsonb_build_object('u', r ->> 'uid', 't', 'history')
    when 'coin_gifts'           then jsonb_build_object('u', r ->> 'to_uid', 't', 'gift')
  end;
  perform pg_notify('cu_events', payload::text);
  return null;
end $$;

do $$
declare t text;
begin
  foreach t in array array['player_saves','online_players','online_player_views','online_season_scores','online_history','coin_gifts'] loop
    execute format('drop trigger if exists notify_change on cu.%I', t);
    execute format('create trigger notify_change after insert or update on cu.%I for each row execute function cu.notify_change()', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Function privileges: nothing is executable by PUBLIC; each role gets only
-- what its requests and policies call.
-- ---------------------------------------------------------------------------
revoke all on all functions in schema cu from public;
grant execute on function
  cu.claims(), cu.uid(), cu.verified(), cu.is_admin(),
  cu.items_shape_ok(jsonb), cu.items_allowed(jsonb), cu.economy_entry(jsonb), cu.coins_of(jsonb)
  to cu_anon, cu_player, cu_arena;
grant execute on function
  cu.gift_link_get(uuid),
  cu.gift_send(text, text, integer, text, uuid, text, text, text, bigint),
  cu.gift_claim(text, bigint)
  to cu_player;
grant execute on function cu.cleanup_expired() to cu_arena;

reset role;
