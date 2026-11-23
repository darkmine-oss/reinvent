# re:Invent Planner

Local web app + data for planning AWS re:Invent 2026 (Las Vegas, Nov 30 – Dec 4). Stay inside this folder.

## Run
`npm start` → http://localhost:8485 (Node 22+, no dependencies). Sign in with AWS Builder ID from the app.

## Data (all in `data/`, gitignored)
- `catalog.json` — raw ListSessions output `{ syncedAt, totalCount, sessions: [...] }`
- `schedule.json` — raw GetSchedule output `{ syncedAt, schedule }` (reservations, favorites, personal time, invites)
- `event.json` — GetEvent output
- `local.json` — app-owned: `events` (meetings / calendar imports / personal blocks, ISO UTC times, `venue` key), `walking` (minute overrides keyed `a|b` in the VENUES order from `public/app.js`), `settings` (`dayStart`, `dayEnd`, `homeVenue`), `picks` (session IDs the user plans to attend without a reservation — walk-ups and full sessions; shown as "Going")
- `.tokens.json` — OAuth tokens (mode 600). Never print or commit.

All times are displayed in America/Los_Angeles. API fields are optional; `normSession` / `normSchedule` in `public/app.js` read them defensively.

## AWS Events MCP (`.mcp.json`, server `awsevents`)
Tools: ListEvents, GetEvent, ListSessions, GetSession, GetSchedule, ReserveSessions, CancelReservation, AssociateFavorites, DisassociateFavorite, Create/Update/DeletePersonalTime. Event ID: `reinvent2026`.
- Prefer reading `data/*.json` for catalog questions (it's the full catalog); use the MCP for live schedule state and writes.
- Reserve/favorite results are per-session: always confirm with GetSchedule afterwards. Ask before reserving or cancelling.
- Personal time: event-local `YYYY-MM-DDTHH:mm:00`, same day, 5-minute increments, description required.
- After writing via MCP, the app picks it up with "↻ Schedule".

## Walking model
Ride legs (Uber/taxi, not counted as walking): AREA15 always, plus `local.json` `rides` (default `["sphere|vanderpump"]`), ~15 min.
Venue keys: wynn, venetian, sphere, vanderpump (Soleia rooftop, ex-Cromwell), area15 (rideshare), forum (Caesars Forum), caesars (Palace), bellagio, cosmo, aria, mgm, mandalay. Defaults in `DEFAULT_WALK` (`public/app.js`); ~100 steps/min, ~75 m/min.
