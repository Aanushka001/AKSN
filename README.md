# AKSN – parking booking

Book 2-wheeler and 4-wheeler parking by the hour, with live availability that updates in real time and no double-booking.

**React 19** · **Node.js 22 / Express 5** · **WebSocket** · **Supabase** (Postgres, Auth, row level security) · **Render** · **Jest, Vitest, GitHub Actions**

[![CI](https://github.com/Aanushka001/AKSN/actions/workflows/ci.yml/badge.svg)](https://github.com/Aanushka001/AKSN/actions/workflows/ci.yml)

**Live demo:** _add your Render frontend URL here_ · The API runs on Render's free plan, so the first request after a quiet spell can take up to a minute.

| Light theme | Dark theme |
| --- | --- |
| ![Search page in the light theme: results list beside a map of Pune with car and bike pins showing free spots](docs/screenshot-light.png) | ![Search page in the dark theme with a dark map and a live-updated pin](docs/screenshot-dark.png) |

## Contents

- [What it does](#what-it-does)
- [How it works](#how-it-works)
- [System architecture](#system-architecture)
- [Database design](#database-design)
- [Real-time updates](#real-time-updates)
- [Project structure](#project-structure)
- [Tech stack](#tech-stack)
- [Run it locally](#run-it-locally)
- [Environment variables](#environment-variables)
- [Backend REST API](#backend-rest-api)
- [WebSocket API](#websocket-api)
- [APIs the frontend uses](#apis-the-frontend-uses)
- [Database functions](#database-functions)
- [Deploy on Render](#deploy-on-render)
- [Design decisions](#design-decisions)
- [Sample users and bookings](#sample-users-and-bookings)
- [Tests and CI](#tests-and-ci)
- [Troubleshooting](#troubleshooting)

## What it does

- **Search** about 20,000 parking spaces in 100 Indian cities by city, area or name and a time window. Results are paged, 24 at a time, and each place shows how many 2-wheeler and 4-wheeler spots are free for that time.
- **Map:** results appear on an OpenStreetMap map next to the list (or on their own, or list only). Each pin shows a **car** and a **bike** icon with the number of free spots. Pins are green when there's room, amber when 15% or less is left, and red when full. Clicking a pin opens a popup with prices and **Book** buttons and highlights the place in the list. "Show on map" on a card flies to its pin, and the locate button shows where you are.
- **Light and dark themes:** follows your device setting until you pick one with the sun / moon button; the choice is remembered. The map turns dark too.
- **Sign up and sign in** with email and password (Supabase Auth). New accounts confirm their email first.
- **Book** a spot after seeing the price. You pay per started hour, and a booking can be up to 24 hours long.
- **Live updates:** when anyone books or cancels, the free-spot counts on everyone's search page update without a reload. "My bookings" stays in step across your tabs and devices. A green **Live** dot in the header shows the connection.
- **My bookings:** see upcoming and past bookings and cancel upcoming ones.
- **Profile:** edit your name and phone number.

## How it works

1. The **frontend** is a React single-page app. Render serves it as a static site.
2. **Passwords never reach our server.** The browser signs up and signs in directly with Supabase Auth, which returns an *access token* (a JWT).
3. For everything else, the browser calls the **backend REST API** and sends that token in the `Authorization: Bearer …` header. The API asks Supabase Auth to verify the token.
4. The API then queries **Postgres as that user**, so the database's row level security decides what they may see or change. The API only holds the public anon / publishable key; the secret key is not used anywhere in the app.
5. Booking and cancelling run as **SQL functions inside one transaction** (`book_spot()`, `cancel_booking()`), so two people can never both get the last spot.
6. After a booking is made or cancelled, the API pushes a message over its **WebSocket** (`/ws`) to every open browser. Search pages showing that place for an overlapping time fetch fresh counts. The booking's owner also gets the booking itself, so "My bookings" refreshes in all their tabs.

## System architecture

![System architecture: the React app on a Render static site talks to Supabase Auth for sign-in and to the Express API on Render over HTTPS and a WebSocket; the API verifies tokens with Supabase Auth and queries Postgres as the signed-in user; GitHub Actions runs CI and a keep-alive ping](docs/architecture.png)

| Part | Where it runs | What it does |
| --- | --- | --- |
| Frontend (`frontend/`) | Render static site `aksn-web` | React app: search, booking, my bookings, profile, live updates |
| Backend (`backend/`) | Render web service `aksn-api` | REST API at `/api/*` and WebSocket at `/ws` on one port |
| Supabase Auth | Supabase | Accounts, passwords, confirmation emails, access tokens |
| Postgres (`supabase/`) | Supabase | Tables, row level security, booking and search functions |
| GitHub Actions (`.github/`) | GitHub | Lint, tests and build on every push; pings the API every 10 minutes |

## Database design

![Database design: auth.users has one profile and many bookings; each parking space has many bookings](docs/database.png)

| Table | What it holds | Who can read | Who can write |
| --- | --- | --- | --- |
| `auth.users` | Accounts (managed by Supabase Auth) | Supabase only | Supabase Auth |
| `profiles` | Name and phone, one row per user, created automatically on sign-up by a trigger | The owner | The owner, only `full_name` and `phone` |
| `parking_spaces` | Name, city, address, location, capacity and hourly rate for each vehicle type | Everyone | Nobody through the API (seeded with SQL) |
| `bookings` | Who booked which space, for which vehicle and time, the price and the status | The owner | Only through `book_spot()` and `cancel_booking()` |

Rules the database enforces:

- `vehicle_type` is `2w` or `4w`; `status` is `confirmed` or `cancelled`; `ends_at` is after `starts_at`; capacities, rates and prices are never negative.
- Parking space names are unique within a city.
- Deleting a user deletes their profile and bookings. A parking space with bookings can't be deleted.
- Indexes: `parking_spaces (lower(city))`, unique `(lower(city), lower(name))`, confirmed bookings by `(space_id, vehicle_type, starts_at, ends_at)` for availability checks, and `bookings (user_id, starts_at desc)` for "My bookings".

The schema lives in `supabase/migrations/` and the 20,000 sample spaces in `supabase/seed.sql`. The Mermaid source of each diagram is in `docs/diagrams/`.

## Real-time updates

![Real-time flow: browser B books, the API runs book_spot() in Postgres, then pushes an availability message to every browser and the booking to its owner; browser A fetches fresh counts](docs/realtime-flow.png)

- One WebSocket per browser tab, at the same address as the API (`ws://localhost:5000/ws` locally, `wss://<api>.onrender.com/ws` on Render).
- Anyone may connect. To also receive their own booking updates, a signed-in user's tab sends its access token. The app does this automatically, and again whenever the user signs in, signs out or the token refreshes.
- Only the sites listed in `CORS_ORIGIN` may open a socket; others get HTTP 403.
- The server pings every 30 seconds so Render's proxy keeps the connection open. The app reconnects by itself with a growing delay (1 s up to 30 s), and at once when the tab or network comes back.
- Messages tell the browser *that* something changed. The browser then reads the current numbers through the normal REST API, so what it shows always comes from the database.

## Project structure

```
AKSN/
├── backend/                         Node.js API (Render web service "aksn-api")
│   ├── src/
│   │   ├── server.js                Starts one HTTP server for REST + WebSocket, shuts down cleanly
│   │   ├── app.js                   Express app: helmet, CORS, rate limit, routes, error handler
│   │   ├── realtime.js              WebSocket server at /ws: auth, heartbeat, broadcasts
│   │   ├── config/env.js            Reads and checks environment variables, CORS patterns
│   │   ├── lib/
│   │   │   ├── supabase.js          Supabase clients: public, and "acting as this user"
│   │   │   └── errors.js            HttpError, maps database error codes to HTTP statuses
│   │   ├── middleware/
│   │   │   ├── requireAuth.js       Verifies the Bearer token, sets req.user and req.db
│   │   │   ├── validate.js          zod validation, 400 with field details
│   │   │   └── errorHandler.js      404 and error responses that never leak database errors
│   │   └── routes/
│   │       ├── health.js            GET /api/health
│   │       ├── spaces.js            GET /api/spaces, /api/spaces/cities, /api/spaces/:id
│   │       ├── bookings.js          GET/POST /api/bookings, POST /api/bookings/:id/cancel
│   │       └── profile.js           GET/PUT /api/me
│   ├── scripts/seed-users.js        Creates sample users and bookings (run on your machine only)
│   ├── tests/
│   │   ├── api.test.js              REST API tests with a fake Supabase
│   │   ├── realtime.test.js         WebSocket tests with real sockets
│   │   ├── seedUsers.test.js        Seeding script tests
│   │   ├── db/schema.test.js        Runs the real migration on Postgres: RLS, concurrency, rules
│   │   └── helpers/fakeSupabase.js  Stand-in for supabase-js
│   ├── .env.example                 Copy to .env
│   ├── eslint.config.js
│   └── package.json
├── frontend/                        React app (Render static site "aksn-web")
│   ├── index.html                   Applies the saved theme before the first paint
│   ├── server.js                    Serves dist/ when hosted as a Node web service (npm start)
│   ├── public/favicon.svg
│   ├── src/
│   │   ├── main.jsx                 Entry point: theme provider, Leaflet CSS, styles
│   │   ├── App.jsx                  Routes; shows a setup notice if .env is missing
│   │   ├── auth/AuthProvider.jsx    Sign in, sign up, sign out, current session
│   │   ├── theme/ThemeProvider.jsx  Light / dark / follow the device, saved in localStorage
│   │   ├── pages/
│   │   │   ├── SearchPage.jsx       Search, list + map views, booking flow          ( / )
│   │   │   ├── LoginPage.jsx        Sign in and sign up                              ( /login )
│   │   │   ├── BookingsPage.jsx     Upcoming and past bookings, cancel, live refresh ( /bookings )
│   │   │   └── ProfilePage.jsx      Name and phone                                   ( /profile )
│   │   ├── components/
│   │   │   ├── Layout.jsx           Header, navigation, footer
│   │   │   ├── LiveIndicator.jsx    Green "Live" dot for the WebSocket
│   │   │   ├── ThemeToggle.jsx      Sun / moon button
│   │   │   ├── SlowServerNotice.jsx "Waking up the server" banner
│   │   │   ├── RequireAuth.jsx      Sends signed-out users to /login
│   │   │   ├── icons.jsx            Car, bike and other SVG icons (also as HTML for map pins)
│   │   │   └── search/
│   │   │       ├── SearchForm.jsx   City, area, start time, duration
│   │   │       ├── SpaceCard.jsx    One place with car / bike rows, availability badge, Book
│   │   │       ├── SpaceMap.jsx     Leaflet map: pins, popups, fit to results, locate me
│   │   │       ├── ViewSwitch.jsx   List / Split / Map
│   │   │       ├── ConfirmDialog.jsx Price check before booking
│   │   │       └── Pager.jsx        Previous / next page
│   │   ├── hooks/
│   │   │   ├── useSpaceSearch.js    Search state, quiet refresh on live updates
│   │   │   └── useRealtime.js       Live messages and connection status
│   │   ├── lib/
│   │   │   ├── api.js               REST client for the backend
│   │   │   ├── realtime.js          WebSocket client: reconnects, sends the token
│   │   │   ├── supabase.js          Supabase client for Auth
│   │   │   ├── vehicles.js          Car / bike definitions, availability levels
│   │   │   └── time.js              Dates, durations, prices
│   │   └── styles/
│   │       ├── index.css            Imports the files below in order
│   │       ├── theme.css            Light and dark colour variables
│   │       ├── base.css             Page, type, helpers
│   │       ├── components.css       Header, buttons, cards, badges, dialog, forms
│   │       ├── search.css           Search form, list / split / map layouts
│   │       └── map.css              Pins, popups, legend, dark map tiles
│   ├── .env.example                 Copy to .env
│   ├── vite.config.js               Stops a Render build if a VITE_ variable is missing
│   ├── vercel.json                  Only needed if you host the frontend on Vercel instead
│   └── package.json
├── supabase/
│   ├── migrations/
│   │   ├── 20261219000000_init.sql            Tables, RLS, trigger, book_spot(), cancel_booking()
│   │   └── 20261219010000_search_at_scale.sql list_cities(), paged search_spaces()
│   ├── seed.sql                     About 20,000 parking spaces in 100 cities
│   └── tests/auth_stub.sql          Minimal Supabase auth schema for the database tests
├── docs/
│   ├── architecture.png, database.png, realtime-flow.png
│   ├── screenshot-light.png, screenshot-dark.png
│   └── diagrams/*.mmd               Mermaid sources of the images
├── .github/workflows/
│   ├── ci.yml                       Lint, tests (with Postgres) and build
│   └── keep-alive.yml               Pings /api/health every 10 minutes
├── render.yaml                      Render Blueprint for both services
├── package.json                     Root scripts: run both apps together
└── README.md
```

## Tech stack

| Area | Used |
| --- | --- |
| Frontend | React 19, React Router 7, Vite 8, Leaflet + react-leaflet (OpenStreetMap tiles), `@supabase/supabase-js`, browser `fetch` and `WebSocket`; icons are hand-drawn SVGs in `components/icons.jsx` |
| Backend | Node.js 22, Express 5, `ws`, `@supabase/supabase-js`, zod, helmet, cors, express-rate-limit, dotenv |
| Database and auth | Supabase: Postgres 17, row level security, SQL functions, Supabase Auth |
| Hosting | Render: static site (frontend) and web service (backend) |
| Quality | Jest + supertest + ws (backend), Vitest (frontend), ESLint, oxlint, GitHub Actions |

## Run it locally

You need **Node.js 20 or later**. The AKSN Supabase project already has the tables and 20,000 parking spaces, and the `.env.example` files already hold its public URL and key, so nothing else is needed.

**Backend** (first terminal):

```bash
cd backend
copy .env.example .env
npm install
npm run dev
```

It prints `AKSN API listening on http://localhost:5000 (WebSocket: ws://localhost:5000/ws)`. Open http://localhost:5000/api/health: it should show `"database":"ok"`.

**Frontend** (second terminal):

```bash
cd frontend
copy .env.example .env
npm install
npm run dev
```

Open http://localhost:5173. The header shows a green **Live** dot once the WebSocket is connected. On macOS or Linux, use `cp` instead of `copy`.

To see live updates, open the site in two browser windows, search the same city in both, and book in one: the other window's count changes by itself.

You can also run both from the project root with `npm install` and then `npm run dev`.

**Sign-up emails:** Supabase sends a confirmation email whose link brings you back to the site you signed up on. Add `http://localhost:5173` under Supabase **Authentication > URL Configuration > Redirect URLs**. To skip the email while testing, turn off **Confirm email** under **Authentication > Sign In / Providers > Email**.

**Your own Supabase project instead?** In its SQL editor, run the files in `supabase/migrations/` in name order, then `supabase/seed.sql`. Put that project's URL and anon / publishable key in both `.env` files.

## Environment variables

**Backend** (`backend/.env` locally, the service's Environment on Render):

| Variable | Required | Example | Meaning |
| --- | --- | --- | --- |
| `SUPABASE_URL` | yes | `https://zdkweiyrxhuvbiidueop.supabase.co` | Supabase project address |
| `SUPABASE_ANON_KEY` | yes | `sb_publishable_…` | Public anon / publishable key. The API refuses to start with a secret key. |
| `CORS_ORIGIN` | yes on Render | `https://aksn-web.onrender.com` | Sites allowed to call the API and open the WebSocket. Comma separated; `*` matches part of a host name, e.g. `https://aksn-web*.onrender.com`. Default `http://localhost:5173`. |
| `PORT` | no | `5000` | Local port. Render sets it itself. |
| `SUPABASE_SECRET_KEY`, `SEED_USER_PASSWORD` | only for `npm run seed:users` | | On your own machine only. Never on Render, never committed. |
| `DATABASE_URL` | only for database tests | `postgresql://postgres:postgres@localhost:5432/postgres` | A throwaway Postgres, not Supabase |

**Frontend** (`frontend/.env` locally, the static site's Environment on Render). Vite builds these into the JavaScript, so change them and **rebuild** to take effect:

| Variable | Required | Example | Meaning |
| --- | --- | --- | --- |
| `VITE_API_URL` | yes | `http://localhost:5000` or `https://aksn-api.onrender.com` | Backend address; the WebSocket address is derived from it |
| `VITE_SUPABASE_URL` | yes | `https://zdkweiyrxhuvbiidueop.supabase.co` | Supabase project address |
| `VITE_SUPABASE_ANON_KEY` | yes | `sb_publishable_…` | Public anon / publishable key, never the secret key |

## Backend REST API

Base URL: `http://localhost:5000` locally, `https://aksn-api.onrender.com` on Render. Requests and responses are JSON. A ✓ under Auth means the request needs `Authorization: Bearer <Supabase access token>`.

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| GET | `/` | | `{ name, health, websocket }`, to check the address |
| GET | `/api/health` | | Always 200: `{ status: "ok" \| "degraded", database: "ok" \| "unreachable", time }` |
| GET | `/api/spaces/cities` | | `[{ city, spaces }]` for every city |
| GET | `/api/spaces` | | Search, details below |
| GET | `/api/spaces/:id` | | One parking space, or 404 |
| GET | `/api/bookings` | ✓ | Your bookings, newest first, each with `space: { id, name, city, address }` |
| POST | `/api/bookings` | ✓ | Book a spot, details below. 201 with the booking. |
| POST | `/api/bookings/:id/cancel` | ✓ | Cancel your upcoming booking. 200 with the booking. |
| GET | `/api/me` | ✓ | Your profile: `{ id, fullName, phone, createdAt, email }` |
| PUT | `/api/me` | ✓ | Update `{ fullName?, phone? }` (phone may be `null` or `""` to clear) |

**`GET /api/spaces`** query parameters:

| Parameter | Default | Rules |
| --- | --- | --- |
| `city` | all cities | up to 60 characters |
| `q` | none | text in the name or address, up to 60 characters |
| `start` | now | ISO date-time with time zone, e.g. `2026-12-20T10:00:00Z` |
| `end` | `start` + 2 hours | after `start` |
| `page` | 1 | 1 to 1000 |
| `pageSize` | 24 | 1 to 48 |

Response: `{ startsAt, endsAt, page, pageSize, total, spaces: [{ id, name, city, address, latitude, longitude, capacity_2w, capacity_4w, rate_2w, rate_4w, available_2w, available_4w }] }`

**`POST /api/bookings`** body:

```json
{ "spaceId": 17547, "vehicleType": "4w", "startsAt": "2026-12-20T10:00:00Z", "endsAt": "2026-12-20T12:00:00Z" }
```

The booking must start in the future and last at most 24 hours. The price is `ceil(hours) × hourly rate`, worked out in the database.

Response:

```json
{ "id": 2, "user_id": "…", "space_id": 17547, "vehicle_type": "4w", "starts_at": "…", "ends_at": "…", "total_cost": 152, "status": "confirmed", "created_at": "…", "cancelled_at": null }
```

**Errors** are always `{ "error": "message" }`. Validation errors add `details: [{ field, message }]`.

| Status | When |
| --- | --- |
| 400 | Invalid input, or a booking rule broken (past start, longer than 24 hours, …) |
| 401 | Missing, invalid or expired access token |
| 404 | No such space, booking or route; or the booking can no longer be cancelled |
| 409 | No spots left for that time |
| 429 | More than 120 requests a minute from one address |
| 500 | Unexpected error (details go to the server log, never to the client) |

## WebSocket API

Connect to `/ws` on the API's host (`ws://` locally, `wss://` on Render). All messages are JSON.

**Browser to server:**

| Message | Meaning |
| --- | --- |
| `{ "type": "auth", "token": "<access token>" }` | Receive this user's booking updates. Send `"token": null` on sign-out. |
| `{ "type": "ping" }` | The server answers `{ "type": "pong" }` |

**Server to browser:**

| Message | Sent to | When |
| --- | --- | --- |
| `{ "type": "hello" }` | the new connection | on connect |
| `{ "type": "auth", "ok": true, "signedIn": true }` | that connection | answer to `auth` (`ok: false` for a bad token) |
| `{ "type": "availability", "change": "booked" \| "cancelled", "spaceId", "vehicleType", "startsAt", "endsAt" }` | everyone | a booking was made or cancelled |
| `{ "type": "booking", "change": "booked" \| "cancelled", "booking": { … } }` | the booking's owner, in every tab where they're signed in | same |

Try it from a terminal with `npx wscat -c ws://localhost:5000/ws`.

## APIs the frontend uses

| From | Call | Used for |
| --- | --- | --- |
| Supabase Auth (`frontend/src/auth/AuthProvider.jsx`) | `auth.signUp`, `auth.signInWithPassword`, `auth.signOut` | Login page and header |
| | `auth.getSession`, `auth.onAuthStateChange` | Knowing who is signed in, and getting the access token |
| Backend REST (`frontend/src/lib/api.js`) | `getCities()` → `GET /api/spaces/cities` | City list on the search page |
| | `searchSpaces()` → `GET /api/spaces` | Search results and live refreshes |
| | `createBooking()` → `POST /api/bookings` | Booking dialog |
| | `getMyBookings()` → `GET /api/bookings` | My bookings |
| | `cancelBooking()` → `POST /api/bookings/:id/cancel` | My bookings |
| | `getProfile()`, `updateProfile()` → `GET` / `PUT /api/me` | Profile page |
| Backend WebSocket (`frontend/src/lib/realtime.js`) | `/ws`: sends `auth`, listens for `availability` and `booking` | Live counts, My bookings refresh, Live indicator |

**The backend in turn uses** Supabase through `@supabase/supabase-js`: `auth.getUser(token)` to verify tokens (REST and WebSocket), table reads on `parking_spaces`, `bookings` and `profiles`, and the database functions below.

If a request takes more than 4 seconds, the frontend shows "Waking up the server", because the free Render plan sleeps when idle.

## Database functions

All are in `supabase/migrations/`, run as one transaction each, and raise errors with codes the API turns into HTTP statuses (`PK400` → 400, `PK401` → 401, `PK404` → 404, `PK409` → 409).

| Function | Called by | What it does |
| --- | --- | --- |
| `list_cities()` | `GET /api/spaces/cities` | Each city once, with its number of spaces |
| `search_spaces(city, starts_at, ends_at, query, limit, offset)` | `GET /api/spaces` | Filters, sorts and pages spaces, then works out free spots only for the returned page, plus a total count |
| `book_spot(space_id, vehicle_type, starts_at, ends_at)` | `POST /api/bookings` | Checks the rules, locks the space, checks peak occupancy against capacity, computes the price, inserts the booking |
| `cancel_booking(booking_id)` | `POST /api/bookings/:id/cancel` | Cancels the caller's own confirmed booking that hasn't ended |
| `peak_occupancy(...)` | `book_spot`, `search_spaces` | Highest number of bookings active at the same moment in a window |
| `handle_new_user()` | trigger on `auth.users` | Creates the profile row on sign-up |
| `touch_updated_at()` | trigger on `profiles` | Keeps `updated_at` current |

## Deploy on Render

Deploy the **frontend first, then the backend**, as two separate services. Choose both names now, because each service needs the other's address:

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

After it is created, open **Redirects/Rewrites > Add rule**: Source `/*`, Destination `/index.html`, Action **Rewrite**. Without it, reloading `/bookings` gives "Not Found".

**Already created the frontend as a Web Service instead?** That works too; it is what the `npm start` script and `frontend/server.js` are for. Use these settings: Language **Node**, Root Directory `frontend`, Build Command `npm install`, Start Command `npm start`, and the same three environment variables. `npm start` builds the app and serves it on Render's port; page reloads work without a rewrite rule. A Static Site is still the better choice: it is served from a CDN and never sleeps.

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

If the backend's address turned out different from `VITE_API_URL`, change it on the frontend and run **Manual Deploy > Clear build cache & deploy**.

`render.yaml` describes the same two services, if you prefer **New > Blueprint**.

The free backend sleeps after 15 idle minutes, so the first request after a pause can take about a minute; the app says so while it waits, and the WebSocket reconnects by itself. The `Keep demo awake` workflow pings the API every 10 minutes once you add a repository variable `API_HEALTH_URL` = `https://aksn-api.onrender.com/api/health` (Settings > Secrets and variables > Actions > Variables).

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
- **Real-time messages only say what changed**; browsers re-read the numbers through the REST API, so nothing shown can drift from the database.
- The API has **helmet**, a **rate limit**, a 10 kB body limit, and an error handler that never leaks database errors.

## Sample users and bookings

`backend/scripts/seed-users.js` creates sample users through the Supabase Auth admin API, then signs in as each one and books through `book_spot()`, so every capacity and time rule applies. It needs the project's **secret** key. Put it in your local `backend/.env` only; the API server never reads it.

```bash
# in backend/.env: SUPABASE_SECRET_KEY=...  SEED_USER_PASSWORD=...  (optional: SEED_USERS=50, SEED_BOOKINGS_PER_USER=3)
cd backend && npm run seed:users
```

Running it again skips users that already exist.

## Tests and CI

```bash
cd backend && npm test      # REST and WebSocket tests; also database tests if DATABASE_URL is set
cd backend && npm run lint
cd frontend && npm test
cd frontend && npm run lint
cd frontend && npm run build
```

- **Backend REST tests** use a fake Supabase, so they need no network.
- **WebSocket tests** start a real server with real sockets. They check that every browser gets availability updates, that only the owner gets their booking, that bad tokens are refused, and that other sites are blocked.
- **Database tests** create a throwaway Postgres database and apply the real migrations. They check row level security, the booking rules and the 50-simultaneous-bookings race. They need `DATABASE_URL` pointing at any Postgres 15+ server, **not** your Supabase project.
- **GitHub Actions** (`.github/workflows/ci.yml`) runs all of this on every push to `main` and on pull requests, with its own Postgres.

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| Frontend shows "Almost there" | `frontend/.env` is missing: `copy .env.example .env`, then restart `npm run dev` |
| "Could not reach the server" | Backend not running, wrong `VITE_API_URL`, or the site isn't in the backend's `CORS_ORIGIN` |
| Header stays on "Reconnecting…" | Same as above: the WebSocket uses `VITE_API_URL` and `CORS_ORIGIN` too |
| Backend exits with "Missing or invalid environment variables" | `backend/.env` is missing or has placeholder values |
| "Port 5000 is already in use" | Another backend is running; stop it or set `PORT` in `backend/.env` |
| `/api/health` shows `"database":"unreachable"` | Wrong `SUPABASE_URL` / key, or the Supabase project is paused (restore it in the Supabase dashboard) |
| Sign-up works but sign-in says email not confirmed | Click the link in the confirmation email, or turn off **Confirm email** while testing |
| Render frontend build stops with "Missing environment variables on Render" | Add the `VITE_` variables it names, then **Clear build cache & deploy** |
| Render: `npm error Missing script: "start"` | The frontend was created as a Web Service with an old version of the code. Redeploy the latest `main` (it has `npm start`), with Root Directory `frontend`; or create it as a Static Site |
| Map is grey or has no streets | The browser can't reach `tile.openstreetmap.org` (offline, or blocked by a network filter) |
| Reloading `/bookings` on Render shows "Not Found" | Add the `/*` → `/index.html` rewrite rule on the static site |
| `npm run seed:users` says SUPABASE_SECRET_KEY is missing | That script only runs on your machine; see [Sample users and bookings](#sample-users-and-bookings) |

## What I'd add next

- Admin screens for adding parking spaces
- Payments with a hold that expires if unpaid
- "Near me" search that sorts places by distance

## License

[MIT](LICENSE)
