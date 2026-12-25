# JanTrack — Civic Complaint & Public Accountability Platform

JanTrack is a full-stack application for reporting public problems (potholes, garbage, broken streetlights, water leaks, blocked drains, damaged public property), routing them to the right municipal department, tracking repairs through a strict lifecycle, and letting **citizens verify repairs themselves** before a complaint is closed.

It also adds a transparent accountability layer: repairs that look unusual (very fast closure, missing after photo, missing/short note, repeated reopening, repeat flags for the same officer) are flagged for **human review by an administrator**. A flag is an indicator for review — never proof of misconduct, and the UI says so.

> Demonstration project. All seeded records are labelled as demonstration data. JanTrack is not an official government system.

---

## 1. What is implemented

| Area | What works |
| --- | --- |
| Public website | Landing page with live stats, About, How It Works, public complaint explorer, public complaint detail, Login, Register |
| Authentication | Email + password, bcrypt hashing, JWT in an httpOnly cookie (optional Bearer token), reload user from DB on every request, logout, change password, edit profile |
| Roles | `citizen`, `officer`, `admin` — enforced on the server for every route |
| Citizen dashboard | Overview stats, my complaints, submit complaint, verification queue, nearby map, notifications, settings |
| Complaint submission | AI analysis (Gemini multimodal, or keyword fallback), photo upload, GPS / address search / map pin picker, review and submit |
| Auto-routing | Category → department, workload-based officer selection, SLA deadline from priority (with category override), automatic `Submitted → Under Review` transition |
| Lifecycle | `submitted → under_review → assigned → in_progress → marked_resolved → awaiting_verification → citizen_verified`, plus `reopened` and `escalated`. Invalid transitions are rejected with HTTP 409. Officers and admins cannot set `citizen_verified`. |
| Citizen verification | Only the citizen who filed the complaint, registered in the same area, can verify the repair (quorum defaults to 1 and is editable by admin, 1-10). One vote per citizen per round. A rejection reopens the complaint and starts a new round; the rejecter can vote again in the new round. Before a new complaint is registered in an area that already has an active complaint, the citizen is asked to confirm it is a different issue. Citizens can open **My Area** to see every complaint in their area with its full trace. |
| Suspicious closure review | Fast closure, missing after photo, missing/short note, repeated reopenings and repeat officer flags create a review flag (one per complaint per round). Admin records `under_review`, `dismissed` or `confirmed` with a note. |
| Escalations | The complainant can request escalation; admin accepts (→ `reopened`) or rejects (→ previous status). |
| Notifications | In-app notifications for status changes, verification requests, rejections, escalation updates, review flags, SLA alerts; unread count polling in the header |
| Analytics | Admin analytics (status, priority, category, department, officer performance, monthly trend, verification votes) and officer department performance, built with Recharts |
| Admin management | Users (create, edit, role/department, activate/deactivate, reset password), departments, categories and keywords, SLA hours, suspicious flags, escalations, platform settings, audit log |
| Location | Leaflet + OpenStreetMap map, browser GPS, Nominatim address search proxy (throttled, cached, graceful failure), manual address entry fallback |
| Uploads | Multer memory upload, 5 MB limit, JPG/PNG/WebP magic-byte checks, Cloudinary when configured, otherwise local `server/uploads` |
| Security | Helmet, CORS allow-list, rate limits, Zod validation, httpOnly cookies, server-side authorization, audit log |
| Demo data | 15 accounts, 6 departments, 7 categories, 22 complaints (14 Bengaluru + 8 Lucknow, including the main demo complaint with before and after photos), review flags, escalation, notifications |
| Tests | 43 API tests (vitest + supertest) covering auth, authorization, lifecycle, verification, area views and duplicate-area checks, escalation, AI fallback, suspicious flags, admin CRUD |

---

## 2. Tech stack

- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS, React Router, Lucide icons, Recharts, Leaflet / react-leaflet + OpenStreetMap
- **Backend:** Node.js, Express, TypeScript, Zod, Mongoose, JWT (`jsonwebtoken`), bcryptjs, multer, express-rate-limit, helmet
- **Database:** MongoDB (Atlas or local). Without `MONGODB_URI` in development/test, an in-memory MongoDB engine is started as a clearly labelled fallback (data is lost when the server stops).
- **AI:** Google Gemini (`generateContent`, JSON response mode, multimodal image input). Any failure or missing key falls back to a keyword analyzer that states it is a fallback.
- **Storage:** Cloudinary (when all three keys are set) or local disk (`server/uploads`, served at `/uploads`).
- **Maps:** Leaflet, OpenStreetMap tiles, Nominatim search proxy.

