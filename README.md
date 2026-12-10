# EventDesk API

Modular monolith REST API for event publishing, free ticket registration and participant management. Express owns HTTP/security; each domain under `src/modules` contains its routes, with shared persistence through Mongoose models.

## Stack and setup

Node.js 20.19+, Express 4, MongoDB/Mongoose, Zod, JWT in an httpOnly cookie, bcrypt, Sharp/Cloudinary, Nodemailer. MongoDB supports nested landing page, tickets and configurable fields without joins on public reads.

1. Install Node 20.19+ and MongoDB.
2. Copy `.env.example` to `.env`; set `MONGO_URI` and a random `JWT_SECRET` of at least 32 characters for production (local development accepts 16+). Set `CLIENT_URL` to the exact browser origin. Add Cloudinary and SMTP credentials for hosted image storage and email.
3. Run `npm install`, `npm run seed`, then `npm run dev`.
4. API defaults to port 5000; health check: `GET /health`.

Seed login: `demo@org.com` / `Demo@12345`. Admin is seeded when `ADMIN_EMAIL` and `ADMIN_PASSWORD` are set.

## Data relationships

```mermaid
erDiagram
  ORGANIZATION ||--o{ EVENT : owns
  EVENT ||--o{ REGISTRATION : receives
  ORGANIZATION ||--o{ REGISTRATION : hosts
  EVENT ||--|{ TICKET_CATEGORY : embeds
  EVENT ||--|{ FORM_FIELD : embeds
  EVENT ||--o{ LANDING_SECTION : embeds
```

Ticket categories, dynamic fields, landing sections and theme data are embedded in Event. Registrations are separate for pagination, export and unique-per-event email enforcement.

## Main API

- Auth: `POST /api/auth/register`, `/login`, `/logout`; `GET /me`; `PATCH /profile`.
- Organizer: `GET /api/dashboard`; event CRUD at `/api/events`; landing/form/tickets/status/registration close-open/stats under `/api/events/:eventId`.
- Participants: `/api/events/:eventId/participants`, `/:id`, `/export`.
- Public: `GET /api/public/events/:slug`, `POST /api/public/events/:slug/register`, `GET /api/public/registrations/:registrationId`.
- Uploads: `POST /api/uploads/image` (multipart `file`, plus `kind`).
- Admin: `/api/admin/stats`, `/organizations`, `/events` (admin role required).

Responses use `{ success, data, meta? }` and `{ success:false, error:{code,message,details?} }`.

## Features and limitations

Implemented: cookie auth, organization ownership checks, event CRUD, landing/form/ticket updates, public event pages and registration with atomic Event counter update/rollback, participant filtering/detail/streamed CSV, stats/dashboard, admin API, WebP image processing and asynchronous confirmation email.

Configuration dependent: image service uses a local WebP data URL if Cloudinary credentials are missing; SMTP email is skipped until configured. Admin seed is optional and seeding refuses production. QR/PDF tickets, discovery, nightly orphan cleanup and a comprehensive persisted integration suite are not included. Run `npm test` for the backend regression suite, including loopback HTTP checks that require permission to bind an ephemeral port.

## Security integration requirements

- Unsafe API methods require `X-EventDesk-Request: 1`; browser requests must use the configured `CLIENT_URL` origin. Keep frontend/API on the same site for the existing SameSite=Lax cookies.
- New passwords require 12+ characters and at most 72 UTF-8 bytes. Login remains compatible with existing shorter passwords. Logout invalidates all organization sessions.
- Confirmation reads require a signed HttpOnly receipt cookie issued during registration (24-hour lifetime), or an authenticated owning organizer. Copied/legacy links without proof cannot reveal participant details; answers are omitted from confirmation responses.
- Strict schema validation rejects unknown or malformed fields. Image uploads permit one file up to 5 MB and a decoded 20 MP limit; actual bytes are re-encoded to WebP.
- Event reservations are atomic within the Event document, with optimistic concurrency and compensating rollback. A process crash between Event and Registration writes can still require reconciliation; real MongoDB concurrency/transaction tests remain necessary.
- See the [full security report](docs/security-audit/REPORT.html) for dependency evidence, the input/API inventory, unresolved risks and deployment checks. Per-process rate limiting needs a shared store and verified proxy settings for multi-instance deployment.

## Assumptions

- One confirmed registration per email per event, enforced with a unique index. Organizer removal frees the email and ticket count.
- Slugs are generated uniquely at draft creation; event names are locked after publish to preserve the public URL.
- User-authored landing copy is plain text; React escapes it. External venue/sponsor links should use HTTP(S).
- Draft preview is managed through the authenticated event endpoint and organizer builder; preview tokens are omitted.
- Seat reservation atomically updates the Event before Registration creation and rolls counters back on failure; MongoDB transactions/replica sets are not required.
- Email failure does not fail registration. `emailSent` updates after successful send.
- Cookie `SameSite=Lax` is for same-site deployments; cross-site deployments need HTTPS and a matching cookie/CORS policy.
- Replaced and deleted event images are cleaned up best-effort. Images removed from an individual section are not currently garbage-collected.

## Confirmation sender

Set a real `MAIL_FROM` and `MAIL_FROM_VERIFIED=true` only for a sender verified with your SMTP provider. Gmail may replace unverified aliases with the SMTP login address. Emails use the Gatherly display name; a sender address remains visible in email headers. Placeholder/unverified senders do not send, and registration remains successful without claiming email delivery. The confirmation body omits personal email addresses.

Preview/resend a confirmed registration: `node scripts/resend-confirmation.js EVT-REGISTRATION-ID --preview` / `--send`. Sending requires configured, verified SMTP and provider acceptance before updating emailSent. Phone validation uses the Indian mobile format `[6-9][0-9]{9}`.

## Vercel deployment and login readiness

Set the backend project's Root Directory to `backend` when deploying this workspace.
Configure `MONGO_URI`, `JWT_SECRET`, and `CLIENT_URL` in that Vercel project's Production
environment, then redeploy. A local `.env` file does not configure hosted functions.
Use an Atlas URI, a random JWT secret of at least 32 characters, and the frontend's exact
HTTPS origin for `CLIENT_URL`. Leave `COOKIE_DOMAIN` empty when using the frontend API
proxy; do not set it to `vercel.app` or the backend hostname.

Vercel can invoke the exported `src/app.js` without running `src/server.js`. Every API
request therefore awaits a cached database connection before its route runs. Concurrent
cold requests share the connection attempt; warm requests reuse the pool. Database
connection failures return a safe `503 DATABASE_UNAVAILABLE`, with sanitized diagnostics
in server logs. Required environment variables remain fail-fast validated at startup.

- `/health` is process liveness and does not assert database connectivity.
- `/ready` checks database readiness without returning account or database details.

The ignored `.env.vercel.production` file prepared locally contains the login-critical
production values. Copy those values into Vercel's environment settings, never into source
or chat. It does not include optional SMTP/Cloudinary configuration. A new JWT secret
invalidates previously issued sessions, so users must log in again after it is applied.
