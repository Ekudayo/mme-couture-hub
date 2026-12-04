# Changelog

Notable changes to Madame Couture Hub, newest first.

## 2026-12-04

### Fixed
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

### Verified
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
