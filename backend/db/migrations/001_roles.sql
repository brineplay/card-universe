-- Card Universe on PostgreSQL 18: roles.
--
-- Roles are cluster-wide. Every role below is NOLOGIN except cu_api, which the
-- API server uses to connect. cu_api has no table privileges of its own
-- (NOINHERIT); for each request it switches with SET LOCAL ROLE to exactly one
-- of the request roles, so row-level security always applies:
--
--   cu_anon          signed-out visitors (public game policy only)
--   cu_player        a signed-in player; RLS reads the verified token claims
--   cu_arena         the trusted Arena engine (server-only competitive state)
--   cu_auth_service  the sign-in service (accounts, sessions, email tokens)
--
-- cu_owner owns every schema object. Migrations and the Firestore import run as
-- cu_owner. Passwords are never stored in this file: set the cu_api password
-- with ALTER ROLE at deployment time.

do $$
declare r text;
begin
  foreach r in array array['cu_owner','cu_anon','cu_player','cu_arena','cu_auth_service'] loop
    if not exists (select 1 from pg_roles where rolname = r) then
      execute format('create role %I nologin', r);
    end if;
  end loop;
  if not exists (select 1 from pg_roles where rolname = 'cu_api') then
    create role cu_api login noinherit;
  end if;
end $$;

alter role cu_api noinherit;

-- PostgreSQL 16+ grant options: cu_api may SET ROLE to each request role but
-- never inherits their privileges implicitly.
-- The migrating login (for example the hosting provider's admin role) must be
-- able to SET ROLE cu_owner so that every object is owned by cu_owner.
grant cu_owner to current_user with inherit false, set true;

grant cu_anon         to cu_api with inherit false, set true;
grant cu_player       to cu_api with inherit false, set true;
grant cu_arena        to cu_api with inherit false, set true;
grant cu_auth_service to cu_api with inherit false, set true;
