# Changelog

Notable changes to Madame Couture Hub, newest first.

## 2026-12-04

### Added
- **Password recovery.** `POST /auth/forgot-password` issues a single-use link
  (`server/lib/passwordReset.js`) that expires after 30 minutes. Only the SHA-256
  of the token is stored; one live link per account, retired on use, capped at 5
  requests per IP + email per 15 minutes. The `202` body is identical for unknown
  emails, so the endpoint cannot be used to discover accounts.
  `POST /auth/reset-password` consumes the link and returns a session payload.
  The sign-in card now has a **Forgot password?** link, and `#/reset?token=…`
  renders a "Choose a new password" form (password + confirmation).
- **Account email delivery.** `server/lib/mailer.js` posts to the Resend HTTP API
  with `fetch` — no dependency — and is enabled when both `RESEND_API_KEY` and
  `MAIL_FROM` are set. `/auth/forgot-password` then emails the reset link (built
  from `APP_ORIGIN`, or the request origin) and no longer returns the token. A
  provider rejection surfaces as `502`; with no transport, production answers
  `503` instead of the previous silent success.
- **`npm run reset:password -- <email> [new-password]`** sets a password directly
  in the store and revokes every session — the escape hatch when email cannot be
  delivered at all.
- **Demo delivery:** there is no mail transport by default, so outside
  production the link is returned as `resetToken` / `resetPath` and shown on
  screen marked as demo mode; in production the token is withheld.

### Security
- **Sign-in timing no longer reveals which emails are registered.** bcrypt only
  ran for real accounts, so an unknown address answered measurably faster than a
  wrong password; a miss is now padded with a throwaway comparison against a
  decoy hash, keeping both paths equally slow (`burnPasswordComparison`).
- **Password changes revoke every existing session.** Users carry a
  `tokenVersion` that is included in the JWT (`tv`); a reset or an in-app
  password change bumps it, so any older token — other devices included — now
  answers `401 This session is no longer valid`. `PATCH /auth/profile` returns a
  replacement token which the settings screen stores, keeping the current tab
  signed in. Tokens minted before this change carry no `tv` and keep working
  (treated as version 0).

### Fixed
- **Client-file changes now reach the other side in realtime.** `POST
  /clients/:id/measurements` published `client:updated` into a *conversation* room
  (or the literal room `conv:none` when the client had no thread yet) carrying only
  `{ clientId }`, and nothing in the SPA subscribed — so a saved measurement left an
  open client book or client file stale. Measurements and both pattern writes now
  publish the full private client view to the atelier's `designer:<id>` room and the
  client's `user:<id>` room, and `public/js/realtime.js` bridges `client:updated` →
  `realtime:client`, which the SPA already re-renders `#/clients…` on. The
  `notifications:read` event had the same missing listener; it now clears the badge
  in a user's other tabs.
- **Seeded measurement history was dated in the future.** Every `measurement(…)` in
  `server/db/seed.js` passed a *negative* day count to `timestampDaysAgo()` (negative
  means ahead of now), so demo client files showed 2027 dates and the initial
  consultation as the most recent set. The day counts are now positive, matching the
  rest of the seed (`createdAt(120)`, `paidDaysAgo: 1`). Existing local
  `data/db.json` keeps the old dates until it is regenerated (`npm run seed:reset`).
- **A password change can no longer be silently dropped.** `PATCH /auth/profile`
  only acted when `currentPassword` was truthy, so a request that carried just
  `newPassword` answered `200` and changed nothing — and the settings screen
  toasted "Password updated." Both halves are now required (`422` naming the
  missing field), and whitespace-only `phone`/`title` values are trimmed, so
  clearing the phone field saves as empty instead of failing
  `422 phone must be at least 1 characters`.
- **A customer's profile edit now reaches their atelier.** The client book renders
  the `clients` row, which kept the name and phone captured at registration;
  `PATCH /auth/profile` now mirrors `name`/`phone` onto the linked client record.
- **A rejected sign-in no longer masquerades as an expired session.**
  `public/js/api.js` treated *any* `401` as "session expired": it cleared the
  session and fired `auth:expired`, which re-rendered the sign-in screen, dropped
  the email the user had typed and replaced the server's "Email or password is
  incorrect." with "Your session expired. Please sign in again." Combined with a
  server started before the `/auth/me` fix above — where every successful sign-in
  bounced straight back to the form — the app looked like it refused to let
  newly registered accounts in. A `401` now expires the session only when the
  request actually carried a bearer token *and* the endpoint is not
  `/auth/login` or `/auth/register`.
- **`GET /api/auth/me` and `PATCH /api/auth/profile` failed for signed-in users.**
  Both handlers depended on `req.user`, but the auth router is mounted *before*
  the global `authenticate()` middleware (so `/register` and `/login` stay
  public), which meant `req.user` was always undefined. `/auth/me` answered
  `401` — breaking the SPA's boot `refreshSession()` and therefore the settings
  screen — and `/auth/profile` threw on `req.user.passwordHash` and answered
  `500`. Both routes now resolve the bearer token through a small `requireUser`
  middleware in `server/routes/auth.routes.js`, which also populates
  `req.actor`. Mounting order is unchanged.

### Changed
- **The module-parse guard moved out of `tests/client.test.js` and now covers the
  test tree.** It walked only `server/` and `public/js/`, so a duplicated
  `test(...)` header in a test file could never be caught — and a guard living
  inside a test file cannot catch that file at all. `tests/syntax.test.js` now
  parses `server/`, `public/js/`, `tests/` and `scripts/` (skipping absent
  directories) and reports the offending path with the first lines of Node's
  `--check` error, instead of a bare "Unexpected end of input" at the end of a file.