## 3. Project structure

```
.
├── client/                 React frontend
│   ├── src/
│   │   ├── components/     UI, map, layouts, complaint widgets
│   │   ├── lib/            api, auth, types, format, toast
│   │   └── pages/          public, citizen, officer, admin, shared
│   ├── vercel.json         Vercel rewrites (API proxy + SPA)
│   └── vite.config.ts
├── server/                 Express API
│   ├── src/
│   │   ├── config/         env
│   │   ├── db/             connect (MongoDB / in-memory fallback), seed
│   │   ├── middleware/     auth, upload, error
│   │   ├── models/         Mongoose schemas
│   │   ├── routes/         auth, meta, ai, location, public, complaints, officer, admin, notifications
│   │   ├── services/       complaints (lifecycle), ai, routing, storage, settings, notifications, audit, slaJob, loader
│   │   └── utils/          constants (state machine, statuses), errors, validation
│   ├── tests/              vitest + supertest API tests
│   └── uploads/demo/       demo before / after photos
├── render.yaml             Render blueprint (single service: API + built client)
├── .env.example            Environment template with explanations
└── package.json            Root scripts
```

## 4. Quick start (local)

Requirements: Node.js 20+ (tested on Node 26), npm, Git Bash / any shell.

```bash
npm install                    # root tooling (concurrently)
npm run install:all            # install server and client dependencies
cp .env.example server/.env    # optional: works with defaults for local demo
npm run dev                    # API on http://127.0.0.1:5000, Vite on http://localhost:5173
```

Open **http://localhost:5173**.

- Without `server/.env`, the server uses an **in-memory MongoDB** (labelled demo fallback), a development JWT secret, the keyword AI fallback and local image storage. The database is seeded automatically when empty.
- First run of the in-memory engine downloads a MongoDB binary once (about 600 MB); later starts are fast.
- The Vite dev server proxies `/api` and `/uploads` to `http://127.0.0.1:5000`.

### Root scripts

| Command | Purpose |
| --- | --- |
| `npm run install:all` | Install `server` and `client` dependencies |
| `npm run dev` | Run API (watch) and Vite dev server together |
| `npm run build` | Type-check/build server and build client |
| `npm start` | Run the compiled server (`server/dist`) |
| `npm run seed` | Seed demo data (clears and re-seeds the configured database) |
| `npm test` | Run the server API tests |
| `npm run typecheck` | Type-check server and client |

## 5. Demo accounts

All seeded accounts are demonstration records. Passwords meet the validation rules and are for the demo only.

| Role | Name | Email | Password |
| --- | --- | --- | --- |
| Administrator | Maya Rao | `admin@jantrack.demo` | `Admin@1234` |
| Citizen (main demo) | Ravi Kumar | `citizen@jantrack.demo` | `Citizen@1234` |
| Citizen | Aisha Khan | `aisha@jantrack.demo` | `Citizen@1234` |
| Citizen | Mohit Sharma | `mohit@jantrack.demo` | `Citizen@1234` |
| Citizen | Sneha Patil | `sneha@jantrack.demo` | `Citizen@1234` |
| Citizen | Vikram Singh | `vikram@jantrack.demo` | `Citizen@1234` |
| Citizen | Neha Gupta | `neha@jantrack.demo` | `Citizen@1234` |
| Citizen (Lucknow demo) | Ananya Verma | `lucknow@jantrack.demo` | `Citizen@1234` |
| Citizen (Lucknow demo) | Imran Ali | `lucknow2@jantrack.demo` | `Citizen@1234` |
| Officer — Road Maintenance | Arjun Mehta | `roads.officer@jantrack.demo` | `Officer@1234` |
| Officer — Sanitation | Priya Nair | `sanitation.officer@jantrack.demo` | `Officer@1234` |
| Officer — Electrical | Imran Shaikh | `electrical.officer@jantrack.demo` | `Officer@1234` |
| Officer — Water Supply | Deepa Joshi | `water.officer@jantrack.demo` | `Officer@1234` |
| Officer — Sewerage | Rahul Verma | `sewerage.officer@jantrack.demo` | `Officer@1234` |
| Officer — Municipal Engineering | Kavita Desai | `engineering.officer@jantrack.demo` | `Officer@1234` |

