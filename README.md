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
- Real-time updates over a WebSocket: when anyone books or cancels, the free-spot counts on everyone's search page update without a reload, and "My bookings" stays in step across your tabs and devices
- Edit your profile

## Architecture

```mermaid
flowchart LR
  UI[React app<br/>Render static site] -- sign in / sign up --> AUTH[Supabase Auth]
  UI -- REST + access token --> API[Express API<br/>Render]
  API -- WebSocket /ws: live availability and bookings --> UI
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

You need Node.js 20 or later. The AKSN Supabase project already has the tables and 20,000 parking spaces, and the `.env.example` files already hold its public URL and key.

**Backend** (first terminal):

```bash
cd backend
copy .env.example .env
npm install
npm run dev
```

It should print `AKSN API listening on http://localhost:5000`. Open http://localhost:5000/api/health: it should show `"database":"ok"`.

**Frontend** (second terminal):

```bash
cd frontend
copy .env.example .env
npm install
npm run dev
```

Open http://localhost:5173. The header shows a green **Live** dot once the WebSocket is connected. On macOS or Linux, use `cp` instead of `copy`.

**Sign-up emails:** Supabase sends a confirmation email, and the link brings you back to the site you signed up on. Add `http://localhost:5173` under Supabase **Authentication > URL Configuration > Redirect URLs**. To skip the email while testing, turn off **Confirm email** under **Authentication > Sign In / Providers > Email**.

**Your own Supabase project instead?** Run the files in `supabase/migrations/` in name order in the SQL editor, then `supabase/seed.sql`, and put your project's URL and anon / publishable key in both `.env` files.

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
| WebSocket | `/ws` | optional | Live updates, see below |

**WebSocket `/ws`** (same host and port as the API; `wss://` on Render). The server sends JSON messages:

- `{ type: "availability", change: "booked" | "cancelled", spaceId, vehicleType, startsAt, endsAt }` to everyone when a booking is made or cancelled
- `{ type: "booking", change, booking }` only to the booking's owner, once the socket has sent `{ type: "auth", token: "<Supabase access token>" }`

Only the sites in `CORS_ORIGIN` may open a socket. The server pings every 30 seconds so hosting proxies keep the connection open, and the app reconnects by itself.

## Deploy on Render

Deploy the frontend first, then the backend, as two separate services. Pick both names now, because each service needs the other's address:

- frontend: `https://aksn-web.onrender.com`
- backend: `https://aksn-api.onrender.com`

If Render says a name is taken, it adds a suffix (e.g. `aksn-api-x1y2`). Use the real addresses wherever they appear below.

### 1. Frontend: New > Static Site

| Setting | Value |
| --- | --- |
| Repository | this repo, branch `main` |
| Name | `aksn-web` |
| Root Directory | `frontend` |
| Build Command | `npm ci && npm run build` |
| Publish Directory | `dist` |

Environment variables:

| Key | Value |
| --- | --- |
| `VITE_API_URL` | `https://aksn-api.onrender.com` |
| `VITE_SUPABASE_URL` | `https://zdkweiyrxhuvbiidueop.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | `sb_publishable_3pVBmUChNnrNYXnsloHoCA_u1RY0WmL` |

After it is created: **Redirects/Rewrites > Add rule**: Source `/*`, Destination `/index.html`, Action **Rewrite**. Without it, reloading `/bookings` gives "Not Found".

### 2. Backend: New > Web Service

| Setting | Value |
| --- | --- |
| Repository | this repo, branch `main` |
| Name | `aksn-api` |
| Language | Node |
| Root Directory | `backend` |
| Build Command | `npm ci --omit=dev` |
| Start Command | `npm start` |
| Health Check Path (Advanced) | `/api/health` |

Environment variables:

| Key | Value |
| --- | --- |
| `SUPABASE_URL` | `https://zdkweiyrxhuvbiidueop.supabase.co` |
| `SUPABASE_ANON_KEY` | `sb_publishable_3pVBmUChNnrNYXnsloHoCA_u1RY0WmL` |
| `CORS_ORIGIN` | `https://aksn-web.onrender.com` |
| `NODE_VERSION` | `22` |

Do not set `PORT`: Render sets it. The WebSocket runs on the same service at `wss://aksn-api.onrender.com/ws`, so nothing extra is needed.

### 3. Check it

1. Open `https://aksn-api.onrender.com/api/health`. It should show `"database":"ok"`.
2. Open `https://aksn-web.onrender.com`. Search results should appear, and the header should show a green **Live** dot.
3. In Supabase **Authentication > URL Configuration**, set **Site URL** to `https://aksn-web.onrender.com`, so sign-up emails link to the live site.

If the backend's address turned out different from `VITE_API_URL`, change it on the frontend and run **Manual Deploy > Clear build cache & deploy**. The address is built into the frontend, so it needs a rebuild.

`render.yaml` describes the same two services, if you prefer **New > Blueprint**.

The free backend sleeps after 15 idle minutes, so the first request after a pause can take about a minute; the app says so while it waits, and the WebSocket reconnects by itself. The `Keep demo awake` workflow pings the API every 10 minutes once you add a repository variable `API_HEALTH_URL` (Settings > Secrets and variables > Actions > Variables).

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
- A map view

## License

[MIT](LICENSE)
