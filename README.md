# JanTrack

JanTrack is a full-stack civic complaint and repair-tracking platform. Citizens report public problems with photos, location and a short description. JanTrack routes each complaint to a municipal department officer, tracks the repair through a server-enforced lifecycle, and asks the complainant to verify the repair before closure.

JanTrack is a demonstration project. It is not an official government system. Seeded records are labelled as demonstration data.

## Problem

Public infrastructure problems such as potholes, garbage, broken streetlights, water leaks and damaged public property are hard to report and hard to follow. Citizens cannot easily see who is responsible, whether a repair happened, or why a complaint was closed. JanTrack gives one workflow with clear ownership, status history, photo evidence and a citizen verification step.

## Key features

- **Public site:** landing page with live counts, project pages, public complaint explorer with masked identities, public complaint detail, registration, login with email/password or Google, and an optional demo account panel. An admin can turn the public explorer off.
- **Location, live time and date in every header:** the public website and the citizen, officer and administrator dashboards share one reusable header widget. On mobile it sits in the same header row as the logo and menu (location, live time, date, then menu) at 320–430 px widths. On desktop it keeps the full pill layout. It shows the detected area/city and state, a refresh/manual location control, a continuously updating local clock, the current date and an IST label when the browser timezone is Asia/Kolkata. The detected place is reused across pages and after login. If location permission is denied, the user can select a locality or enter an area and state manually. Manual or GPS place is display-only and never overwrites a citizen's verified locality or locality ID.
- **Accounts and roles:** citizen, officer and admin accounts with server-side role checks. Passwords use bcrypt. Sessions use an httpOnly JWT cookie. Profile edit and password change are included.
- **Google sign-in:** "Continue with Google" below the email login button, separated by an OR divider, using the official Google Identity Services button. The backend verifies every Google ID token and checks the audience against `GOOGLE_CLIENT_ID`.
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
│   ├── src/components/  UI, maps, layouts (shared LiveInfo navbar widget), complaint widgets
│   └── src/lib/         API client, auth, shared location context, types, formatting
├── server/              REST API under /api (Express + TypeScript)
│   ├── src/models/      Mongoose schemas
│   ├── src/routes/      auth, meta, ai, location, public, complaints, officer, admin, notifications
│   ├── src/services/    lifecycle, routing, AI, storage, notifications, audit, SLA job
│   └── src/tests/       API tests
├── render.yaml          Render blueprint (production: single service, demo accounts locked)
├── render-demo.yaml     Render blueprint (separate isolated demo service + demo database)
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
- For local Google sign-in, set both `GOOGLE_CLIENT_ID` and `VITE_GOOGLE_CLIENT_ID` in `server/.env` to your Google OAuth Web Client ID, then restart `npm run dev`.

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
| `DATA_GOV_IN_API_KEY` | Official data.gov.in API key for automatic India-wide LGD sub-district sync | If missing, JanTrack attempts the published CSV download; that endpoint may require a portal download challenge. Set the key in Render as a secret; never expose it in client code. |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Cloud image storage | Local disk storage in `server/uploads`. |
| `CLIENT_URL` | Frontend URL for CORS and links | `http://localhost:5173` in development; `https://jantrack-pq2k.onrender.com` in `render.yaml` |
| `PORT`, `HOST` | API bind address | `5000`, `127.0.0.1` |
| `COOKIE_SECURE` | Secure session cookie flag | `true` in production |
| `JWT_EXPIRES_IN` | Session lifetime | `7d` |
| `MAX_UPLOAD_MB`, `UPLOAD_DIR` | Upload limit and local folder | `5`, `uploads` |
| `SEED_ON_START` | Seed demo data when the database is empty | `true` in development, `false` in production. Ignored in production unless `DEMO_MODE=true`, `ALLOW_DEMO_SEED=true` and `DEMO_ISOLATED_DB=true`. |
| `DEMO_MODE` | Enables demo accounts and features. Keep `false` in production. | `false` |
| `ALLOW_DEMO_SEED` | Extra opt-in for demo seeding in production. Keep `false` in production. | `false` |
| `DEMO_ISOLATED_DB` | Legacy flag for a dedicated demo service whose own `MONGODB_URI` points directly at a demo database. Keep `false` for production data. | `false` |
| `DEMO_DATABASE_NAME` | Name of the separate isolated demo database used by the production service (must contain `demo`). In `render.yaml`: `jantrack-demo`. Default in production: `<production-db>-demo`. | Derived automatically in production |
| `DISABLE_ISOLATED_DEMO` | Set `true` to turn off the integrated isolated demo database in production. | `false` |
| `GOOGLE_CLIENT_ID` | Google OAuth Web Client ID used by the backend to verify Google ID tokens. Not a secret. | Google sign-in returns "not configured". |
| `VITE_GOOGLE_CLIENT_ID` | Same Google OAuth Web Client ID for the Vite client build. Must be set at build time. Not a secret. | Login page shows "Google sign-in is not configured." |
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