The Login page has quick-fill buttons for the main demo citizen, officer and administrator.

## 6. Hackathon demo scenario (about 6 minutes)

The seed data tells one connected story. Locations are real Bengaluru neighbourhood coordinates and are prefixed "(demonstration record)".

1. **Landing page** — live stats from the database: 22 complaints (all labelled demo), status distribution, departments, recent public complaints.
2. **Citizen submits a complaint** — log in as `citizen@jantrack.demo`. Go to **Submit complaint**, type a title and description (for example "Open manhole near the school gate"), upload a photo if you like, click **Analyze with AI**. Without a Gemini key the result is labelled as keyword fallback: category *Drainage & Sewage*, priority *high*, with reasoning. Pick the location with GPS, search or the map. Submit. The complaint is auto-routed to the right department and appears as **Under Review**.
3. **Officer works the complaint** — log in as the matching officer (for the new complaint in step 2: `sewerage.officer@jantrack.demo`; for road complaints: `roads.officer@jantrack.demo`). Accept → Assigned, post a progress update → In Progress, mark work complete with a note and an after photo → Marked Resolved, then submit for citizen verification → Awaiting Citizen Verification.
4. **Citizens verify** — log in as `citizen@jantrack.demo` and open **Verification** in the sidebar. The main demo complaint *"Large pothole on 100 Feet Road near school gate"* is waiting for the complainant's verification. Vote **Verify** and it becomes **Citizen Verified** (one verification is enough). Try voting twice as the same citizen: the second vote is rejected ("already given your verification"). Try **Reject** with a reason: the complaint reopens and starts round 2. Then log in as `lucknow@jantrack.demo` (area Gomti Nagar (demo)): **My Area** lists all complaints in that area with their trace, and submitting a new complaint there while an active one exists shows a pop-up asking whether it is the same issue.
5. **Accountability review** — log in as `admin@jantrack.demo`. The dashboard shows pending review flags. Open **Suspicious closures**: two seeded closures are waiting (one high risk, one medium risk). Open a flag, read the indicators (for example "Closed unusually quickly", "No after-repair photograph"), choose a decision and write a note. The page repeats that flags are indicators, not proof of misconduct.
6. **Escalation** — the admin **Escalations** page has one pending citizen escalation. Accept it to reopen the complaint for the department (or reject it to return to the previous status).
7. **Analytics and audit** — open **Analytics** for status, priority, category, department and officer performance charts; **Settings** shows whether Gemini/Cloudinary are configured and the audit log of admin actions.
8. **Public transparency** — sign out and open **Explore** (`/explore`). Complaints are visible with masked officer names and masked verifier names; complainant identity is never shown. Demo records carry a "Demo" badge.

A quick way to see the suspicious-closure check in action: as an officer, accept a fresh complaint, post progress, mark it complete with a very short note and no photo, then submit for verification. JanTrack flags the closure for admin review and says so in the confirmation message.

## 7. Lifecycle rules (enforced on the server)

```
submitted → under_review → assigned → in_progress → marked_resolved → awaiting_verification → citizen_verified
                 │              │            │               │                    │
                 └──────────────┴────────────┴───────────────┴────────────────────┤
                                    (any active status) can be escalated → escalated
escalated → reopened (admin accepts)  |  escalated → previous status (admin rejects)
awaiting_verification → reopened (citizen rejects the repair)
marked_resolved → in_progress (officer resumes)     reopened → in_progress (officer resumes)
citizen_verified → (final; no transitions)
```

- New complaints are saved as `submitted`, then automatically moved to `under_review` with a system history entry and routed to a department officer.
- `applyTransition` checks the transition table; a blocked transition returns HTTP 409 with a clear message.
- `citizen_verified` can only be reached by the verification endpoint when the quorum is met. Admin/officer routes reject it.
- Every transition writes a `ComplaintHistory` entry (from, to, action, actor, note, time) shown as the timeline.

### Verification and rejection

