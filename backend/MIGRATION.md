# Card Universe: moving from Firebase to PostgreSQL 18

This folder is the new backend: one Node.js API server (`src/`) in front of a PostgreSQL 18 database with row-level security (RLS). It replaces Firestore, the Cloud Functions and Firebase Authentication. The website talks to it through `cu-backend.js`, which is loaded by `cloud-sync.js`.

Nothing here has been provisioned or deployed. Production Firebase is untouched.

## What replaced what

| Firebase | PostgreSQL 18 / API |
| --- | --- |
| Firebase Authentication | `cu_auth.users`, plus rotating refresh tokens and email tokens. Endpoints: `/v1/auth/*`. UIDs are kept exactly. |
| `players/{uid}` | `cu.player_saves` (`items`, a server-managed `revision`, a generated `coin_balance`). Endpoints: `GET`/`PUT /v1/save`. |
| `publicConfig/game` | `cu.public_config`. Endpoints: `GET`/`PUT /v1/config`. |
| `partyGiftLinks/{id}` | `cu.party_gift_links`. Players see a pseudonym (`cu.gift_ref`), never the UID. |
| `coinGifts/{id}` | `cu.coin_gifts`, `cu.gift_send()`, `cu.gift_claim()`, and the append-only `cu.economy_audit`. |
| `onlinePlayers`, `onlineSeasons`, `onlineMatches`, `onlineQueues`, `onlineTournaments`, `onlineCodes`, `onlineRankLimits` | `cu.online_*` tables. The Arena logic (`arena/service.cjs`, `party-engine.js`, `poker-engine.js`) is the unchanged Cloud Functions code, running on a Postgres document store (`src/arena-store.js`). |
| Cloud Functions `arena` callable | `POST /v1/arena {op, data}` |
| `statsDays/{date}`, `statsVisitors/{id}` | `cu.stats_days`, `cu.stats_visitors`. Anyone can add to the counters through `POST /v1/stats` (counters only go up by one, known names only); only an administrator can read them (`GET /v1/stats/live`, `/recent`, `/totals`, `/days`). |
| `onSnapshot` listeners | `GET /v1/events` (Server-Sent Events from `pg_notify`). The page then re-reads through RLS, with a 30-second poll as a fallback. |

## RLS compared with the old Firestore rules

Every table has RLS turned on and forced. The API connects as `cu_api`, which has no privileges of its own. For each request, `cu_api` switches with `SET LOCAL ROLE` to `cu_anon`, `cu_player`, `cu_arena` or `cu_auth_service`, and the verified token claims go into `request.jwt.claims`.

These are tighter than the old Firestore rules:

- **Coin minting through gifts is fixed (B03).** The client no longer writes a `coinBalance`. The gift functions read the balance from the save itself, run as one transaction and pay out exactly once. The tests cover concurrent claims and overdraw attempts.
- **Gift links can't be listed** and show a pseudonym instead of the sender's UID (B34). Expired links are deleted every hour.
- **Saves are checked.** A save write must pass a key allowlist and a size cap. Wallet shapes that would reset the coin balance are refused. Writes use compare-and-swap on `revision`, so one device can't silently overwrite another (B06). Players can't delete their own save row.
- **The admin is a table, not an email in the code (B33).** The admin list lives in `cu.admins`, and admin writes are checked in the database.
- **Email and UID aren't shown to other players.** Arena views expose only display names.

Not changed: the coin economy itself is still calculated on the device (B04). Only gifts, claims and the Arena are decided by the server. That matches how the game worked before.

## Fixes to how profiles sync

- **Signing in shows only the account's data.** Guest or other-account progress on the device is not uploaded. It is kept as a recovery copy, which Account › Recovery can restore.
- **Signing out cleans up.** Unsynced changes are saved first. The account's data is then removed from the device, and any changes the server didn't receive are kept as a recovery copy. That copy is put back automatically at the next sign-in if nothing changed on the server in between.
- **Purchases and coins save right away.** A save is sent about 200 ms after any economy change. A `keepalive` save is also sent when the tab is hidden or closed.
- **Two devices are merged, not overwritten.** Coins become the server value plus this device's change. Owned items are combined, and history is combined by match id.

