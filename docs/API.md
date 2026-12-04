# API reference

All endpoints are JSON under `/api`. Authenticated routes require `Authorization: Bearer <jwt>`. Errors use `{ "error": { "message", "details?" } }` with 400/401/403/404/409/422/429 status codes.

## Auth

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| POST | `/auth/register` | public | `role: designer` (creates pending atelier + invite code) or `role: customer` (requires `inviteCode`) |
| POST | `/auth/login` | public | Returns `{ token, user, designer, client }` |
| GET | `/auth/me` | any | Session payload + unread notification count |
| PATCH | `/auth/profile` | any | Name/phone/title or password change (`currentPassword`, `newPassword`). A password change bumps the token version, revokes every existing session and returns a replacement `token` |
| POST | `/auth/forgot-password` | public | `{ email }` → `202` with the same body whether or not the account exists. Issues a single-use 30-minute link and emails it through Resend when `RESEND_API_KEY` + `MAIL_FROM` are set; otherwise non-production returns `resetToken`/`resetPath` for the on-screen demo link, and production answers `503` (a provider rejection is `502`) |
| POST | `/auth/reset-password` | public | `{ token, password }` → rotates the password, consumes the link, revokes every existing session and returns a session payload (`token`, `user`, `designer`, `client`) |

## Dashboard

| GET | `/dashboard` | any | Role-specific aggregate (designer KPIs/pipeline/watchlists, customer orders/milestones, admin platform metrics) |

## Designers

| Method | Path | Access |
| --- | --- | --- |
| GET | `/designers` | any (admins see all statuses + `?status=`) |
| GET | `/designers/me` · PATCH `/designers/me` | designer |
| POST | `/designers/me/rotate-invite` | designer |
| GET | `/designers/:id` | any (published ateliers) |
| POST | `/designers/:id/status` | admin — `{ status: active\|pending\|suspended, reason }` |

## Portfolio

| Method | Path | Access |
| --- | --- | --- |
| GET | `/portfolio?designerId=&status=&category=&q=` | any (published only for customers) |
| POST / PATCH / DELETE | `/portfolio[/:id]` | designer (own pieces only) |

## Clients, measurements, patterns

| Method | Path | Access |
| --- | --- | --- |
| GET | `/clients` | scoped list |
| POST | `/clients/invite` | designer — creates client account + conversation, returns temporary password |
| GET | `/clients/:id` | atelier, the client, admin — profile, orders, fabric logs |
| POST | `/clients/:id/measurements` | atelier or the client — append a measurement set |
| POST | `/clients/:id/patterns` | designer — archive a pattern version |
| PATCH | `/clients/:id/patterns/:patternId` | designer |
| GET | `/clients/:id/conversation` | atelier, client, admin |

## Orders

| Method | Path | Access |
| --- | --- | --- |
| GET | `/orders?status=&health=&designerId=&q=` | scoped list |
| POST | `/orders` | designer (`clientId`, `amountCents`) or customer (`budgetCents`) |
| GET | `/orders/:id` | participants + admin (includes client profile and permissions) |
| PATCH | `/orders/:id` | atelier/admin (dates, priority, notes, collection); customer (delivery address only) |
| POST | `/orders/:id/advance` | atelier (next stage) / admin (any forward stage) |
| POST | `/orders/:id/payments/:paymentId/pay` | participants — records settlement |
| POST | `/orders/:id/cancel` | atelier / admin |

## Messaging

| Method | Path | Access |
| --- | --- | --- |
| GET | `/conversations` | scoped list with unread counts |
| POST | `/conversations` | designer (`clientId`) or customer |
| GET | `/conversations/:id` | participants — thread with messages and linked orders |
| POST | `/conversations/:id/messages` | atelier/client — `type: text\|image\|fabric_spec` |
| POST | `/conversations/:id/read` | participants |

```jsonc
// image message
{ "type": "image", "body": "Toile v2", "attachments": [{ "name": "ref.png", "url": "/uploads/…", "type": "image/png", "size": 24810 }] }

// fabric specification
{ "type": "fabric_spec", "fabricSpec": {
    "fabricName": "Silk duchesse satin", "composition": "100% silk, 22 momme",
    "weightGsm": 165, "colorway": "Ivory 03", "supplier": "Maison Bucol",
    "quantityMeters": 7.5, "unit": "meters", "notes": "Press on reverse" } }
```

## Collections, notifications, uploads

| Method | Path | Access |
| --- | --- | --- |
| GET | `/collections` | scoped |
| POST / PATCH / DELETE | `/collections[/:id]` | designer (launch ≥ deadline; linked orders block deletion) |
| GET | `/notifications?unread=1&limit=` | self |
| POST | `/notifications/:id/read` · `/notifications/read-all` | self |
| POST | `/uploads` | any — `{ dataUrl, name }`, images ≤ 4 MB |

## Admin

| Method | Path | Description |
| --- | --- | --- |
| GET | `/admin/analytics?weeks=` | Metrics, pipeline, weekly volume, leaderboard, bottlenecks, risk, collections |
| GET | `/admin/automation` | Rules, interval, recent runs |
| POST | `/admin/engine/run` | Force an automation cycle |
| GET | `/admin/activity?limit=` | Cross-platform activity feed |

## Socket.IO events

Client → server: `conversation:subscribe`, `typing { conversationId, typing }`.
Server → client: `realtime:ready`, `message:new`, `conversation:activity`, `conversation:read`, `notification:new`, `notifications:read`, `order:created`, `order:updated`, `client:new`, `client:updated`, `typing`. `client:updated` carries the full private client view (the record just saved included) and goes to the atelier's `designer:<id>` room and the client's `user:<id>` room.