- Endpoint: `POST /api/complaints/:id/verify` with `{ decision: 'verified' | 'rejected', comment? }` (citizens only).
- Only complaints in `awaiting_verification` accept votes.
- The unique index `{complaint, citizen, round}` guarantees one vote per citizen per round; a duplicate returns 409 `ALREADY_VERIFIED`.
- Quorum (default 1, configurable 1–10 by the admin) is counted atomically. Only the complainant, registered in the same area, can verify. When reached, the complaint becomes `citizen_verified`.
- A rejection (reason required, at least 5 characters) moves the complaint to `reopened`, increments `rejectionCount` and `reopenCount`, and starts the next verification round. The rejecter can vote again in the new round.

### Suspicious closure flags

When an officer submits a resolved complaint for verification, JanTrack checks for:

1. Closure faster than the threshold (default 6 hours from creation).
2. No after-repair photograph.
3. Resolution note missing or under 10 characters.
4. Complaint reopened at or above the threshold (default 2 times).
5. The assigned officer already has at least 3 flags in the last 30 days.

Reasons are recorded verbatim on the flag; score ≥ 5 is high risk, ≥ 3 medium, otherwise low. One flag per complaint per verification round. Administrators review each flag (`under_review` / `dismissed` / `confirmed`) with a mandatory note. The audit log records the decision. **Flags are never public accusations and the UI states this.**

## 8. API summary

Base URL: `/api`. Authentication: httpOnly cookie `jt_token` (or `Authorization: Bearer <token>`).

| Method & path | Access | Purpose |
| --- | --- | --- |
| `GET /health` | public | Service, DB, storage and AI mode |
| `POST /auth/register` | public | Register a citizen account |
| `POST /auth/login`, `POST /auth/logout`, `GET /auth/me` | mixed | Session management |
| `PATCH /auth/profile`, `POST /auth/change-password` | authenticated | Profile and password |
| `GET /meta/categories`, `/meta/departments`, `/meta/status-options` | public | Active categories, departments, quorum/explorer flags |
| `POST /ai/analyze` | authenticated | Gemini multimodal analysis with keyword fallback |
| `GET /location/search?q=`, `GET /location/reverse?lat=&lng=` | authenticated | Nominatim proxy |
| `GET /public/stats`, `/public/complaints`, `/public/complaints/:id` | public | Landing stats and public explorer (masked identities) |
| `POST /complaints` | citizen | Submit complaint (multipart: images + fields) |
| `GET /complaints/mine`, `/complaints/area`, `/complaints/verification-queue`, `/complaints/:id` | citizen / viewer | Lists and detail (own, all complaints in the citizen's area, officer's department, admin, or open for verification) |
| `POST /complaints/:id/verify`, `POST /complaints/:id/escalate` | citizen | Verify/reject a repair; request escalation |
| `GET /notifications`, `POST /notifications/:id/read`, `POST /notifications/read-all` | authenticated | Notifications |
| `GET /officer/dashboard`, `/officer/complaints`, `/officer/performance` | officer | Department dashboard, queue, performance |
| `POST /officer/complaints/:id/accept\|progress\|resolve\|evidence\|submit-verification\|resume` | officer (own department) | Officer workflow |
| `GET /admin/dashboard`, `/admin/complaints`, `/admin/analytics`, `/admin/audit` | admin | Monitoring |
| `PATCH /admin/complaints/:id` | admin | Reassign, change priority, or manual status change (not `citizen_verified`) |
| `GET/POST /admin/users`, `PATCH /admin/users/:id`, `POST /admin/users/:id/reset-password` | admin | User management |
| `GET/POST /admin/departments`, `PATCH/DELETE /admin/departments/:id` | admin | Departments and SLA hours |
| `GET/POST /admin/categories`, `PATCH/DELETE /admin/categories/:id` | admin | Categories and fallback keywords (DELETE = deactivate) |
| `GET /admin/suspicious`, `PATCH /admin/suspicious/:id` | admin | Review closure flags |
| `GET /admin/escalations`, `PATCH /admin/escalations/:id` | admin | Decide escalations |
| `GET/PATCH /admin/settings` | admin | Quorum, suspicious thresholds, explorer switch |

Standard error body: `{ "error": { "message": "...", "code": "...", "fields"?: { ... } } }`.

## 9. Configuration and graceful fallbacks

Copy `.env.example` to `server/.env` (the server also reads a root `.env`).

