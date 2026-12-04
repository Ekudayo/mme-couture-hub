# Madame Couture Hub

A multi-tenant fashion marketplace for independent ateliers: a master admin control room, per-design house dashboards, and a private client workspace connected by realtime conversation, persistent bespoke fit records and an automated order workflow guide.

```
 Admin ──┐                         ┌── Realtime (Socket.IO)
         ├── Platform API ──────────┤
Designer ┘        │                └── Workflow engine (7 rules)
                  │
Customer ─────────┘
```

## What is inside

| Area | Delivered |
| --- | --- |
| **Roles & tenancy** | Three enforced roles (`admin`, `designer`, `customer`). Every designer owns an atelier tenant; portfolios, clients, measurements, patterns, orders and conversations are scoped to it. Admin has deliberate cross-tenant oversight. |
| **Designer dashboard** | KPIs (collected revenue, outstanding balance, clients, unread messages), live pipeline, stage + payment watchlists, collection deadlines, portfolio editor with image uploads, client book. |
| **Master admin dashboard** | Platform GMV, collections vs. outstanding, revenue/intake chart (8 weeks), workflow pipeline with overdue counts, delivery-risk register, atelier leaderboard, approval queue, activity feed and automation console. |
| **Realtime messaging** | Direct designer ↔ client threads over Socket.IO: text, **style reference images**, structured **fabric specification logs**, automated **milestone messages**, typing indicators, read receipts and unread badges. Admins have read-only oversight. |
| **Client designer profile** | Persistent, append-only **measurement history** (client or atelier recorded, unit aware) and **versioned bespoke pattern data** (base size, ease, seam allowance, status, notes), plus fabric log history and the linked conversation. |
| **Automated tracking** | An eleven-stage couture workflow with per-stage guidance for the artisan *and* the customer, three-instalment payment schedules, milestone forecasts that re-plan when stages advance, and a six-rule engine that raises deduplicated reminders for stages, payments, delivery countdowns, collection deadlines and atelier approvals. |

## Quick start

Requires Node.js 20+.

```bash
npm install
npm start
# open http://localhost:4000
```

On first boot the server seeds a realistic demo platform into `data/db.json`. Delete that file (or run `npm run seed:reset`) to start fresh.

### Demo accounts — password `Passw0rd!23`

| Role | Email | Notes |
| --- | --- | --- |
| Admin | `admin@mme.local` | Master platform control |
| Designer | `amelie@atelier-noor.com` | Atelier Noor — active, invite code `NOOR-2026` |
| Designer | `kenji@mori-tailoring.com` | Mori Tailoring — active, invite code `MORI-2026` |
| Designer | `ines@maison-lumiere.com` | Pending approval (approve from the admin dashboard) |
| Client | `clara@example.com` | Bride with measurements, patterns and an open commission |
| Client | `nadia@example.com` | Mori client with delivered and completed orders |

## Try the flow end to end

1. **Admin** → *Platform overview* → approve **Maison Lumière** in the approval queue; watch the atelier receive a notification.
2. **Designer (Atelier Noor)** → *Orders* → open **ORD-2026-0114** → *Advance stage* → the client is notified, a milestone message is posted into the conversation and remaining forecasts are recalculated.
3. **Client (Clara)** → *Conversations* → attach a reference image, then settle the outstanding instalment from the order page.
4. **Designer** → *Client book* → *Clara Beaumont* → record new measurements and archive a new pattern version.
5. **Admin** → *Analytics* → *Run automation cycle* and inspect the idempotent ledger of reminders (a second immediate run raises none).

## Configuration

Copy `.env.example` to `.env`:

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `4000` | HTTP port |
| `JWT_SECRET` | dev fallback | **Change in production** |
| `DATA_DIR` | `./data` | JSON document store location |
| `UPLOADS_DIR` | `./uploads` | Uploaded reference images |
| `ENGINE_INTERVAL_MS` | `60000` | Automation cycle frequency |
| `CURRENCY` | `USD` | Default display currency |
| `RESEND_API_KEY` | — | Resend API key for account email (password resets) |
| `MAIL_FROM` | — | Sender for account email, e.g. `Atelier Hub <no-reply@yourdomain.com>` — must be a verified Resend sender |
| `APP_ORIGIN` | request origin | Absolute base URL used in reset links, e.g. `https://hub.example.com` |

## Scripts

| Command | Description |
| --- | --- |
| `npm start` | Run the platform |
| `npm run dev` | Run with `--watch` auto restart |
| `npm test` | Full test suite (`node --test`) |
| `npm run seed:reset` | Delete the store and uploaded files; reseeds on next boot |
| `npm run reset:password -- <email> [new-password]` | Set a password directly in the store and revoke every session — the escape hatch when email is unavailable |

## Project layout

