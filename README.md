# dash-ledger

Personal finance tracker with payment reminders and monthly expense forecasting.

> Never miss a payment.

## What it does

- Tracks recurring payments (loans, cards, bills, insurance, subscriptions) and one-off expenses
- Sends phone push notifications before payments are due
- Shows monthly summaries and forecasts what future months will cost

## Architecture

| Part | Tech | Hosting |
|---|---|---|
| Frontend | React + Vite PWA | Vercel |
| API | Node, Express, Apollo GraphQL, Prisma | Railway (Free plan, sleeps when idle) |
| Database + Auth | PostgreSQL + Supabase Auth (Google login) | Supabase |
| Daily reminders | Scheduled script, Web Push | GitHub Actions |
| Caching | Apollo + IndexedDB on the client, `monthly_summaries` table in Postgres | n/a |

Full design and diagrams: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)

Eraser diagram: https://app.eraser.io/workspace/nVGUNM8OHmRDgjo2UOyH (private, sign-in required)

## Repo layout (monorepo)

```
apps/
  web/    React PWA
  api/    GraphQL API
  jobs/   Daily reminder + forecast job (run by GitHub Actions)
docs/     Architecture and design notes
```

## Build order

1. Monorepo scaffold and auto-deploys
2. Supabase project and Postgres schema
3. Import old data (events, notifications) from MongoDB
4. API: auth, events, payments, monthly summaries
5. Frontend: login, dashboard, add and edit payments
6. Push notifications and daily job
7. Forecasting
8. Google Calendar: read first, then write (due dates and reminders as calendar events)

## Security

- Never commit `.env` files or secrets. Use environment variables on Vercel and Railway, and GitHub Secrets for the daily job.
- Do not store bank passwords or card numbers.