| Variable | Required for | If missing |
| --- | --- | --- |
| `MONGODB_URI` | MongoDB Atlas / production | Dev/test: labelled in-memory MongoDB (data lost on restart). Production: server refuses to start. |
| `JWT_SECRET` | Production auth | Dev/test: documented insecure development secret. Production: server refuses to start. |
| `GEMINI_API_KEY` (+ `GEMINI_MODEL`, default `gemini-2.0-flash`) | Google Gemini multimodal analysis | Keyword fallback analyzer, labelled "Fallback" with explicit reasoning text |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Cloudinary image storage | Local disk storage in `server/uploads`, labelled demo storage |
| `CLIENT_URL` | CORS allow-list | Defaults to `http://localhost:5173`; dev also allows localhost/127.0.0.1:5173 and :4173 |
| `PORT`, `HOST` | Server binding | `5000`, `127.0.0.1` (set `HOST=0.0.0.0` on Render) |
| `COOKIE_SECURE` | HTTPS cookies | Defaults to `true` when `NODE_ENV=production` |
| `MAX_UPLOAD_MB`, `UPLOAD_DIR` | Upload limits and path | 5 MB, `uploads` |
| `SEED_ON_START` | Seed when DB is empty | `true` in dev/test, `false` in production |
| `SERVE_CLIENT` | Serve `client/dist` from the API (single service) | `false` |
| `TRUST_PROXY` | Rate limiting behind a proxy | `0` (set `1` on Render) |
| `JWT_EXPIRES_IN` | Token lifetime | `7d` |

### Features that need external credentials

| Feature | Credential(s) | Without it |
| --- | --- | --- |
| Persistent cloud database | `MONGODB_URI` (MongoDB Atlas) | In-memory demo DB (dev only); production will not start |
| Real AI image + text understanding | `GEMINI_API_KEY` | Keyword fallback analysis, clearly labelled |
| Cloud image hosting / CDN | `CLOUDINARY_*` | Local disk uploads (`server/uploads`) |
| Production-grade sessions | `JWT_SECRET` | Insecure dev secret (development only) |

External services that need no key: OpenStreetMap tiles and Nominatim search (fair-use throttling applied).

## 10. Security notes

- Passwords hashed with bcrypt (cost 10); password hashes are never serialized.
- JWT in an httpOnly, sameSite=lax cookie; `secure` in production. `requireAuth` reloads the user on each request so deactivated accounts lose access immediately.
- Role checks (`requireRole`) plus ownership/department checks in complaint, officer and admin routes.
- Self-registration always creates a citizen. Only admins can create officer/admin accounts.
- Uploads: 5 MB limit, allowed MIME/extensions, magic-byte signature validation, stored with generated names, served with `X-Content-Type-Options: nosniff`.
- Zod validation on all inputs; regex-escaped search; Mongoose query casting; ObjectId checks.
- Passwords, emails and complainant identities are never included in public payloads; officer and citizen names are masked on public pages.
- Rate limits: global 1200 requests / 15 min per IP; login/register 40 / 15 min; AI 25 / 10 min; location 150 / 15 min (disabled when `NODE_ENV=test`).
- Audit log for authentication, complaint actions, admin changes, review decisions and settings.
- Before a real deployment: set strong `JWT_SECRET`, `MONGODB_URI`, `COOKIE_SECURE=true`, `TRUST_PROXY=1`, restrict `CLIENT_URL`, and consider content moderation and data-protection review for real citizen data.

## 11. Tests and checks

Run from the repository root:

```bash
npm run typecheck          # server tsc + client tsc
npm test                   # vitest run in server/
npm run build              # server tsc build + client vite build
```

Current status (verified during the build):

- Server `tsc --noEmit`: passes
- Client `tsc -p tsconfig.json --noEmit`: passes
- Client production build (`vite build`): passes (large single JS chunk warning only)
- Server build (`tsc`): passes
- API tests: **8 files, 43 tests passed** (`server/tests/`):

