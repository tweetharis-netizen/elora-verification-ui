# Render deployment checklist

Elora's production web service runs the Express application in `server/index.ts`. It serves the built Vite frontend and the `/api/*` endpoints from the same Render web service. The legacy `api/index.ts` adapter is not the production entry point for this deployment.

## Render service settings

- **Runtime:** Node
- **Build command:** `npm ci && npm run build`
- **Start command:** `npm start`
- **Health check path:** `/health`
- **Auto-deploy:** Prefer **After CI Checks Pass** once the repository's CI checks are required and stable.

The server binds to Render's `PORT` environment variable on `0.0.0.0`. The health endpoint returns `503` while startup is incomplete and `200` after database initialization succeeds.

## Environment variables

Set these in the Render service's Environment settings, not in Git:

| Variable | Requirement | Notes |
| --- | --- | --- |
| `NODE_ENV` | Required | Set to `production`. |
| `JWT_SECRET` | Required | Use a long, unique, random secret. |
| `DATABASE_URL` or `SUPABASE_DB_URL` | Required | PostgreSQL connection string. Configure at least one. Production must not fall back to a local SQLite file. |
| `FRONTEND_URL` | Required for the canonical site | Set to the approved frontend origin, currently documented as `https://e-lora.dev`. Update if the canonical domain changes. |
| `TURNSTILE_SECRET_KEY` | Required for production waitlist submissions | Cloudflare Turnstile server-side secret. |
| `VITE_TURNSTILE_SITE_KEY` | Required for the waitlist widget | Public site key; it is embedded into the client build, so it must be present when Render runs the build. |
| `DEVICE_HASH_SALT` | Optional | Unique random secret. Without it, production disables stable cross-session device fingerprinting. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` | Required only when enabling Google Classroom OAuth | Configure the redirect URI to match the Google Cloud OAuth client exactly. |

Also configure any other provider keys needed by the features you intend to enable. Do not add credentials to this file, source code, build logs, or screenshots.

## Database and data safety

Render's default service filesystem is ephemeral. Do not rely on the tracked `elora.db` file for production user data. Use a managed PostgreSQL database and verify that the connection string points to the intended production database before deploying migrations.

Before enabling production traffic, verify:
1. The Render service has the required secrets and the correct database.
2. `/health` returns HTTP 200 after startup.
3. Signup, email verification, login, logout, password reset, waitlist submission, and Google OAuth (if enabled) work in a non-production environment.
4. Student practice attempts and submissions persist across a service restart.
5. The latest CI run is green and destructive regression tests use only disposable test databases.

## Important boundary

This document describes the repository's expected Render configuration. It does not confirm or change the live Render dashboard, deployed commit, database contents, or production secrets. Verify those separately in the Render dashboard before deploying.
