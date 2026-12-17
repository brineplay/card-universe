-- Card Universe on PostgreSQL 18: accounts and sessions (replaces Firebase Auth).
--
-- Player IDs stay exactly the Firebase UIDs they were, so every save, gift and
-- Arena record keeps its owner. Imported Firebase password hashes are verified
-- with Firebase's scrypt variant on first sign-in and then re-hashed natively.

set role cu_owner;

create table if not exists cu_auth.users (
  id                  text primary key check (id ~ '^[A-Za-z0-9_-]{1,128}$'),
  email               text check (email is null or (email = lower(email)
                        and char_length(email) between 3 and 254 and position('@' in email) > 1)),
  email_verified      boolean not null default false,
  -- 'scrypt$N$r$p$salt$hash' (native) or 'fbscrypt$salt$hash' (imported Firebase).
  password_hash       text,
  google_sub          text unique,
  display_name        text check (char_length(display_name) <= 128),
  disabled            boolean not null default false,
  source              text not null default 'native' check (source in ('native','firebase')),
  created_at          timestamptz not null default now(),
  last_sign_in_at     timestamptz,
  password_updated_at timestamptz,
  -- Sessions issued before this instant are rejected (sign out everywhere).
  sessions_valid_after timestamptz not null default '-infinity'
);
create unique index if not exists users_email_unique on cu_auth.users(email) where email is not null;

-- Rotating refresh tokens. Only SHA-256 hashes are stored.
create table if not exists cu_auth.refresh_tokens (
  id          uuid primary key default uuidv7(),
  user_id     text not null references cu_auth.users(id) on delete cascade,
  family      uuid not null,
  token_hash  bytea not null unique,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null,
  used_at     timestamptz,
  revoked_at  timestamptz,
  user_agent  text check (char_length(user_agent) <= 256)
);
create index if not exists refresh_tokens_family on cu_auth.refresh_tokens(family);
create index if not exists refresh_tokens_user on cu_auth.refresh_tokens(user_id);

-- Single-use email verification and password reset tokens (hashed).
create table if not exists cu_auth.email_tokens (
  token_hash bytea primary key,
  user_id    text not null references cu_auth.users(id) on delete cascade,
  purpose    text not null check (purpose in ('verify','reset')),
  email      text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at    timestamptz
);
create index if not exists email_tokens_user on cu_auth.email_tokens(user_id, purpose);

-- Fixed-window rate limits shared by every API instance.
create table if not exists cu_auth.rate_limits (
  key          text primary key,
  window_start timestamptz not null,
  hits         integer not null
);

reset role;