| File | Coverage |
| --- | --- |
| `auth.test.ts` | Register, duplicate email, short password, login success/failure, session cookie, logout, password change |
| `authorization.test.ts` | Citizen/officer/admin route separation, officer department isolation, citizen cannot verify, officer/admin cannot set `citizen_verified`, private complaint access, public payload masking |
| `lifecycle.test.ts` | Full path through all states with the complainant verifying, invalid transitions blocked, duplicate vote blocked, quorum counted once, verification queue behaviour |
| `verification.test.ts` | Rejection requires reason, rejection reopens and bumps round, re-verification in new round, duplicate vote 409, quorum completion, history/round preservation |
| `area.test.ts` | Area normalisation and same-area checks, area view lists only same-area complaints with masked identities, duplicate-area 409 unless acknowledged, complainant-only verification, non-owner and out-of-area 403 |
| `escalation.test.ts` | Owner-only escalation, validation, pending conflict, admin accept → `reopened`, reject → previous status, double decision blocked |
| `ai.test.ts` | Keyword fallback classification (pothole, open manhole → high, garbage, streetlight), honest `source: 'fallback'`, validation and auth |
| `admin.test.ts` | Suspicious closure flag creation and review, settings validation, category create/duplicate/deactivate, department SLA update, officer creation/deactivation, analytics/audit/public stats, notifications |

Tests use vitest + supertest with the in-memory MongoDB fallback and no external keys, so the AI tests verify the fallback path. Gemini and Cloudinary paths require real credentials and were **not** exercised.

## 12. Deployment

### Option A — Render single service (recommended)

`render.yaml` builds the client and server and serves both from one web service (`SERVE_CLIENT=true`), so cookies are first-party and no CORS setup is needed.

1. Push the project to GitHub.
2. In Render choose **New → Blueprint** and select the repository.
3. Fill the secret variables: `MONGODB_URI` (required in production), and optionally `GEMINI_API_KEY`, `CLOUDINARY_*`.
4. Deploy, then set `CLIENT_URL` to the final `https://<service>.onrender.com` URL.
5. Health check: `/api/health`. First deploy with an empty database seeds demo data (`SEED_ON_START=true`).

### Option B — Vercel (frontend) + Render (API)

1. Deploy `server/` to Render as a web service: build `npm install && npm run build`, start `npm start`, health check `/api/health`, `HOST=0.0.0.0`, `TRUST_PROXY=1`, `SERVE_CLIENT=false`, `CLIENT_URL=https://<your-app>.vercel.app`, plus `MONGODB_URI`, `JWT_SECRET`, `COOKIE_SECURE=true`.
2. Edit `client/vercel.json` and replace `YOUR-JANTRACK-API.onrender.com` with your Render service host in both rewrites. Vercel rewrites `/api/*` and `/uploads/*` to the API, which keeps cookies first-party (a direct cross-site API call would not send sameSite=lax cookies).
3. Import the repository in Vercel, set **Root Directory** to `client`, build command `npm run build`, output `dist`.
4. Add `https://<medium>.vercel.app` to the Vite dev proxy only if needed locally; production uses the rewrites.

### Option C — Any Node host

```bash
npm run install:all
npm run build
NODE_ENV=production HOST=0.0.0.0 SERVE_CLIENT=true MONGODB_URI="..." JWT_SECRET="..." npm start
```

### Local development note

The API binds to `127.0.0.1:5000` by default and Vite serves `http://localhost:5173` with `/api` and `/uploads` proxied. Use `npm run dev` from the root.

## 13. Data model (overview)

`User`, `Department`, `Category`, `Complaint`, `ComplaintHistory`, `Verification` (unique `complaint + citizen + round`), `Notification`, `SuspiciousClosure` (unique `complaint + round`), `Escalation`, `AuditLog`, `Setting`, `Counter`.

Key complaint fields: `complaintId` (`JT-YYYY-NNNNNN`), category, department, `assignedOfficer`, priority, severity, status, SLA (`slaHours`, `slaDueAt`), location with GeoJSON point (2dsphere index), images (kind `before`/`progress`/`after`), AI metadata (`source`, `categoryName`, `suggestedPriority`, `summary`, `reasoning`, ...), verification counters (`verifiedCount`, `rejectedCount`, `verificationRound`, `reopenCount`, `rejectionCount`), timestamps and `isDemo`.

## 14. Honest limitations

- Demo records model a fictional Bengaluru scenario; department names, SLA hours and officer names are illustrative.
- The keyword fallback is rule-based and does not understand images; the UI and API label it as fallback.
- The in-memory database is a development/demo convenience only.
- Geocoding depends on the public Nominatim service; on failure the UI asks for a manual address.
- The single JS bundle is about 1 MB minified (288 KB gzip); code-splitting was not added.
- Automated checks cover the API with supertest. The frontend was type-checked and built, and its pages were not exercised with browser automation.
