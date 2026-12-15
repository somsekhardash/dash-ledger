# Deploying the API to Railway

The repo root has a `railway.json`, so Railway builds and starts the API from the monorepo without extra settings.

## One-time setup
1. railway.com → **New Project → Deploy from GitHub repo** → pick `dash-ledger` (leave the root directory as `/`).
2. In the service → **Variables**, add:

| Variable | Value |
| --- | --- |
| `DATABASE_URL` | Supabase **Transaction pooler** string (port 6543) + `?pgbouncer=true` |
| `DIRECT_URL` | Supabase direct or **Session pooler** string (port 5432) |
| `SUPABASE_URL` | `https://nbflyrnhjiabfamznqla.supabase.co` |
| `SUPABASE_JWKS_URL` | `https://nbflyrnhjiabfamznqla.supabase.co/auth/v1/.well-known/jwks.json` |
| `CORS_ORIGINS` | `https://dash-ledger-619.netlify.app` (comma separated; add `http://localhost:5173` for local dev) |

`PORT` is set by Railway. Never put the Supabase secret key here: the API does not need it.

3. Service → **Settings → Networking → Generate domain**. The API is then at `https://<domain>/graphql` and `https://<domain>/healthz`.
4. In Netlify add `VITE_API_URL=https://<domain>/graphql`, then redeploy the web app.

## Migrations
The `init` migration was applied through the Supabase SQL tool, so Prisma has no record of it yet. Run this once from a machine with `DIRECT_URL` set, so later `prisma migrate deploy` runs work:

```
cd apps/api && npx prisma migrate resolve --applied 20261215000000_init
```

Future schema changes: `npm run db:migrate -w @dash-ledger/api -- --name <change>`, commit the new folder, then `npm run db:deploy -w @dash-ledger/api` (or run it as a Railway pre-deploy command).

## Notes
- Railway Free sleeps when idle, so the first request after a pause can take a few seconds.
- The daily reminders run from GitHub Actions, not from this service.