## Demo access and isolation

When demo data is configured, four main demo accounts are available. Other demo users are listed in `server/src/db/seed.ts`.

| Role | Email | Password |
| --- | --- | --- |
| Citizen | `citizen@jantrack.demo` | `Citizen@1234` |
| Officer | `roads.officer@jantrack.demo` | `Officer@1234` |
| Frontline Staff | `frontline@jantrack.demo` | `Frontline@1234` |
| Admin | `admin@jantrack.demo` | `Admin@1234` |

The normal login page has no demo cards. Judges use the **Demo for Judges** button in the public navbar or the homepage card, which open `/judge-demo`. The judge portal shows four role cards (Citizen, Officer, Frontline Staff, Admin) with descriptions and capabilities. Selecting a role shows the verified demo email and password, copy buttons and **Autofill & Continue**. That action opens `/login` with the credentials filled in through in-memory router state (never URL query parameters). Credentials are shown only when all four demo accounts authenticate in the isolated demo environment.

For a separate demo deployment, set `DEMO_APP_URL` on the main service and `VITE_JUDGE_PORTAL_URL` on the demo service. The judge portal then opens the demo login page in a new tab and transfers the credentials with `postMessage` after a ready handshake. No password is placed in the URL, and the demo login page accepts the message only from an allowed origin.

**How the isolated demo database works on production**

The production service (`render.yaml`) keeps the production database for real accounts only. It also connects to a second, separate MongoDB database on the same cluster for demo data:

- Database name: `DEMO_DATABASE_NAME`, set to `jantrack-demo` in `render.yaml` (default if unset: `<production-db>-demo`).
- The server seeds that demo database with fictional demo records only and verifies the four demo accounts before showing judge portal credentials.
- Demo logins receive a session token tagged as demo. Every request from a demo session runs in a separate database scope and reads/writes only the demo database. Real sessions and public pages use the production database as before.
- Demo sessions cannot access production records, and production users cannot use demo accounts. Production database name is checked to make sure the demo database is different and contains `demo` in its name.
- If the demo database cannot be created or verified, the server logs an error, keeps running normally, and the judge portal shows a clear unavailable message instead of credentials.
- To disable the integrated demo database, set `DISABLE_ISOLATED_DEMO=true`.
- `DEMO_MODE`, `ALLOW_DEMO_SEED` and `DEMO_ISOLATED_DB` stay `false` on the production service. They are only for the optional dedicated demo service below.

**Demo vs production data**

- Demo accounts are fictional accounts marked `isDemo: true`. Public demo records are labelled as demonstration data.
- Real citizens, officers and administrators are non-demo accounts in the production database. Demo accounts never read or change production data.
- In production, demo cards are shown only when the isolated demo database is ready and all three accounts authenticate. Otherwise the page shows "Demo currently unavailable".
- Demo passwords are public in this repository. Never keep demo accounts or demo seed data in a database with real citizen or administrative records.
- `npm run seed` clears the configured database before seeding. Never run it against production data.

**Legacy production demo security rules (dedicated demo database/service only)**

For a deployment whose own `MONGODB_URI` points directly at a demo database, demo accounts and seeding are allowed only when ALL of these are true:

1. `DEMO_MODE=true`
2. `ALLOW_DEMO_SEED=true`
3. `DEMO_ISOLATED_DB=true`
4. `MONGODB_URI` points to a separate demo database whose name contains `demo` (for example `jantrack-demo`).

The server refuses to seed or start in production demo mode against a database whose name does not contain `demo`. `DEMO_MODE` alone never exposes demo accounts. The main production blueprint (`render.yaml`) keeps these three flags `false` and uses the integrated isolated demo database instead.

**Optional separate demo deployment**

Use `render-demo.yaml` if you want a second, fully separate Render web service (`jantrack-demo`) with its own URL and MongoDB database:

1. Create a separate MongoDB Atlas database named `jantrack-demo` (or another name containing `demo`). Do not reuse the production database.
2. In Render: **New > Blueprint**, select this repository and the `render-demo.yaml` file. Alternatively, copy the settings into a second manual web service.
3. Enter the manual secrets listed in the file, especially the separate demo `MONGODB_URI`, `GOOGLE_CLIENT_ID` and `VITE_GOOGLE_CLIENT_ID`.
4. After deploy, set `CLIENT_URL` to the final demo service URL and add that URL to the Google OAuth client's authorised JavaScript origins.
5. Open the demo service login page. The three demo cards fill credentials, and Log in opens the Citizen, Officer or Admin dashboard seeded with demo-only data.

