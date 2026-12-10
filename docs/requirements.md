PRD – Backend: Event Management & Registration Platform
Audience: AI coding agent. Build exactly what is specified. Where unclear, make a reasonable assumption and record it in the README under "Assumptions".

1. Goal
   Build a REST API for a multi-tenant event platform. Organizations sign up, create events, build a landing page (sections + theme), define a dynamic registration form, define free ticket categories with capacity, publish a public link, and manage participants. Public visitors register without login. Registrations are free (no payments).
   Priorities (in order): correctness of Core modules 1–9 > security/access control > performance & image optimisation > code quality > bonus (admin panel, QR ticket, charts, tests).
2. Tech Stack (fixed)
   • Node.js 20+, Express.js 4/5, JavaScript (ES2022, ES Modules) — no TypeScript; set "type": "module" in package.json, describe shapes with JSDoc, and use zod as the runtime source of truth
   • MongoDB + Mongoose (reason for README: flexible nested documents for landing page sections and dynamic form fields; no joins needed for event reads)
   • Auth: JWT in httpOnly, Secure, SameSite=Lax cookie; passwords hashed with bcrypt (cost 12)
   • Validation: zod (all request bodies, params, queries)
   • Uploads: multer (memoryStorage) → sharp → Cloudinary
   • Email: Nodemailer (Mailtrap/Gmail SMTP sandbox) with HTML template
   • Security/perf middleware: helmet, cors (allow-list), express-rate-limit, express-mongo-sanitize, compression, morgan, cookie-parser
   • Bonus libs: qrcode, pdfkit (ticket), vitest/jest + supertest
3. Project Structure
   server/
   src/
   config/ env.js (zod-validated env), db.js, cloudinary.js, mailer.js
   models/ Organization, Event, Registration, (Counter optional)
   modules/
   auth/ routes, controller, service, schema(zod)
   organizations/
   events/
   landing/
   form/
   tickets/
   publicEvents/
   registrations/
   participants/
   uploads/
   admin/ (bonus)
   middleware/ auth, requireRole, ownership, validate, upload, errorHandler, rateLimiters, notFound
   utils/ slugify, ApiError, asyncHandler, regId, csv, imagePipeline, buildFormSchema
   emails/ registrationConfirmation.js
   app.js server.js
   scripts/seed.js (creates demo org + sample event + admin)
   .env.example README.md
   Rules: thin controllers → services hold logic → models hold schema. Every file single responsibility. No business logic in routes.
4. Environment Variables (.env.example, never commit .env)
   NODE_ENV=development
   PORT=5000
   MONGO_URI=
   JWT_SECRET=
   JWT_EXPIRES_IN=7d
   CLIENT_URL=http://localhost:3000
   COOKIE_DOMAIN=
   CLOUDINARY_CLOUD_NAME=
   CLOUDINARY_API_KEY=
   CLOUDINARY_API_SECRET=
   SMTP_HOST= SMTP_PORT= SMTP_USER= SMTP_PASS= MAIL_FROM=
   ADMIN_EMAIL= ADMIN_PASSWORD= # used by seed script
   Validate env at boot with zod; crash with a clear message if missing.