## Tests

You need PostgreSQL 18 and Node 22.

```
cd backend
npm install
DATABASE_ADMIN_URL=postgres://postgres@localhost:5432/postgres npm test         # 46 tests: RLS, gifts, Arena, auth, API, statistics, import
DATABASE_ADMIN_URL=postgres://postgres@localhost:5432/postgres npm run test:e2e # 6 browser tests of the real pages (Playwright)
```

## Runbook

### 1. Provision PostgreSQL 18

The recommendation is Railway, using its PostgreSQL 18 template. The API runs as a second Railway service from this `backend/` folder. Neon and Supabase also offer PostgreSQL 18 and work the same way, because nothing here depends on a particular host.

### 2. Create the schema

```
DATABASE_ADMIN_URL=<owner connection string> npm run migrate
psql "<owner connection string>" -c "alter role cu_api password '<long random password>'"
```

The migrations refuse to run again if a file changed after it was applied.

### 3. Configure the API (environment variables)

| Variable | Value |
| --- | --- |
| `DATABASE_URL` | Connection string for the `cu_api` role |
| `AUTH_JWT_SECRET` | At least 32 random bytes |
| `ALLOWED_ORIGINS` | The website origin, e.g. `https://brineplay.github.io` (no trailing slash) |
| `SITE_URL` | The website address used in email links |
| `TRUST_PROXY` | `1` behind Railway or another proxy |
| `MAIL_TRANSPORT`, `MAIL_FROM`, `RESEND_API_KEY` | `resend` is built in. Another provider needs one more transport in `src/mailer.js`. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` | Google Cloud OAuth web client. The redirect URI is `<SITE_URL>oauth-callback.html`. |
| `FIREBASE_SCRYPT_SIGNER_KEY`, `FIREBASE_SCRYPT_SALT_SEPARATOR`, `FIREBASE_SCRYPT_ROUNDS`, `FIREBASE_SCRYPT_MEM_COST` | From Firebase console › Authentication › Users › ⋮ › Password hash parameters. These values let existing passwords keep working. Each password is re-hashed on the player's first sign-in. |

Start the API with `npm start`. `GET /v1/health` reports its status.

### 4. Export from Firebase (read-only)

```
npm install --no-save firebase-admin
GOOGLE_APPLICATION_CREDENTIALS=key.json node scripts/export-firestore.js --project card-universe-0 --out exports/firestore.ndjson
firebase auth:export exports/auth-users.json --format=json --project card-universe-0
```

### 5. Rehearse the import

```
DATABASE_ADMIN_URL=... node scripts/import-auth-users.js exports/auth-users.json --dry-run
DATABASE_ADMIN_URL=... node scripts/import-firestore.js exports/firestore.ndjson --dry-run
```

Check the report:

- **Coin reconciliation:** the import exits with code 3 if any balance differs.
- **Rejected UIDs and email collisions.**
- **Quarantined documents:** they are never dropped.

### 6. Cutover

1. Publish `firebase/firestore.cutover.rules` in the Firebase console. This makes Firestore read-only, so stale installed apps can't change data after the export (B05).
2. Export again, then import for real (without `--dry-run`). Re-running is safe.
3. Put the API address in `account-config.js` (`window.CARD_UNIVERSE_API = { "url": "https://…" }`) and publish the site. The service worker cache version is `uno-universe-v6.2.0`, so installed apps pick up the new code.
4. Keep the Firebase project until players have been checked on the new backend.

## Known limits

- **Everyone signs in once more after the switch.** Firebase sign-in sessions can't be carried over. Accounts, passwords and Google sign-in keep working.
- **Signing out elsewhere isn't instant.** A revoked session can still be used for up to 15 minutes, until its access token expires.
- **Very large unsaved changes can be lost on close.** The keepalive save on page close only covers saves under 60 KB. Larger saves are sent on the next visit.
- **Merging after offline play keeps the server's achievement counters.** Matches played offline are still merged by id.
- **The site doesn't publish `backend/`.** On GitHub Pages, the root `_config.yml` excludes this folder.
- **Expect a merge conflict with the code-review branch** (`claude/project-thread-lcv9fs`), on the `?v=` version strings and `arena.js`.
