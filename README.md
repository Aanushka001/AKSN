# AKSN – parking booking

Find and book car and bike parking by the hour, on a map, with live availability.

**Live app:** https://aksn-2.onrender.com
**Live API:** https://aksn.onrender.com ([health check](https://aksn.onrender.com/api/health))

The free Render plan sleeps when idle, so the first visit can take up to a minute.

| Light theme | Dark theme |
| --- | --- |
| ![Search page in the light theme with a map of car and bike parking](docs/screenshot-light.png) | ![Search page in the dark theme](docs/screenshot-dark.png) |

## Features

1. Search about 20,000 parking places in 100 Indian cities by city, area and time.
2. See results on a map: each pin shows free spots for cars and bikes.
3. Book a spot after seeing the price; no double-booking, even under load.
4. Live updates: when anyone books or cancels, everyone's counts change without a reload.
5. View and cancel your bookings, and edit your profile.
6. Sign up and sign in with email (Supabase Auth).
7. Light and dark themes.

## System architecture

![System architecture](docs/architecture.png)

1. **Frontend:** React app, hosted on Render at https://aksn-2.onrender.com.
2. **Backend:** Node.js + Express API, hosted on Render at https://aksn.onrender.com.
3. **Database:** Supabase Postgres with row level security.
4. **Login:** Supabase Auth. The browser signs in directly and sends its token to the API.
5. **Live updates:** a WebSocket on the backend (`/ws`) pushes booking changes to every open browser.
6. **Map:** Leaflet with OpenStreetMap.
7. **CI:** GitHub Actions runs the tests on every push.

## Database design

![Database design](docs/database.png)

- `parking_spaces`: places, with capacity and hourly rate for cars (`4w`) and bikes (`2w`).
- `bookings`: who booked which place, for which vehicle and time, price and status.
- `profiles`: each user's name and phone, created automatically on sign-up.

## Project structure

```
AKSN/
├── frontend/    React app: pages, components (map, search), styles
├── backend/     Express API, WebSocket, tests
├── supabase/    Database tables, functions and sample data
├── docs/        Diagrams and screenshots
├── .github/     CI workflow
└── render.yaml  Render settings
```

## APIs

Backend API (`https://aksn.onrender.com`). Routes marked 🔒 need you to be signed in.

| Method | Path | What it does |
| --- | --- | --- |
| GET | `/api/health` | Is the API and database up |
| GET | `/api/spaces/cities` | List of cities |
| GET | `/api/spaces?city=&q=&start=&end=&page=` | Search places with free spots |
| GET | `/api/spaces/:id` | One place |
| GET | `/api/bookings` 🔒 | My bookings |
| POST | `/api/bookings` 🔒 | Book: `{ spaceId, vehicleType, startsAt, endsAt }` |
| POST | `/api/bookings/:id/cancel` 🔒 | Cancel a booking |
| GET / PUT | `/api/me` 🔒 | My profile |
| WebSocket | `/ws` | Live booking updates |

The frontend also uses **Supabase Auth** (sign up, sign in, sign out) and **OpenStreetMap** (map tiles).

## Run it locally

You need Node.js 20 or later. Use two terminals.

```bash
cd backend
copy .env.example .env
npm install
npm run dev
```

```bash
cd frontend
copy .env.example .env
npm install
npm run dev
```

Open http://localhost:5173. On macOS or Linux, use `cp` instead of `copy`.

## Deploy on Render

| | Frontend | Backend |
| --- | --- | --- |
| Root Directory | `frontend` | `backend` |
| Build Command | `npm install` | `npm install` |
| Start Command | `npm start` | `npm start` |
| Environment | `VITE_API_URL=https://aksn.onrender.com`<br>`VITE_SUPABASE_URL`<br>`VITE_SUPABASE_ANON_KEY` | `SUPABASE_URL`<br>`SUPABASE_ANON_KEY`<br>`CORS_ORIGIN=https://aksn-2.onrender.com` |

The Supabase values are in the `.env.example` files.

## Tests

```bash
cd backend && npm test
cd frontend && npm test
```

## License

[MIT](LICENSE)
