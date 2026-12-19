-- Card Universe on PostgreSQL 18: bookkeeping for the one-time Firestore import.
-- Owner-only; no request role can see these tables.

create table if not exists cu_meta.import_quarantine (
  path        text primary key,
  data        jsonb not null,
  reason      text not null,
  imported_at timestamptz not null default now()
);
create table if not exists cu_meta.import_saves (
  uid             text primary key,
  source_saved_at timestamptz,
  imported_at     timestamptz not null default now()
);
create table if not exists cu_meta.import_users (
  id          text primary key,
  source      jsonb not null,
  note        text,
  imported_at timestamptz not null default now()
);
alter table cu_meta.import_quarantine owner to cu_owner;
alter table cu_meta.import_saves owner to cu_owner;
alter table cu_meta.import_users owner to cu_owner;
grant usage on schema cu_meta to cu_owner;
revoke all on schema cu_meta from public;
