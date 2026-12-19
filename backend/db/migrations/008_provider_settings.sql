-- Card Universe on PostgreSQL 18: sign-in settings copied from Firebase.
-- scripts/firebase-migrate.js stores the Firebase password hash parameters
-- (needed to accept imported passwords) and the Google sign-in client here, so
-- the owner does not have to copy them into the host's settings by hand.
-- Values set in the environment (FIREBASE_SCRYPT_*, GOOGLE_*) take precedence.
-- Only the owner writes; the sign-in service may read; no player role sees it.

set role cu_owner;

create table if not exists cu_auth.provider_settings (
  key        text primary key check (key in ('firebase_scrypt', 'google')),
  value      jsonb not null check (jsonb_typeof(value) = 'object'),
  updated_at timestamptz not null default now()
);
alter table cu_auth.provider_settings enable row level security;
alter table cu_auth.provider_settings force row level security;
revoke all on cu_auth.provider_settings from public;
drop policy if exists owner_all on cu_auth.provider_settings;
create policy owner_all on cu_auth.provider_settings for all to cu_owner using (true) with check (true);
drop policy if exists service_read on cu_auth.provider_settings;
create policy service_read on cu_auth.provider_settings for select to cu_auth_service using (true);
grant select on cu_auth.provider_settings to cu_auth_service;

reset role;

-- One row per run of the Firebase copy, for the record (counts only, no personal data).
create table if not exists cu_meta.firebase_sync_runs (
  id         bigint generated always as identity primary key,
  mode       text not null,
  report     jsonb not null,
  ran_at     timestamptz not null default now()
);
alter table cu_meta.firebase_sync_runs owner to cu_owner;
