# JanTrack

JanTrack is a full-stack civic complaint and repair-tracking platform. Citizens report public problems with photos, location and a short description. JanTrack routes each complaint to a municipal department officer, tracks the repair through a server-enforced lifecycle, and asks the complainant to verify the repair before closure.

JanTrack is a demonstration project. It is not an official government system. Seeded records are labelled as demonstration data.

## Problem

Public infrastructure problems such as potholes, garbage, broken streetlights, water leaks and damaged public property are hard to report and hard to follow. Citizens cannot easily see who is responsible, whether a repair happened, or why a complaint was closed. JanTrack gives one workflow with clear ownership, status history, photo evidence and a citizen verification step.

## Key features

- **Public site:** landing page with live counts, project pages, public complaint explorer with masked identities, public complaint detail, registration and login. An admin can turn the public explorer off.
- **Accounts and roles:** citizen, officer and admin accounts with server-side role checks. Passwords use bcrypt. Sessions use an httpOnly JWT cookie. Profile edit and password change are included.
- **Complaint intake:** title, description, category, location by browser GPS, map pin or address search, and photos up to 5 MB in JPG, PNG or WebP. Optional AI analysis uses Google Gemini when a key is set, with a clearly labelled keyword fallback when it is not.
- **Routing and SLA:** category-to-department mapping, workload-based officer assignment, and an SLA due time from priority. A background job creates SLA alerts and notifications.
- **Lifecycle:** `submitted → under_review → assigned → in_progress → marked_resolved → awaiting_verification → citizen_verified`, plus `reopened` and `escalated`. The server rejects invalid transitions with HTTP 409 and writes every change to the complaint timeline.
- **Repair verification:** the complainant (registered in the complaint's area) verifies or rejects a repair. Only the complainant can verify in the current release; an admin-configurable quorum setting defaults to 1. A rejection needs a reason, reopens the complaint and starts a new round. A duplicate vote in the same round is rejected.
- **My Area and duplicate check:** citizens can see complaints in their own area with masked identities. Submitting in an area that already has an active complaint shows a confirmation pop-up so the citizen can confirm it is a different issue.
- **Accountability review:** closures that look unusual (very fast closure, no after photo, short resolution note, repeated reopenings, repeat officer flags) create a flag for admin review. A flag is an indicator for review, not proof of misconduct.
- **Escalations:** the complainant can request escalation. An admin records a decision and the complaint is reopened for action.
- **Admin tools:** users, departments and SLA hours, categories and keywords, settings, closure flags, escalations, analytics and an audit log.
- **Other:** in-app notifications, Leaflet and OpenStreetMap views, Recharts analytics, and API tests with vitest and supertest.

## Tech stack

| Layer | Tools |
| --- | --- |
| Frontend | React 18, TypeScript, Vite, Tailwind CSS, React Router, Recharts, Leaflet and react-leaflet, Lucide icons |
| Backend | Node.js, Express, TypeScript, Zod, Mongoose, MongoDB, JWT, bcryptjs, multer, helmet, express-rate-limit |
| AI (optional) | Google Gemini with a keyword fallback |
| Storage | Cloudinary when configured, otherwise local disk (`server/uploads`) |
| Maps | OpenStreetMap tiles and Nominatim search proxy |
| Tests | vitest, supertest, mongodb-memory-server |

## Architecture

```
.
├── client/              React single-page app (Vite)
│   ├── src/pages/       public, citizen, officer and admin pages
│   ├── src/components/  UI, maps, layouts, complaint widgets
│   └── src/lib/         API client, auth, types, formatting
├── server/              REST API under /api (Express + TypeScript)
│   ├── src/models/      Mongoose schemas
│   ├── src/routes/      auth, meta, ai, location, public, complaints, officer, admin, notifications
│   ├── src/services/    lifecycle, routing, AI, storage, notifications, audit, SLA job
│   └── tests/           API tests
├── render.yaml          Render blueprint (single service: API + built client)
├── .env.example         Environment template with comments
└── package.json         Root scripts
```

- The client is a single-page app. The server exposes a JSON API under `/api`.
- Data is stored in MongoDB through Mongoose. The server reads the user on each request, so deactivated accounts lose access at once.
- External services are optional in local development: without Gemini JanTrack uses a keyword analyzer; without Cloudinary it stores images on local disk; in development without `MONGODB_URI` it starts an in-memory MongoDB whose data is lost when the server stops.
- `render.yaml` can serve the built client and the API from one service, so cookies stay first-party.

## Local installation and setup

Requirements: Node.js 20 or newer (Node 22 is used in `render.yaml`), npm, and Git Bash or any shell.

```bash
npm install                 # root tooling (concurrently)
npm run install:all         # install server and client dependencies
cp .env.example server/.env # optional: defaults work for a local demo
npm run dev                 # API on http://127.0.0.1:5000, Vite on http://localhost:5173
```

Open **http://localhost:5173**.

- Without `server/.env`, JanTrack uses an in-memory MongoDB, a development JWT secret, the keyword AI fallback and local image storage. The database is seeded automatically when empty.
- The first start of the in-memory engine downloads a MongoDB binary once. Later starts are faster.
- Vite proxies `/api` and `/uploads` to `http://127.0.0.1:5000`.

To run the two parts separately:

```bash
npm run dev:server   # API only
npm run dev:client   # Vite only
```

### Environment variables

Copy `.env.example` to `server/.env` and edit the values you need. The server also reads a root `.env` file. `server/.env.example` is a shorter template with the same keys.

| Variable | Purpose | When missing |
| --- | --- | --- |
| `MONGODB_URI` | MongoDB connection string | Development: in-memory MongoDB. Production: server refuses to start. |
| `JWT_SECRET` | Signs session tokens | Development: development secret. Production: server refuses to start. |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Gemini AI analysis | Keyword fallback analysis, labelled in the UI. |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Cloud image storage | Local disk storage in `server/uploads`. |
| `CLIENT_URL` | Frontend URL for CORS and links | `http://localhost:5173` |
| `PORT`, `HOST` | API bind address | `5000`, `127.0.0.1` |
| `COOKIE_SECURE` | Secure session cookie flag | `true` in production |
| `JWT_EXPIRES_IN` | Session lifetime | `7d` |
| `MAX_UPLOAD_MB`, `UPLOAD_DIR` | Upload limit and local folder | `5`, `uploads` |
| `SEED_ON_START` | Seed demo data when the database is empty | `true` in development, `false` in production. Ignored in production unless `DEMO_MODE=true` and `ALLOW_DEMO_SEED=true`. |
| `DEMO_MODE` | Enables demo accounts and features. Keep `false` in production. | `false` |
| `ALLOW_DEMO_SEED` | Extra opt-in for demo seeding in production. Keep `false` in production. | `false` |
| `BOOTSTRAP_ADMIN_EMAIL`, `BOOTSTRAP_ADMIN_PASSWORD` | Creates the first admin in production when no admin exists. Password must be at least 12 characters. | Production startup fails until they are set. Never log or commit them. |
| `SERVE_CLIENT` | Serve `client/dist` from the API server | `false` |
| `TRUST_PROXY` | Trusted proxy hops for rate limiting | `0` (set `1` behind Render or another proxy) |

### Root scripts

| Command | Purpose |
| --- | --- |
| `npm run install:all` | Install `server` and `client` dependencies |
| `npm run dev` | Run the API and Vite together |
| `npm run build` | Build the server and the client |
| `npm start` | Run the compiled server from `server/dist` |
| `npm run seed` | Clear and re-seed the configured database with demo data |
| `npm test` | Run the server API tests |
| `npm run typecheck` | Type-check server and client |

## Demo access

When demo data is seeded, three main accounts are available. Other demo users are listed in `server/src/db/seed.ts`.

| Role | Email | Password |
| --- | --- | --- |
| Citizen | `citizen@jantrack.demo` | `Citizen@1234` |
| Officer | `roads.officer@jantrack.demo` | `Officer@1234` |
| Admin | `admin@jantrack.demo` | `Admin@1234` |

The login page also has quick-fill buttons for these accounts.

**Demo accounts are for local demonstration only.** The passwords are public in this repository. Never keep these accounts or the demo seed in a public deployment with real data. `npm run seed` clears the database it points at.

## Google sign-in (optional)

To enable "Continue with Google" on the login page:

1. Create a Google Cloud project and an OAuth 2.0 client ID (Web application) at https://console.cloud.google.com/apis/credentials.
2. Add your site URL (e.g. ) to the authorised JavaScript origins.
3. Set  in  (or as a Render env var) to the client ID.
4. Set  in the client environment to the same client ID (for Vite builds, add it to  or as a Render build env var).
5. Restart the server. The "Continue with Google" button will appear on the login page.

If  is not set, the button is hidden and the fallback message "Google sign-in is not configured." is shown.

## Tests

```bash
npm test          # server API tests (vitest + supertest)
npm run typecheck # server and client type checks
npm run build     # server build and client production build
```

The tests use the in-memory MongoDB fallback and no external keys, so AI tests cover the keyword fallback. Gemini, Cloudinary and live deployment paths are not covered by the automated tests.

## Deployment

Deployment configuration is included, but no hosted deployment is verified from this repository.

- `render.yaml` describes a single Render web service that builds the client and server and serves both. Set the secret variables in Render (`MONGODB_URI`, `JWT_SECRET`, optional Gemini and Cloudinary keys) and set `CLIENT_URL` to the final service URL.
- `client/vercel.json` is a frontend template for a separate API host. Replace the `YOUR-JANTRACK-API.onrender.com` placeholder in both rewrites before use.
- Demo seeding is disabled in production by default in the blueprint. Set `BOOTSTRAP_ADMIN_EMAIL` and `BOOTSTRAP_ADMIN_PASSWORD` to create the first admin securely. Keep `DEMO_MODE` and `ALLOW_DEMO_SEED` as `false`.
- Health check path: `/api/health`.

## Notes

- JanTrack is a prototype for demonstration. It is not a government system and its demo data is fictional.
- Geocoding uses the public Nominatim service and needs a network connection; when it fails the form falls back to manual address entry.
- There is no email or SMS delivery; notifications appear inside the app.
