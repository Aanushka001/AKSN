# AKSN – parking booking

Book 2-wheeler and 4-wheeler parking by the hour, with live availability and no double-booking.

**React** · **Node.js / Express** · **Supabase** (Postgres, Auth, row level security) · **Jest, Vitest, GitHub Actions**

[![CI](https://github.com/Aanushka001/AKSN/actions/workflows/ci.yml/badge.svg)](https://github.com/Aanushka001/AKSN/actions/workflows/ci.yml)

**Live demo:** _add your Vercel URL here_ · The API runs on a free plan, so the first request after a quiet spell can take up to a minute.

## What it does

- Search about 20,000 parking spaces in 100 Indian cities by city, area or name and time window, with paged results and live counts of free spots per vehicle type
- Sign up and sign in with email (Supabase Auth)
- Book a spot and see the price before you confirm (charged per started hour)
- View upcoming and past bookings and cancel upcoming ones
- Edit your profile

## Architecture

```mermaid
flowchart LR
  UI[React app<br/>Vercel] -- sign in / sign up --> AUTH[Supabase Auth]
  UI -- REST + access token --> API[Express API<br/>Render]
  API -- verify token --> AUTH
  API -- queries as the signed-in user --> DB[(Postgres<br/>RLS + SQL functions)]
```

The browser talks to Supabase Auth directly for passwords, so the API never handles them. Every API request carries the user's Supabase access token. The API checks it, then queries Postgres *as that user*, so row level security applies to every query. The API only uses the public anon key. The service role key is not used anywhere.

## Design decisions

### No double-booking under concurrent requests

Booking happens in one Postgres function, `book_spot()`, and runs as a single transaction:

1. Lock the parking space row (`SELECT … FOR UPDATE`), so requests for the same space run one at a time.
2. Work out the **peak** number of bookings active at any moment in the requested window. A plain overlap count would turn people away when two short bookings fit side by side.
3. Insert the booking if peak < capacity. Otherwise raise a `PK409` error, which the API returns as HTTP 409.

The test suite fires **50 simultaneous bookings at a lot with one spot** and checks that exactly one succeeds. When I removed the row lock and added a short delay to widen the race window, the same test let 7 of the 50 through. That's the race this design prevents.

### Row level security is the real security boundary

The anon key is public by design, so access is enforced in the database:

- Parking spaces can be read by everyone. Profiles and bookings can only be read by their owner.
- Users can't insert, update or delete bookings directly. Writes go only through `book_spot()` and `cancel_booking()`, which check ownership, capacity and time rules.
- Users can edit only the `full_name` and `phone` columns of their own profile.
- The tests prove these rules hold. For example, user B can't see or cancel user A's booking.

### Other choices

- **Prices are computed in the database**, so a client can't send its own total.
- **Times are stored as `timestamptz`.** The browser sends ISO timestamps and shows them in the user's local time.
- **Input is validated twice**: zod in the API for clear 400 errors, and the SQL functions as the final check.
- **Search scales by paging in the database.** `search_spaces()` filters, sorts and pages first, and only works out availability for the 24 rows it returns. A text search across all 20,000 spaces takes about 60 ms on Supabase's smallest compute size.
- The API has **helmet**, a **rate limit**, a 10 kB body limit, and an error handler that never leaks database errors.

## Run it locally

You need Node.js 20 or later and a free [Supabase](https://supabase.com) project.

1. **Database.** In Supabase, open the SQL editor and run the files in `supabase/migrations/` in name order, then `supabase/seed.sql` (about 20,000 parking spaces in 100 cities). Both work on a new or an existing project and can be run again safely. Tables from the old version of the app are kept as `legacy_*` and hidden from the API. If you just want to try it out, turn off email confirmation under Authentication > Sign In / Providers > Email.
2. **Environment files.** Copy `backend/.env.example` to `backend/.env` and `frontend/.env.example` to `frontend/.env`, then fill in your Supabase URL and anon key.
3. **Install and run both apps** from the project root:
   ```bash
   npm install     # installs the root, backend and frontend packages
   npm run dev     # API on http://localhost:5000, app on http://localhost:5173
   ```

## Sample users and bookings

`backend/scripts/seed-users.js` creates sample users through the Supabase Auth admin API, then signs in as each one and books through `book_spot()`, so every capacity and time rule applies. It needs the project's **secret** key. Put it in your local `backend/.env` only; the API server never reads it.

```bash
# in backend/.env: SUPABASE_SECRET_KEY=...  SEED_USER_PASSWORD=...  (optional: SEED_USERS=50, SEED_BOOKINGS_PER_USER=3)
cd backend && npm run seed:users
```

Running it again skips users that already exist.

## Tests

```bash
cd backend && npm test      # API tests; also database tests if DATABASE_URL is set
cd frontend && npm test
```

The database tests create a throwaway Postgres database and apply the real migration. They need `DATABASE_URL` pointing at any Postgres 15+ server, **not** your Supabase project. CI starts one for them automatically.

## API

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| GET | `/api/health` | | API and database status |
| GET | `/api/spaces/cities` | | `[{ city, spaces }]` for every city |
| GET | `/api/spaces?city=&q=&start=&end=&page=&pageSize=` | | One page of spaces (up to 48) with free spots for the time window, plus `total` |
| GET | `/api/spaces/:id` | | One parking space |
| GET | `/api/bookings` | ✓ | Your bookings |
| POST | `/api/bookings` | ✓ | Book: `{ spaceId, vehicleType: "2w" \| "4w", startsAt, endsAt }` |
| POST | `/api/bookings/:id/cancel` | ✓ | Cancel an upcoming booking |
| GET / PUT | `/api/me` | ✓ | Your profile: `{ fullName, phone }` |

## Deploy

Both parts deploy to Render from `render.yaml`: the API as a web service (`aksn-api`) and the React app as a static site (`aksn-web`).

1. In Render: **New > Blueprint**, pick this repo. Enter the values it asks for (Supabase: **Project Settings > API**):
   - `aksn-api`: `SUPABASE_URL` and `SUPABASE_ANON_KEY` (the anon / publishable key).
   - `aksn-web`: `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (the same two values), and `VITE_API_URL`. The API's URL is not known yet on the first run, so enter `https://aksn-api.onrender.com` for now.
2. When `aksn-api` is live, copy its URL from the top of its Render page. If it differs from what you entered, update `VITE_API_URL` on `aksn-web` and run **Manual Deploy > Clear build cache & deploy** (Vite bakes it in at build time).
3. Open `https://<your-api>/api/health`. It should show `"database": "ok"`.
4. `CORS_ORIGIN` already allows `https://aksn-web*.onrender.com`. For a custom domain, add it with a comma.
5. In Supabase, go to **Authentication > URL Configuration**. Set **Site URL** to the static site's URL and add `http://localhost:5173` under **Redirect URLs**.

The free API sleeps after 15 idle minutes, so the first request after a pause can take about a minute; the app says so while it waits.

- **Keeping the demo awake:** add a repository variable `API_HEALTH_URL` (Settings > Secrets and variables > Actions > Variables). The `Keep demo awake` workflow pings it every 10 minutes, so neither Render nor Supabase goes to sleep.

## Project structure

```
backend/     Express API (src/) and tests (tests/, tests/db/)
frontend/    React app built with Vite
supabase/    SQL migrations, seed data, and a Supabase auth stub for tests
backend/scripts/  seed-users.js for sample users and bookings
.github/     CI and keep-alive workflows
```

## What I'd add next

- Admin screens for adding parking spaces
- Payments with a hold that expires if unpaid
- A map view and realtime availability updates

## License

[MIT](LICENSE)
