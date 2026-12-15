# dash-ledger architecture

Eraser diagram (visual version): https://app.eraser.io/workspace/nVGUNM8OHmRDgjo2UOyH

This file is the source of truth. Update it whenever the design changes.

## Decisions

| Area | Choice | Notes |
|---|---|---|
| Frontend | React + Vite PWA on Vercel | Installable, service worker, push |
| API | Node + Express + Apollo GraphQL + Prisma on Railway Free | Sleeps when idle; first request is slow |
| Database | Supabase Postgres | Pooled URL for the app, direct URL for migrations |
| Auth | Supabase Auth (Google login) | API verifies Supabase JWTs |
| Reminders | Web Push (VAPID) to the installed PWA | iPhone needs the PWA added to the Home Screen |
| Scheduler | GitHub Actions scheduled workflow, daily | Runs in UTC; keep repo private and active |
| Client cache | Apollo Client cache persisted to IndexedDB + service worker caches the app shell | Hides Railway cold starts; app opens instantly with last data |
| Server-side cache | Precomputed `monthly_summaries` table in Postgres, filled by the daily job | Dashboard reads one row instead of running aggregates |
| Redis | Considered, skipped | API sleeps and restarts often, single user, extra cost; revisit if multi-user or heavy traffic |
| Money | Integer paise or NUMERIC, never floats | |

## System overview

```mermaid
flowchart LR
  U[User phone / laptop] -->|HTTPS| WEB[React PWA<br/>Vercel]
  WEB --- CC[(Client cache<br/>Apollo + IndexedDB)]
  WEB -->|GraphQL + Supabase JWT| API[GraphQL API<br/>Railway Free]
  WEB -->|Google login| AUTH[Supabase Auth]
  API -->|Prisma| DB[(Supabase Postgres)]
  AUTH --- DB
  GH[GitHub Actions<br/>daily schedule] -->|runs apps/jobs| JOB[Reminder + forecast job]
  JOB -->|read due payments| DB
  JOB -->|write forecasts + monthly_summaries| DB
  JOB -->|Web Push, VAPID| PUSH[Browser push service]
  PUSH --> U
```

## Daily reminder flow

```mermaid
sequenceDiagram
  participant GA as GitHub Actions (daily)
  participant J as apps/jobs
  participant DB as Supabase Postgres
  participant P as Web Push service
  participant U as User phone (PWA)
  GA->>J: run script (secrets from GitHub Secrets)
  J->>DB: find payments due soon
  J->>DB: refresh forecast and monthly_summaries
  J->>DB: load push subscriptions
  J->>P: send notification (VAPID)
  P->>U: deliver to service worker
```

## Data model (planned)

```mermaid
erDiagram
  USERS ||--o{ EVENTS : owns
  USERS ||--o{ PUSH_SUBSCRIPTIONS : has
  USERS ||--o{ MONTHLY_SUMMARIES : has
  EVENTS ||--o{ PAYMENTS : generates
  USERS {
    uuid id PK
    string email
    string mobile_number "string, not int"
  }
  EVENTS {
    uuid id PK
    uuid user_id FK
    string name
    string type "DEBIT | CREDIT | INVESTMENT"
    string frequency "MONTHLY | YEARLY | WEEKLY | CUSTOM"
    bigint default_amount_paise
    date next_date
    boolean is_completed
  }
  PAYMENTS {
    uuid id PK
    uuid event_id FK
    bigint amount_paise
    date due_date
    date paid_date
    boolean is_completed
    string note
  }
  MONTHLY_SUMMARIES {
    uuid id PK
    uuid user_id FK
    string month "YYYY-MM"
    bigint total_paid_paise
    bigint forecast_paise
    json by_category
    timestamp computed_at
  }
  PUSH_SUBSCRIPTIONS {
    uuid id PK
    uuid user_id FK
    string endpoint
    string keys
  }
```

## Caching

1. **Client:** Apollo Client cache persisted to IndexedDB, plus the PWA service worker caching the app shell. The app renders last-known data immediately, then refreshes when the API wakes.
2. **Database:** `monthly_summaries` holds per-month totals and the forecast. The daily job refreshes it, and the API also recomputes the current month when a payment is added or edited so the dashboard never shows stale numbers.
3. **CDN:** static assets are cached by Vercel by default.
4. **Not used:** Redis or an in-memory cache in the API.

## Google Calendar integration (planned)

- **Phase 1 (read):** show Google Calendar events next to ledger due dates in the Calendar tab. Scope `calendar.readonly`, requested at Google login through Supabase Auth.
- **Phase 2 (write, wanted in future):** write payment due dates and reminders into the user's Google Calendar as events. Needs the `calendar.events` scope.
  - Store the Google event id on each payment or plan (`google_event_id`) so edits and "paid" updates change the same event instead of creating duplicates.
  - Recurring plans can map to one recurring Google event, or to individual events per payment (decide when building).
  - Request the write scope only when the user turns the feature on, and keep the refresh token server-side, encrypted.
- Calendar events are read live and are not stored in our database.

## Deploy pipeline

Push to `main` on GitHub: Vercel builds `apps/web`, Railway builds `apps/api`. The daily job lives in `.github/workflows/` and runs `apps/jobs` on a schedule.

## Known constraints

- Railway Free sleeps when idle, so the PWA should show a loading state and cache the last data.
- GitHub disables scheduled workflows after 60 days without repo activity on public repos; keep this repo private and active.
- Supabase free projects can pause after inactivity; the daily job reading the database should help, but verify current terms.