## Google sign-in (optional)

The login page shows **Continue with Google** below the email/password **Log in** button, separated by an OR divider. The button uses the official Google Identity Services button (official Google logo and text).

### Google Cloud setup

1. In Google Cloud Console, open **APIs & Services > Credentials** and create (or reuse) an **OAuth 2.0 Client ID** of type **Web application**. Do not create a client secret requirement for the browser flow; only the Client ID is used by JanTrack.
2. Under **Authorised JavaScript origins**, add:
   - `https://jantrack-pq2k.onrender.com` (production)
   - `http://localhost:5173` (local development)
   - If you use a separate demo service, add its URL too (for example `https://jantrack-demo.onrender.com`).
3. Copy the **Client ID** (it ends with `.apps.googleusercontent.com`). It is not a secret.
4. Do **not** put any Google Client Secret into frontend code, this repository or public README text. JanTrack does not use a Google Client Secret.

### Required environment variables (exact names)

| Where | Variable | Value |
| --- | --- | --- |
| Render backend service | `GOOGLE_CLIENT_ID` | Your Google OAuth Web Client ID |
| Render client build (same service env) | `VITE_GOOGLE_CLIENT_ID` | The same Google OAuth Web Client ID |
| Local `server/.env` | `GOOGLE_CLIENT_ID` | The same Google OAuth Web Client ID |
| Local `server/.env` | `VITE_GOOGLE_CLIENT_ID` | The same Google OAuth Web Client ID |

`VITE_GOOGLE_CLIENT_ID` must be present when the Vite production build runs (`npm run build --prefix client`). In `render.yaml` both are declared with `sync: false`, so Render asks you to enter them in the service Environment settings before the build.

### How verification works

- The browser gets a Google ID token from Google Identity Services after the user chooses a Google account.
- The frontend sends the ID token to `POST /api/auth/google` as `{ idToken }`.
- The backend verifies the token with Google, checks that the token audience (`aud`) equals `GOOGLE_CLIENT_ID`, and checks that the Google email is verified.
- Existing accounts are matched by email. New Google users get a citizen account (`role: citizen`, `isDemo: false`).
- If the user cancels the Google popup, nothing happens and no error is shown. Invalid tokens and misconfiguration return clear API errors.
- If `VITE_GOOGLE_CLIENT_ID` is missing at build time, the login page shows "Google sign-in is not configured." instead of the button.

## Tests

```bash
npm test          # server API tests (vitest + supertest)
npm run typecheck # server and client type checks
npm run build     # server build and client production build
```

The tests use the in-memory MongoDB fallback and no external keys, so AI tests cover the keyword fallback. Gemini, Cloudinary and live deployment paths are not covered by the automated tests. Google token verification logic is tested with a mocked Google endpoint.

## Deployment

Production URL: **https://jantrack-pq2k.onrender.com**

- `render.yaml` describes the production Render web service (API + built client). It sets `CLIENT_URL` to `https://jantrack-pq2k.onrender.com` and keeps demo mode off.
- Secret or per-environment variables marked `sync: false` must be entered manually in Render:
  - Required for all deployments: `MONGODB_URI` (production database), `BOOTSTRAP_ADMIN_EMAIL`, `BOOTSTRAP_ADMIN_PASSWORD` (first admin, password 12+ characters).
  - Required for Google sign-in: `GOOGLE_CLIENT_ID` and `VITE_GOOGLE_CLIENT_ID` (same value).
  - Optional: `GEMINI_API_KEY`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`.
  - `JWT_SECRET` is generated by Render. Keep `DEMO_MODE=false`, `ALLOW_DEMO_SEED=false`, `DEMO_ISOLATED_DB=false` on the production service.
- For hackathon demo access, the production service uses the separate `DEMO_DATABASE_NAME` database (`jantrack-demo` by default in `render.yaml`). The production database is never seeded or used for demo sessions. `render-demo.yaml` remains available for an optional fully separate demo service.
- `client/vercel.json` is a frontend template for a separate API host. Replace the `YOUR-JANTRACK-API.onrender.com` placeholder in both rewrites before use.
- Health check path: `/api/health`.

## Notes

- JanTrack is a prototype for demonstration. It is not a government system and its demo data is fictional.
- Geocoding uses the public Nominatim service and needs a network connection; when it fails the form falls back to manual address entry.
- The navbar location is display-only. Selecting or detecting a location in the navbar does not change a citizen's registered locality, locality ID or verified residence status.
- There is no email or SMS delivery; notifications appear inside the app.