- **One throttle helper for sign-in and password reset.** The two copy-pasted
  attempt maps in `server/routes/auth.routes.js` are now a single
  `createAttemptLimiter({ windowMs, max, message })`; records are dropped when
  their window lapses (pruned in bulk past 1 000 keys) instead of accumulating
  for the life of the process.
- **Auth and validation rejections are now visible in the server terminal.**
  Failed sign-ins log `[auth] 401 <reason> · POST /api/auth/login`, separating
  "no account for that email" from "wrong password for existing account";
  rejected tokens separate "session token expired", "invalid session token" and
  "session user no longer exists"; other 4xx responses log
  `[api] <status> <METHOD> <url> · <message>`. Previously a failed registration
  left no trace at all. Silence is kept under `NODE_ENV=test`.
- **The boot-time session probe no longer claims "Your session expired".** A
  token left over from an earlier run is discarded quietly (`{ quiet: true }`)
  and the sign-in card is shown; the toast is reserved for a session that dies
  while the app is in use.
- **Sign-in trims the password** before comparing, matching `str()` trimming at
  registration, so a password pasted with a trailing space or newline still
  works.

### Verified
- **The new parse guard was checked against the defect it targets.** Planting
  `tests/zz-probe.js` containing a duplicated `test(...)` header fails it with
  `tests\zz-probe.js` and `SyntaxError: missing ) after argument list` pointing at
  the planted line; the probe was deleted after the run. **39 tests pass**
  (`node --test`).
- **Two new tests cover the realtime fix, and both fail on the previous code.**
  `tests/platform.test.js` spies on `io.to` and asserts a saved measurement publishes
  `client:updated` to `designer:dsg_noor` *and* `user:usr_clara` with the new record
  in the payload — reverting `server/routes/clients.routes.js` yields
  `actual: ['conv:conv_noor_clara'], expected: ['designer:dsg_noor', 'user:usr_clara']`.
  `tests/client.test.js` drives `public/js/realtime.js` with a stubbed socket and
  asserts the DOM bridge for `client:updated` and `notifications:read` — reverting
  `realtime.js` yields `client:updated must be bridged to the DOM`. **39 tests pass**
  (`node --test`).
- **Four new subtests in `tests/auth.test.js` cover the fixes above: a password
  change without `currentPassword` → `422` (the old handler answered `200` and
  changed nothing), whitespace-only `phone` saves as `""` (previously `422`, old
  number kept), a customer rename/phone update lands on the `clients` row their
  atelier sees, and eight bad sign-ins plus five reset requests still trip the
  `429` throttles. Stashing `server/routes/auth.routes.js` to its previous
  revision fails the first three (`200 !== 422`, `422 !== 200`,
  `'Clara Beaumont' !== 'Clara Beaumont-Noor'`) and passes with the fix;
  **37 tests pass** (`node --test`).
- `tests/auth.test.js` gained two subtests: session refresh (valid token → `200`
  with designer context plus unread count; anonymous or tampered token → `401`)
  and profile updates (`name`/`phone`/`title` patch, wrong current password →
  `422`, password change rotates credentials so the old password no longer signs
  in). Reverting `server/routes/auth.routes.js` to `7bbc92f` makes both fail
  (`401 !== 200`, `500 !== 401`); **29 tests pass** with the fix.
- Temporary `_debug_*` diagnostics from the investigation were deleted and are
  now covered by `.gitignore` alongside the other local validation artifacts.
- `tests/client.test.js` covers the sign-in failure path with stubbed
  `localStorage`/`window`/`fetch`: a `401` from `/auth/login` keeps the token and
  fires no `auth:expired` event, while a `401` from a token-bearing `/orders`
  request clears it. Reverting `public/js/api.js` fails that test
  (`actual: null, expected: 'token-123'`); **30 tests pass**.
- New assertions: an expired token → `401 Authentication required`; a validly
  signed token for a deleted user → `401 This session is no longer valid`; a
  password padded with whitespace still signs in. The log lines were confirmed
  by driving the real handlers: `[auth] 401 wrong password for existing account`,
  `[api] 404 … invite code is not recognised`,
  `[api] 422 … name must be at least 2 characters`,
  `[auth] 401 session token expired`. `tests/helpers.js` sets `NODE_ENV=test`
  so the breadcrumbs stay out of test output.

## 2026-12-02

### Fixed
- **`npm test` failed on Node 24** with `Cannot find module '.../tests'`. The
  script passed `tests` as a positional argument to `node --test`; Node 24
  resolves that as a module entry point instead of a directory. The script is
  now a bare `node --test`, which auto-discovers `tests/*.test.js` identically
  on Node 20 (the Docker base image) and Node 24 (current LTS) — both CI matrix
  jobs pass.

### Changed
- **CI** (`.github/workflows/ci.yml`) runs the suite on Node 20 and Node 24 with
  `npm ci`, triggered on every push to `main` and on pull requests.
- **Deployment** metadata: `Dockerfile` (production image on `node:20-alpine`,
  unprivileged user, `/api/health` healthcheck), `render.yaml` blueprint with a
  1 GB persistent disk, `.dockerignore`, and a `Procfile` for Railway/Fly/Heroku
  style hosts. Docker and Render setup landed in `44aa273`.
- **Styling** compatibility: added the standard `line-clamp` property alongside
  the prefixed form.

### Verified
- 27 tests pass locally (`node --test`); CI run on `0e10a23` green on both
  Node 20 and Node 24.
- `npm start` boots the platform on `http://localhost:4000`: `GET /api/health`
  returns `{"status":"ok", …}`, `GET /` serves the SPA shell, and
  `POST /api/auth/login` issues a JWT for the seeded demo accounts.

### Notes
- `data/db.json` (the JSON document store) and `uploads/*` are local runtime
  state and intentionally untracked; the store re-seeds on first boot.
