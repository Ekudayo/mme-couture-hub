# Changelog

Notable changes to Madame Couture Hub, newest first.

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