5. Data Models (Mongoose)
   All schemas: timestamps: true, toJSON strips __v, passwordHash is select:false.
   5.1 Organization
   name (req, 2–100), email (req, unique, lowercase, indexed), phone (req, E.164-ish regex), passwordHash, description (≤1000), logo: ImageAsset, role: 'org' | 'admin' (default org), isActive (default true), createdAt.
   5.2 ImageAsset (embedded subdoc)
   { url, publicId, width, height, format:'webp', bytes, blurDataURL } — blurDataURL is a ~20px base64 WebP placeholder for the frontend.
   5.3 Event
   • org (ref, indexed), name, slug (unique, indexed), description, category (enum: Technology, Business, Education, Music, Sports, Arts, Health, Community, Other), date (start date), startTime, endTime ("HH:mm"), mode ('online'|'offline'|'hybrid'), venue {name,address,city,mapUrl}, onlineLink, organizer {name,email,phone}, contact {email,phone}, banner: ImageAsset, logo: ImageAsset, gallery: ImageAsset[] (bonus), videoUrl (bonus)
   • status: 'draft' | 'published' | 'unpublished' | 'cancelled' (default draft)
   • registrationsClosed (bool, manual close), registrationStart, registrationEnd, maxRegistrations (event-wide cap, nullable = unlimited), totalRegistered (denormalized counter, default 0)
   • ticketCategories[] embedded: { _id, name, description, quantity, registered (default 0), isActive }
   • formFields[] embedded: { _id, key (slug, unique within event), label, type, required, placeholder, options[] , validation {minLength,maxLength,min,max,pattern}, order, isDefault }
   ◦ type enum: text, textarea, email, phone, number, dropdown, radio, checkbox, date, file (file = bonus)
   • landingPage embedded:
   template: 'classic' | 'modern' (min 1; 2nd is bonus)
   theme: { primaryColor, backgroundColor, textColor, fontFamily (enum of 6 Google fonts), borderRadius ('none'|'md'|'xl') }
   hero: { heading, subheading, ctaLabel, bannerImage?: ImageAsset }
   highlights: string[] (≤8)
   sections: [{ id (uuid), type, enabled, order, title, content }]
   Section type enum & content shape:
   ◦ about: { text }
   ◦ schedule: { items:[{ time, title, description }] }
   ◦ speakers: { items:[{ name, role, bio, photo?: ImageAsset }] }
   ◦ sponsors: { items:[{ name, url, logo?: ImageAsset }] }
   ◦ venue: { address, mapUrl, notes }
   ◦ faqs: { items:[{ question, answer }] }
   ◦ contact: { email, phone, website } Text is plain text only (no HTML) to avoid XSS; frontend renders with line-breaks.
   • Indexes: {org:1,createdAt:-1}, {slug:1} unique, {status:1,date:1}.
   5.4 Registration
   event (ref, indexed), org (ref, indexed, denormalized for fast ownership filter), registrationId (unique, e.g. EVT-7K3Q9X2M, generated with nanoid/crypto, Crockford-base32), ticketCategoryId, ticketCategoryName (snapshot), answers (object keyed by field.key), fullName, email, phone (extracted from answers when present, for search/filter), status ('confirmed'|'cancelled'), emailSent (bool), createdAt.
   • Indexes: {event:1,createdAt:-1}, {event:1,email:1} unique (one registration per email per event — document as assumption), text/regex search on fullName/email/phone, {registrationId:1} unique.
