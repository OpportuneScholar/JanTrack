# JanTrack

JanTrack helps people report local civic problems and follow them until the work is checked. A citizen can submit an issue with its location and photos, the relevant department can take it up, and the citizen can confirm whether the repair was actually done.

This is a working prototype built for demonstration. It is not an official government service, and the sample accounts and records are fictional.

## What it includes

- Public pages and a complaint explorer.
- Citizen, officer, frontline staff and administrator roles.
- Complaint submission with photos, map location or a manually entered address.
- Department assignment, complaint status history and service deadlines.
- Citizen feedback when a repair is marked complete, including the option to report an incomplete repair.
- Locality-based complaint views and duplicate-issue checks.
- Escalations, notifications and an administrator audit log.
- Review flags for closures that may need a closer look.
- Optional Google sign-in and Gemini-assisted complaint analysis.
- A judge demo area with separate sample accounts and data.

## Built with

| Part | Main technologies |
| --- | --- |
| Frontend | React, TypeScript, Vite, Tailwind CSS |
| Backend | Node.js, Express, TypeScript |
| Database | MongoDB and Mongoose |
| Authentication | JWT cookies, bcrypt and optional Google Identity Services |
| Maps | Leaflet, OpenStreetMap and Nominatim |
| Other | Zod, Cloudinary, Recharts, Vitest and Supertest |

## Project structure

```text
client/       React application
server/       Express API, database models and services
render.yaml   Main Render deployment
render-demo.yaml
              Optional separate demo deployment
```

The API is served under `/api`. In the main Render deployment, the server can also serve the built frontend, keeping the application on one origin.

## Run locally

You need Node.js 22 or newer and npm.

```bash
npm run install:all
npm run dev
```

Open http://localhost:5173.

For a local demo, the server can use its in-memory MongoDB setup when `MONGODB_URI` is not provided. Data in that database is temporary and is lost when the server stops.

To run either part separately:

```bash
npm run dev:server
npm run dev:client
```

## Environment setup

The server reads `server/.env`. Start with the example file:

```bash
cp server/.env.example server/.env
```

Set only the values you need.

| Variable | What it is used for |
| --- | --- |
| `MONGODB_URI` | MongoDB connection string. Required for a persistent deployment. |
| `JWT_SECRET` | Signs login sessions. Use a long, random value in production. |
| `CLIENT_URL` | Allowed frontend origin for API requests. |
| `GOOGLE_CLIENT_ID` | Google sign-in verification on the server. |
| `VITE_GOOGLE_CLIENT_ID` | The same Google client ID, available when the frontend is built. |
| `GEMINI_API_KEY` | Enables optional Gemini complaint analysis. |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Enable hosted image storage. |
| `BOOTSTRAP_ADMIN_EMAIL`, `BOOTSTRAP_ADMIN_PASSWORD` | Create the first administrator on a fresh production database. |
| `MAX_UPLOAD_MB` | Maximum image size. Defaults to 5 MB. |

Keep API keys, database credentials and administrator passwords in the deployment provider's secret environment settings. Do not commit real values to Git.

## Demo accounts

The judge demo page provides the available sample roles and login details. These accounts are for demonstration only. Demo data is kept separate from the main application database by the server's demo isolation logic.

Never use the public demo passwords for real accounts, and never place real citizen data in the demo database.

For an optional separate demo service, see `render-demo.yaml`. It must use its own database; do not point it at the production database.

## Deployment

The main deployment is configured in `render.yaml`.

1. Create or select the Render web service for this repository.
2. Add the required environment variables in Render.
3. Set a persistent MongoDB connection string and strong administrator credentials.
4. Deploy the service and check `/api/health`.

The production configuration keeps demo seeding disabled for the main database. The integrated demo uses a separate database name configured through `DEMO_DATABASE_NAME`.

The live prototype is available at:

https://jantrack-pq2k.onrender.com/

## Checks

Run these before publishing code changes:

```bash
npm test
npm run typecheck
npm run build
```

GitHub Actions runs the project checks on pushes and pull requests. CodeQL and dependency auditing are configured separately; any dependency warnings should be reviewed rather than ignored.

## Limitations

JanTrack is a prototype, not a replacement for official government complaint channels. External services such as Google sign-in, Gemini and Cloudinary work only when their credentials are configured. Notifications are currently in-app; email and SMS delivery are not included.

The application has basic security controls such as role checks, request validation, secure session cookies in production, security headers and API rate limits. A public prototype should not be treated as independently penetration-tested or suitable for sensitive government records without further security review.
