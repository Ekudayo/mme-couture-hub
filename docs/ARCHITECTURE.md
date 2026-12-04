# Architecture

## Layers

```
Browser SPA (public/js, ES modules, hash router)
        │  REST /api/*                WebSocket /socket.io
        ▼                                   ▼
Express routers ──── authenticate() ──── Socket.IO gateway (JWT handshake)
        │                                   │
        ├── Workflow domain (lib/workflow.js)
        ├── Messaging service (lib/messaging.js)
        ├── Notifier (lib/notify.js) ─── socket rooms
        ├── Automation engine (lib/engine.js)
        └── JSON document store (db/store.js)
```

## Multi-tenancy model

Every designer owns a tenant keyed by `designerId`. The JWT carries the tenant, and `authenticate()` attaches `req.designer` (the atelier) or `req.clientProfile` to each request. Each route re-checks ownership before returning or mutating data (`assertDesignerScope`, `access()`, `load()` helpers), so a designer can never read another house's orders, clients, measurements, patterns or conversations. Customers resolve their tenant from their own client record; admins bypass tenant scoping on purpose.

| Collection | Tenant field | Notes |
| --- | --- | --- |
| `designers` | `id` | The tenant root; invite code, verification status |
| `users` | `designerId` | Auth identity linked to atelier or client |
| `clients` | `designerId` | Client profile with embedded measurement + pattern arrays |
| `orders` | `designerId` + `customerUserId` | Embedded milestones, payments, history |
| `portfolio`, `collections` | `designerId` | Public catalogue + internal planning |
| `conversations`, `messages` | `designerId` | Thread per client; messages also carry `orderId` |
| `notifications` | `userId` (+ `designerId` meta) | Per-user inbox |

## Workflow engine

`ORDER_STAGES` defines eleven stages, each with a summary, artisan checklist, customer checklist and nominal duration. From these the platform derives:

- **Milestones** — one per stage, forecast from the start date; completed stages keep their completion timestamp.
- **Re-forecasting** — advancing a stage reschedules every remaining milestone from "now" (`rescheduleMilestones`).
- **Payment plan** — deposit / progress / balance with due dates anchored to start and delivery (`buildPayments`).
- **Health** — `on_track`, `due_soon`, `at_risk`, `closed`, computed from overdue milestones, overdue instalments and days to delivery (`decorateOrder`).
- **Guards** — `transitionCheck` enforces forward-only stages for designers, one step at a time, payment-before-delivery, and admin overrides.

## Automation (the "workflow guide")

`runAutomationCycle` is a deterministic pass over the platform, safe to run at any frequency:

| Rule | Trigger | Recipients |
| --- | --- | --- |
| `milestone_due_soon` | Active stage ≤ 3 days out | Atelier + client |
| `milestone_overdue` | Active stage past its date | Atelier + client |
| `payment_due_soon` | Instalment within 7 days | Atelier + client |
| `payment_overdue` | Instalment past due | Atelier + client |
| `delivery_countdown` | ≤ 7 days to promised date (T-7/T-3/T-1) | Atelier + client |
| `collection_deadline` | 21 / 7 / 1 days before, or overdue | Atelier + clients in that collection |
| `designer_verification` | Pending atelier > 2 days | Admins |

Every notification carries a `dedupeKey`, so repeated runs never duplicate a reminder for the same window. Each cycle is logged to `automationRuns` and surfaced in the admin console.

## Realtime

Socket.IO authenticates on handshake with the same JWT. Connections join `user:<id>`, `designer:<id>` (ateliers) or `role:admin`, and every accessible conversation room. `postMessage` (used by REST and the engine) emits `message:new`, `conversation:activity` and per-recipient `notification:new`. Typing indicators are relayed only between participants of the requested thread. Saving measurements or a pattern version publishes `client:updated` — the private client file view, including the record just written — to the atelier's `designer:<id>` room and the client's `user:<id>` room, so an open client book or client file redraws without a refresh.

## Data guarantees

Measurements are append-only (`recordedAt`, `source`, `recordedBy`) — a new set never overwrites the history. Patterns auto-increment their version per client. Orders keep an immutable `history` array; payments record method, reference and timestamp. Writes to the JSON store are debounced and persisted atomically (temp file + rename).