```
server/
  index.js              CLI entry (delegates to lib/server.js)
  lib/server.js         App factory: Express, Socket.IO, routes, engine lifecycle
  config.js             Env loading
  db/store.js           Atomic JSON document store
  db/seed.js            Demo platform (users, ateliers, orders, conversations…)
  lib/workflow.js       11-stage lifecycle, milestones, payment schedule, guards
  lib/engine.js         Automation rules (deduplicated notifications)
  lib/messaging.js      Single write path for messages + system milestones
  lib/notify.js         Notification persistence + socket push
  lib/analytics.js      Platform metrics, pipeline, bottlenecks, leaderboards
  lib/auth.js           bcrypt + JWT + role guards, session token versions
  lib/passwordReset.js  Single-use, hashed, 30-minute reset links
  lib/mailer.js         Resend transport over fetch (no dependency) + demo fallback
  routes/               auth, designers, portfolio, clients, orders,
                        conversations, collections, notifications, dashboard,
                        uploads, admin
  realtime/socket.js    Authenticated Socket.IO rooms (user, atelier, thread)
public/                 Zero-build SPA (ES modules) + design system + SVG art
tests/                  auth/RBAC, workflow engine, platform flows, static checks
```

See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) and [`docs/API.md`](docs/API.md).
Recent changes are recorded in [`CHANGELOG.md`](CHANGELOG.md).

## Continuous integration

`.github/workflows/ci.yml` runs `npm ci` and `npm test` on Node 20 and Node 24
for every push to `main` and every pull request.

The test script is a bare `node --test`, which discovers `tests/*.test.js`
automatically. Do not pass `tests` as an argument: Node 24 resolves a positional
argument as a module entry point and fails with `MODULE_NOT_FOUND`.

## Security notes

- Passwords hashed with bcrypt; JWTs expire after 12 hours; login attempts are rate-limited per IP + email.
- **Password recovery:** `/auth/forgot-password` issues single-use, SHA-256-hashed links that expire after 30 minutes (one live link per account, 5 requests per IP + email per 15 minutes). The response is identical for unknown emails, so it cannot be used to discover accounts.
- **Session revocation:** users carry a `tokenVersion`; both a reset and an in-app password change bump it, which invalidates every token issued earlier. The endpoint that made the change receives a replacement token so the current tab stays signed in.
- All tenant data is authorised on the server — the client UI never receives records from another atelier.
- Uploads accept only PNG/JPEG/WEBP/GIF up to 4 MB and are stored with generated filenames.
- Messages are rendered with HTML escaping; URLs are restricted to local `/uploads/` and `/media/` paths.
- **Account email:** password resets are delivered through the [Resend](https://resend.com) HTTP API when `RESEND_API_KEY` and `MAIL_FROM` are set (no npm dependency — it uses `fetch`). Without them, outside production the link is returned by the API and rendered on screen (labelled demo mode), and in production the endpoint answers `503 Password email delivery is not configured` instead of pretending an email went out. A provider rejection surfaces as `502`.
- `npm run reset:password -- <email>` sets a password directly against the store for when email is not available at all; it also revokes every session.

## Deployment

This is a **long-running Node server**, not a static site: it keeps its JSON store
and uploaded images on the filesystem and maintains Socket.IO connections. Host it
somewhere with a persistent disk and long-lived processes — Render, Railway, Fly.io,
or any Docker host.

> **Vercel / Netlify serverless are not suitable.** Their filesystem is read-only and
> ephemeral and they do not support persistent WebSockets, so `data/db.json` would be
> lost on every cold start and realtime messaging would break.

### Render (Blueprint)

`render.yaml` describes the whole service, including a 1 GB persistent disk:

1. Push this repository to GitHub.
2. In Render, choose **New → Blueprint** and select the repository.
3. Render generates `JWT_SECRET` automatically and mounts the disk at `/var/data`.

### Railway / Fly.io / Heroku-style hosts

A `Procfile` (`web: node server/index.js`) is included. Configure the same environment
variables and attach a volume, pointing both writable paths at it.

### Docker

```bash
docker build -t mme-couture-hub .
docker run -p 4000:4000 \
  -e JWT_SECRET="$(openssl rand -hex 32)" \
  -v mme_data:/data \
  -v mme_uploads:/uploads \
  mme-couture-hub
```

### Required environment variables

| Variable | Production value |
| --- | --- |
| `JWT_SECRET` | Long random secret — the built-in dev fallback must never be used publicly |
| `DATA_DIR` | Path on the persistent disk, e.g. `/var/data` |
| `UPLOADS_DIR` | Path on the persistent disk, e.g. `/var/uploads` |
| `PORT` | Usually injected by the host |

## Production hardening checklist

Replace the JSON store with Postgres, move uploads to object storage behind signed URLs, add email/SMS delivery for notifications, rotate `JWT_SECRET`, and put Socket.IO behind a sticky-session load balancer with a Redis adapter.
