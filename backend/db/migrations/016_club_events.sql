-- Card Universe 7.0.1: a player's club notice names the player's club now, so the API's event hub can stop
-- sending a club's realtime notices (topic 'club:<id>') to a player who left or was removed from that club
-- (src/events.js). The club id never reaches the browser: the hub forwards only {t, id} as before.

set role cu_owner;

create or replace function cu.notify_club() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_table_name = 'clubs' then
    perform pg_notify('cu_events', jsonb_build_object('topic', 'club:' || new.id, 't', 'club', 'id', new.id)::text);
  else
    perform pg_notify('cu_events', jsonb_build_object('u', new.uid, 't', 'club', 'club', coalesce(new.data ->> 'club', ''))::text);
  end if;
  return null;
end $$;
revoke all on function cu.notify_club() from public;

reset role;
