-- Card Universe on PostgreSQL 18: passkeys (Face ID, Touch ID, fingerprint,
-- Windows Hello, phone screen lock, security keys) for signing in.
--
-- A player adds a passkey to an account they are already signed in to, then
-- signs in with it on any device that has it (passkeys sync through iCloud
-- Keychain, Google Password Manager and other password managers). Only the
-- public key is stored; the private key never leaves the player's device.
-- Only the sign-in service reads or writes these tables.

set role cu_owner;

create table if not exists cu_auth.passkeys (
  id             uuid primary key default uuidv7(),
  user_id        text not null references cu_auth.users(id) on delete cascade,
  -- WebAuthn credential ID as the browser reports it (base64url).
  credential_id  text not null unique check (char_length(credential_id) between 16 and 1400 and credential_id ~ '^[A-Za-z0-9_-]+$'),
  public_key     bytea not null check (octet_length(public_key) between 16 and 4096),
  sign_count     bigint not null default 0 check (sign_count >= 0),
  transports     text[] not null default '{}' check (cardinality(transports) <= 8),
  -- Which password manager or authenticator made it (AAGUID), and whether it syncs.
  aaguid         uuid,
  backed_up      boolean not null default false,
  name           text not null check (char_length(name) between 1 and 64),
  created_at     timestamptz not null default now(),
  last_used_at   timestamptz
);
create index if not exists passkeys_user on cu_auth.passkeys(user_id);

-- One-time challenges, kept server-side because the API is called cross-origin
-- without cookies. Each is used at most once and expires after five minutes.
create table if not exists cu_auth.passkey_challenges (
  challenge  text primary key check (challenge ~ '^[A-Za-z0-9_-]{32,128}$'),
  purpose    text not null check (purpose in ('register','signin')),
  user_id    text references cu_auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  check ((purpose = 'register') = (user_id is not null))
);
create index if not exists passkey_challenges_expiry on cu_auth.passkey_challenges(expires_at);

do $$
declare t text;
begin
  foreach t in array array['passkeys','passkey_challenges'] loop
    execute format('alter table cu_auth.%I enable row level security', t);
    execute format('alter table cu_auth.%I force row level security', t);
    execute format('revoke all on cu_auth.%I from public', t);
    execute format('drop policy if exists owner_all on cu_auth.%I', t);
    execute format('create policy owner_all on cu_auth.%I for all to cu_owner using (true) with check (true)', t);
    execute format('drop policy if exists service_all on cu_auth.%I', t);
    execute format('create policy service_all on cu_auth.%I for all to cu_auth_service using (true) with check (true)', t);
    execute format('grant select, insert, update, delete on cu_auth.%I to cu_auth_service', t);
  end loop;
end $$;

reset role;