6. Authentication & Authorization
   • POST /api/auth/register → creates org, hashes password, returns user + sets cookie. Logo optional here (multipart).
   • POST /api/auth/login, POST /api/auth/logout (clears cookie), GET /api/auth/me.
   • Rate-limit login/register (10 / 15 min / IP). Generic error message for bad credentials. Block login if isActive=false.
   • auth middleware verifies cookie JWT, loads org (id, role, isActive).
   • Ownership enforced server-side: every event/registration query includes { org: req.user.id }. Return 404 (not 403) for resources owned by others to avoid leaking existence. Create reusable loadOwnedEvent middleware used by all /events/:eventId/* routes.
   • requireRole('admin') for admin routes.
7. Image Pipeline (CRITICAL – first-class optimisation)
   All images in the system must end up as optimised WebP on Cloudinary.
   utils/imagePipeline.js exposes processAndUpload(buffer, { kind, folder }):
8. Validate: mimetype in image/jpeg, image/png, image/webp, image/gif(first frame), image/avif; verify with sharp metadata (not just header); max 5 MB per file; max 1 file per field. Reject with 415/413 and clear message.
9. Convert with sharp → WebP, strip EXIF (.rotate() first to honour orientation), quality: 80, effort: 4.
10. Resize by kind (fit:'inside', withoutEnlargement:true):
    kind
    max size
    banner / hero
    1920×1080
    eventLogo / orgLogo
    512×512
    speakerPhoto
    600×600
    sponsorLogo
    400×400
    gallery
    1600×1200
11. Generate blurDataURL: 20px-wide WebP, base64.
12. Upload to Cloudinary via upload_stream with folder: events-platform/{orgId}/{kind}, resource_type:'image', format:'webp', overwrite:false, unique_filename:true.
13. Return ImageAsset (url = secure_url, publicId, width, height, bytes, format:'webp', blurDataURL).
14. Cleanup: when an image is replaced or its parent is deleted (event delete, speaker removed, org logo replaced), call cloudinary.uploader.destroy(publicId); failures are logged, never block the request. Deleting an event deletes all its images.
15. Frontend may append Cloudinary transformations (f_auto,q_auto,w_*) — store the base URL only.
    POST /api/uploads/image (auth) — multipart file + kind → returns ImageAsset. Landing builder uploads images through this endpoint and then saves the returned asset objects inside the event payload. Orphan cleanup: nightly/optional script lists assets not referenced (document as known limitation if skipped).
16. API Specification
    Base /api. Response envelope: { success: true, data, meta? } / { success:false, error:{ code, message, details? } }. Proper status codes (201 create, 204 delete, 400 validation, 401, 404, 409 conflict, 413/415, 429).
    Auth
    Method
    Path
    Notes
    POST
    /auth/register
    multipart: name,email,phone,password,description,logo
    POST
    /auth/login

POST
/auth/logout

GET
/auth/me

PATCH
/auth/profile
update name/phone/description/logo
Dashboard
GET /dashboard → { totalEvents, activeEvents, totalRegistrations, upcomingEvents[5], pastEvents[5], recentRegistrations[10] }. Use Promise.all + aggregation; lean queries with projections.
Events (auth + ownership)
Method
Path
Notes
GET
/events
query: status, q, page, limit (default 10, max 50)
POST
/events
create (draft) — basic details; auto-generate slug; seeds default form fields (fullName, email, phone) and a default "General" ticket category
GET
/events/:eventId
full event
PATCH
/events/:eventId
basic details
DELETE
/events/:eventId
delete event + registrations + Cloudinary images
POST
/events/:eventId/banner, /logo
multipart image (uses pipeline, replaces old)
POST
/events/:eventId/status
body { action: 'publish'|'unpublish'|'cancel' }; publish validates minimum readiness (name, date, ≥1 active ticket category, form has email field, hero heading)
POST
/events/:eventId/registration/close, /registration/open
toggles registrationsClosed
PUT
/events/:eventId/landing-page
whole landing page object (validated by zod discriminated union on section type)
PATCH
/events/:eventId/landing-page/sections/reorder
body { orderedIds: string[] }
PUT
/events/:eventId/form
whole formFields[] (validate: unique keys, options required for dropdown/radio/checkbox, ≥1 email field required)
PUT
/events/:eventId/tickets
whole ticketCategories[] + maxRegistrations, registrationStart, registrationEnd; reject lowering quantity below registered
GET
/events/:eventId/stats
total, perCategory[], seatsRemaining, daily series (bonus chart)
GET
/events/:eventId/participants
query: q, ticketCategoryId, from, to, page, limit, sort
GET
/events/:eventId/participants/:id
full detail
GET
/events/:eventId/participants/export
streamed CSV (columns = fixed + every form field label); escape commas/quotes/newlines and neutralise CSV-injection (prefix ' for cells starting with = + - @)
DELETE
/events/:eventId/participants/:id
cancel/remove, decrement counters
Slug: slugify(name); on collision append -2, -3… or short random; slug is immutable after publish (or regenerate only while draft) — document the choice.
Public (no auth, rate-limited)
Method
Path
Notes
GET
/public/events/:slug
returns only published events (404 otherwise, 410 for cancelled): event basics, landingPage, formFields, ticketCategories with remaining, registrationOpen boolean + closedReason ('not_started'|'ended'|'sold_out'|'closed'). Never return org private data or registrations. Add Cache-Control: public, s-maxage=30, stale-while-revalidate=120
GET
/public/events/:slug/preview?token=
optional: owner preview of draft — OR implement preview via authenticated GET /events/:eventId (simpler; choose and document)
POST
/public/events/:slug/register
body { ticketCategoryId, answers }
GET
/public/registrations/:registrationId
confirmation page data (limited fields)
GET
/public/events (bonus)
discovery listing
Admin (bonus, requireRole('admin'))
GET /admin/stats, GET /admin/organizations, PATCH /admin/organizations/:id/active, GET /admin/events, PATCH /admin/events/:id/takedown (sets status unpublished + takedownReason), GET /admin/registrations/count. Admin login uses same /auth/login with role check; seed script creates admin. 9. Registration Logic (most sensitive code path)

1.  Load published event by slug; verify registrationOpen = status published AND not registrationsClosed AND now within [registrationStart, registrationEnd] AND event-wide cap not reached AND category active.
2.  Build a zod schema dynamically from formFields (utils/buildFormSchema): required → non-empty; email → valid email; phone → regex ^[+]?[0-9\s-]{7,15}$; number → numeric + min/max; dropdown/radio → value ∈ options; checkbox → array ⊆ options; date → valid ISO date; text/textarea → min/maxLength/pattern. Strip unknown keys. Trim and cap lengths (default 500, textarea 2000).
3.  Atomic seat reservation (no overselling) — use findOneAndUpdate on the Event with conditions:
    { _id, 'ticketCategories._id': catId,
    $expr: category.registered < category.quantity AND (maxRegistrations == null OR totalRegistered < maxRegistrations) }
    { $inc: { 'ticketCategories.$.registered': 1, totalRegistered: 1 } }
    If no document returned → 409 SOLD_OUT. Then create the Registration; if creation fails (e.g. duplicate email → 409 ALREADY_REGISTERED), roll back the $inc. (Alternative: Mongo transaction if replica set available; document the choice.)
4.  Generate unique registrationId (retry on duplicate key).
5.  Send confirmation email asynchronously (fire-and-forget with try/catch, update emailSent); registration succeeds even if mail fails. Email contains event name, date/time, venue/link, registration ID, ticket category, participant name, and a link to the confirmation page.
6.  Respond 201 { registrationId }.
7.  Bonus: GET /public/registrations/:registrationId/ticket.pdf → PDF ticket with QR code (QR encodes the confirmation URL or registrationId). Also embed the QR in the email.
8.  Security Checklist
    • helmet; CORS allow-list = CLIENT_URL with credentials:true; cookies httpOnly, secure in prod, sameSite:'lax' (use none + secure only if cross-site deploy; document).
    • Rate limits: auth 10/15min; public register 20/10min/IP; general 300/15min.
    • express-mongo-sanitize, body size limit 1mb (JSON), zod on everything, escape regex input for search (escapeRegex).
    • Never return passwordHash, JWT secret or stack traces in production.
    • Central errorHandler maps Mongoose/zod/multer/Cloudinary errors to consistent API errors.
    • Ownership filters on every query; admin routes role-gated.
    • Secrets only in .env; .gitignore covers .env, node_modules, uploads.
9.  Performance Requirements
    • Indexes listed above; .lean() and field projection on list endpoints; pagination everywhere (meta: {page,limit,total,totalPages}).
    • compression() enabled; ETag on; public event endpoint cache headers (see §8).
    • Counters are denormalized (totalRegistered, registered) — never countDocuments on hot paths.
    • Dashboard & stats use aggregation with $facet / grouped pipelines.
    • Image pipeline runs sharp with sequentialRead; limit concurrency for uploads (max 4 files per request).
    • CSV export streams with a Mongo cursor (no loading all rows in memory).
    • Target: public event GET p95 < 150 ms locally with seeded 1k registrations.
10. Seed Script & Test Data
    npm run seed creates: demo org (demo@org.com / Demo@12345), admin (admin@platform.com, from env), 1 published event with landing page (all 7 sections), form with 9 fields (all types), 3 ticket categories, 25 sample registrations.
11. Testing (bonus, but do a minimum)
    Supertest tests for: register/login, ownership (org B gets 404 on org A event), registration success, sold-out, duplicate email, closed registration, dynamic validation failure, image upload rejects non-image.
12. Git & Docs
    Conventional commits, small and frequent (feat(auth): …). Suggested order: 1 scaffold+config → 2 models → 3 auth → 4 image pipeline → 5 events CRUD → 6 landing/form/tickets → 7 public + registration → 8 participants/CSV/stats → 9 dashboard → 10 email → 11 admin/QR/tests. README must include: overview + stack reasons (why MongoDB), setup steps, .env.example, schema/ER diagram (mermaid), API list, test credentials, completed/skipped features, known issues, assumptions (e.g. one registration per email per event; slug rules; plain-text content; preview approach).
13. Definition of Done
    [ ] Every Core endpoint works with the frontend end-to-end.
    [ ] Org A cannot read/modify Org B's events, participants or uploads (tested).
    [ ] Seats never oversell under 20 concurrent requests (tested).
    [ ] All uploaded images are stored on Cloudinary as WebP, resized, with blurDataURL; old assets deleted on replace.
    [ ] Registration emails send (Mailtrap) and failures don't break registration.
    [ ] CSV opens correctly in Excel; includes dynamic columns.
    [ ] No secrets in repo; .env.example complete; seed script works on a fresh DB.
    [ ] Plain JavaScript only (no .ts files); ESLint passes with no unused vars or stray console.log; consistent error envelope.
