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
DATABASE_ADMIN_URL=postgres://postgres@localhost:5432/postgres npm test         # 70 tests: RLS, gifts, Arena, auth, passkeys, API, statistics, import, Firebase copy, email
DATABASE_ADMIN_URL=postgres://postgres@localhost:5432/postgres npm run test:e2e # 14 browser tests of the real pages (Playwright), including passkeys with a virtual authenticator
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
| `TRUST_PROXY` | `1` on Railway. Rate limits then use the player address from `X-Real-IP` (or the first `X-Forwarded-For` entry). Railway replaces both headers, so a browser cannot fake them. Leave it unset anywhere the API is reached without such a proxy. |
| `CLOUDFLARE_EMAIL_TOKEN` + `CLOUDFLARE_ACCOUNT_ID`, or `RESEND_API_KEY`, or `BREVO_API_KEY` (+ `MAIL_FROM`, e.g. `Card Universe <no-reply@carduniverse.app>`) | Account emails. With `MAIL_TRANSPORT` unset or `auto`, the provider whose key is set is used. Cloudflare Email Sending needs the Workers Paid plan to email any address. Brevo needs no domain: it sends from the address confirmed in the Brevo account. Railway blocks SMTP, so both use HTTP APIs. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` | Optional: the Firebase copy stores Firebase's own Google client. The redirect URI defaults to `<SITE_URL>oauth-callback.html` and must be listed in Google Cloud Console › Credentials › that client. |
| `GOOGLE_SIGNIN` | `off` hides the "Continue with Google" button and refuses Google sign-in. Accounts that only used Google get in with "Reset password" on the account page. Remove the variable to turn Google back on. |
| `FIREBASE_SCRYPT_SIGNER_KEY`, `FIREBASE_SCRYPT_SALT_SEPARATOR`, `FIREBASE_SCRYPT_ROUNDS`, `FIREBASE_SCRYPT_MEM_COST` | Optional: the Firebase copy reads them from Firebase and stores them in `cu_auth.provider_settings`. They let existing passwords keep working; each password is re-hashed on the player's first sign-in. |
| `WEBAUTHN_RP_ID`, `WEBAUTHN_ORIGINS` | Optional, for passkeys. By default the passkey domain is the host of `SITE_URL` (for example `carduniverse.app`) and the allowed origins are the `ALLOWED_ORIGINS` on that domain. Passkeys are tied to that domain: changing it later makes existing passkeys stop working. |
| `FIREBASE_SERVICE_ACCOUNT`, `FIREBASE_SYNC` | The Firebase copy (step 4). Remove both once the switch is done. |

Start the API with `npm start`. `GET /v1/health` reports its status.

### 4. Copy from Firebase (Firebase is only read)

1. Firebase console › Project settings › Service accounts › Generate new private key. Paste the whole file into the API's `FIREBASE_SERVICE_ACCOUNT` variable on Railway. Never commit it or send it in a chat.
2. Set `FIREBASE_SYNC` on the API and redeploy. The API runs the copy 5 seconds after it starts and logs one `[firebase-sync]` line with counts and account IDs only (also stored in `cu_meta.firebase_sync_runs`):
   - `check`: reads accounts, password settings, the Google client and every Firestore document; writes nothing.
   - `dry-run`: the whole import in transactions that are rolled back, with the coin reconciliation.
   - `import`: commits. It also stores the password settings and Google client, which the API starts using at once.
   - `follow`: `import` now and every `FIREBASE_SYNC_MINUTES` (default 10). Use it during the switch, so saves made in pages that were still open on the old version are copied too.
3. Read the report: `ok` means every coin balance matches. `needsReview` lists accounts with unusable IDs or shared emails and documents kept in quarantine (never dropped). `keptNewerSaves` are players whose save already changed on the new server; the copy never rolls those back.

The same copy runs from a computer: `FIREBASE_SERVICE_ACCOUNT="$(cat key.json)" DATABASE_ADMIN_URL=... node scripts/firebase-migrate.js check|dry-run|import`. The older file-based route (`scripts/export-firestore.js`, `firebase auth:export`, then `import-auth-users.js` and `import-firestore.js`) still works.

### 5. Switch

1. `FIREBASE_SYNC=follow` on the API; check the first report.
2. The game moves to its own address, carduniverse.app, served by the Railway `web` service (`www` redirects to it); the API is api.carduniverse.app. On the API set `SITE_URL=https://carduniverse.app/`; on `web` set `CU_API_URL=https://api.carduniverse.app`.
3. Merge to `main`, which publishes GitHub Pages with `account-config.js` naming `home: "https://carduniverse.app/"`. From then on every page on the old address runs `move-home.js` first: it uploads that browser's saved data once (`POST /v1/handoff`, one-time code, one hour) and opens the same page on carduniverse.app, which takes the data before the game starts. A guest keeps their progress without signing in. A browser that already has progress on the new address keeps it, and the moved data becomes a recovery copy. If the API cannot be reached, the old address keeps working and tries again on the next visit.
4. Players sign in once. A device that still holds progress made after its last Firebase save keeps it: the save format and the sync record are unchanged, so it is merged like any other device.
5. After a day or two, check the last report, then set `FIREBASE_SYNC=off` and remove `FIREBASE_SERVICE_ACCOUNT`. Keep the Firebase project as a backup until players have been checked.

## Known limits

- **Everyone signs in once more after the switch.** Firebase sign-in sessions can't be carried over. Accounts, passwords and Google sign-in keep working.
- **Signing out elsewhere isn't instant.** A revoked session can still be used for up to 15 minutes, until its access token expires.
- **Very large unsaved changes can be lost on close.** The keepalive save on page close only covers saves under 60 KB. Larger saves are sent on the next visit.
- **Merging after offline play keeps the server's achievement counters.** Matches played offline are still merged by id.
- **The site doesn't publish `backend/`.** On GitHub Pages, the root `_config.yml` excludes this folder.
- **Expect a merge conflict with the code-review branch** (`claude/project-thread-lcv9fs`), on the `?v=` version strings and `arena.js`.
