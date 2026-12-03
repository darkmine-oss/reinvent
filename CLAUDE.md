# re:Invent Planner

Local web app + data for planning AWS re:Invent 2026 (Las Vegas, Nov 30 – Dec 4). Stay inside this folder.

## Run
`npm start` → http://localhost:8485 (Node 22+, no dependencies). Sign in with AWS Builder ID from the app.

## Data (all in `data/`, gitignored)
- `catalog.json` — raw ListSessions output `{ syncedAt, totalCount, sessions: [...] }`
- `schedule.json` — raw GetSchedule output `{ syncedAt, schedule }` (reservations, favorites, personal time, invites)
- `event.json` — GetEvent output
- `local.json` — app-owned. An open browser tab holds its own copy and overwrites the file on its next save, so after editing by hand, reload the app before changing anything in it:
  - `events`: `[{ id, title, start, end, kind, venue, location, notes, pushed? }]`. `start`/`end` are ISO UTC (`2026-12-01T01:00:00.000Z` = 5:00 pm PT on Nov 30). `kind` ∈ `meeting | meal | personal | calendar`. `venue` is a venue key (below); `location` is free text (room, level). `id` is any unique string. `pushed: true` means it was also added as re:Invent personal time.
  - `picks`: session IDs the user plans to attend without a reservation (walk-ups, full sessions); shown as "Going".
  - `attended`: session IDs the user marked "I attended" (offered only for sessions in the plan: booked, picks, invites).
  - `inviteTimes`: `{ sessionId: { start, end, note } }` (ISO UTC) — trims an invite to the part the user will attend.
  - `walking`: minute overrides keyed `a|b`, ordered as in `VENUES` in `public/app.js`. `rides`: pairs ridden rather than walked (see Walking model).
  - `settings`: `dayStart` / `dayEnd` (`"HH:MM"`, PT; defaults `08:00` / `18:30`), `homeVenue` (venue key of the user's hotel), `walkupLead` / `bookedLead` (arrive-early minutes; defaults 30 / 15).
- `maps/<venue>/<timestamp>.<ext>` — venue map images the user attached (🗺 Map button), served at `/maps/...`, listed in `/api/data` `maps`.
- `.tokens.json` — OAuth tokens (mode 600). Never print or commit.

All times are displayed in America/Los_Angeles. API fields are optional; `normSession` / `normSchedule` in `public/app.js` read them defensively.

## AWS Events MCP (`.mcp.json`, server `awsevents`)
Tools: ListEvents, GetEvent, ListSessions, GetSession, GetSchedule, ReserveSessions, CancelReservation, AssociateFavorites, DisassociateFavorite, Create/Update/DeletePersonalTime. Event ID: `reinvent2026`.
- Prefer reading `data/*.json` for catalog questions (it's the full catalog); use the MCP for live schedule state and writes.
- Reserve/favorite results are per-session: always confirm with GetSchedule afterwards. Ask before reserving or cancelling.
- Personal time: event-local `YYYY-MM-DDTHH:mm:00`, same day, 5-minute increments, description required.
- After writing via MCP, the app picks it up with "↻ Schedule".

## Offline (service worker, `public/sw.js`)
App shell, `routes.json`, `/api/data` + `/api/status`: network first, fall back to the saved copy after 2.5 s or offline (API responses get an `x-offline` header → header shows "Offline"). The app reloads once when an updated worker takes over. OSM tiles and `/maps/*`: cache first. Bump `VERSION` in `sw.js` to drop old shell/data caches.

## Map routes
`public/routes.json` holds walking paths between every venue pair, precomputed from OpenStreetMap by `node scripts/build-routes.mjs [osm.json]` (reads `VENUES`/`VENUE_POS` from `public/app.js`; `DOORS` adds extra entrances such as the Venetian Expo–Sphere footbridge). Re-run after changing venues or pins. Ride legs stay straight dashed lines.

## Walking model
Arrive early (`leadMins`): walk-up sessions (picks, unreservable or full) need 30 min before start, booked 15 min; invites, meals and your own events 0. It's added to each walk for hop status, fit checks, free blocks, hotel departure and meal placement.
Meal service windows (sessions titled Lunch/Breakfast/Dinner longer than 30 min) are flexible: never clashes; `planDay` fits a 30-min meal into the first free gap in the window.
Ride legs (Uber/taxi, not counted as walking): AREA15 always, plus `local.json` `rides` (default `["sphere|vanderpump"]`), ~15 min.
Venue keys: wynn, venetian, ti (Treasure Island), sphere, vanderpump (Soleia rooftop, ex-Cromwell), area15 (rideshare), forum (Caesars Forum), caesars (Palace), bellagio, cosmo, aria, mgm, mandalay. Defaults in `DEFAULT_WALK` (`public/app.js`); ~100 steps/min, ~75 m/min.

## First run (new user)
1. `npm start`, open http://localhost:8485, "Sign in with AWS Builder ID" — the first sign-in syncs the catalog and schedule into `data/`.
2. In Claude Code, run `/mcp` and sign in to `awsevents` (separate sign-in, callback port 8484).
3. Set hotel and day hours in the "Walking times" tab (or `settings` in `local.json`).

## Hosting (Railway)
`server.mjs` runs in hosted mode when `RAILWAY_ENVIRONMENT` is set (or `HOST` is non-loopback): listens on `0.0.0.0`, requires `APP_PASSWORD`, and disables `/login` (Builder ID only redirects to localhost).
- Password: `/signin` sets a signed `planner_auth` cookie (120 days, renewed on use; changing `APP_PASSWORD` signs everyone out). Never send a `WWW-Authenticate` challenge — it pops the browser's prompt over the page. Basic Auth is still accepted (no challenge) for scripts. Open paths: `/healthz`, `/signin`, `/sw.js`, manifest, icons.
- Railway vars: `APP_PASSWORD`, `DATA_DIR=/data` (volume mounted at `/data`), `EVENTS_REFRESH_TOKEN` (from local `data/.tokens.json`; seeds the volume on first boot, then the volume copy wins).
- `data/` is never uploaded (`.gitignore`, `.railwayignore`). Set `REMOTE_URL` and `APP_PASSWORD` in the environment for the scripts below (or pass the URL as the first argument).
- **Editing the plan when a hosted copy is in use:** the hosted `local.json` is the source of truth (the user edits it from their phone). Always `npm run pull` first (saves the previous file as `data/local.json.bak`), edit `data/local.json`, then `npm run push`. Push replaces the hosted copy wholesale — never push without pulling first. Push starts a full sync only if the server has never synced.
- Hosted "Sign out" forgets the token without revoking it (it's shared with the local app). Signing out locally revokes it for both.
- Once hosted, treat the Railway copy's `local.json` as the source of truth; `npm run push` overwrites it.
