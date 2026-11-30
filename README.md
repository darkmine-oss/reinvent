# re:Invent Planner

A small web app for planning your week at AWS re:Invent 2026 (Las Vegas, Nov 30 – Dec 4). It signs in to the AWS Events API with your AWS Builder ID, pulls the full session catalog and your schedule, and lays out each day with walking times between venues.

Not affiliated with or endorsed by AWS.

![Day view: stats, a map of the day's route along real walking paths, and the stops in order](docs/screenshots/map.png)

![Route timeline with walking gaps between sessions, free time for meetings, and starred sessions checked against the plan](docs/screenshots/day.png)

## Features
- **My days**: reservations, starred sessions, invites, your own meetings and blocks on one timeline per day. Shows walking time between venues, flags clashes and gaps that are too tight, and suggests free slots.
- **Catalog**: search and filter all sessions by day, venue, type, level, starred, booked, in your plan or attended. Includes a "fits my day" filter.
- **Book, star and cancel** sessions and add personal time straight to your official re:Invent schedule.
- **Plan walk-ups** ("+ Plan") for sessions you'll attend without a reservation, and mark sessions **"I attended"** as you go.
- **Add events**: meetings, meals and personal blocks, or import an `.ics` export from Google, Outlook or Apple Calendar.
- **Walking times** across the Strip venues, editable, with rideshare legs. A map of each day's route that follows real walking paths (footbridges included), from OpenStreetMap.
- **Venue maps**: a 🗺 Map button on every session opens the room, walking directions and the floor maps you've added for that venue (for example, screenshots from the AWS Events app).
- **Works offline**: once opened, the app loads instantly from your phone's cache and shows your last-synced plan with no signal. Add it to your home screen for an app-like icon.
- **Export** your plan as an `.ics` file.

## Run it locally
Requires Node 22+. There are no dependencies to install.

```sh
npm start          # http://localhost:8485
```

Click **Sign in with AWS Builder ID** (use the Builder ID you registered with). The first sign-in syncs the catalog and your schedule into `data/`. Then set your hotel and day hours in the **Walking times** tab.

Everything in `data/` (OAuth tokens, the catalog, your schedule and your own events) is gitignored and stays on your machine.

## Use it with Claude Code
`.mcp.json` configures the AWS Events MCP server, so Claude Code can read your schedule and book, star or add personal time for you. Run `/mcp` in Claude Code and sign in to `awsevents`. This is a separate sign-in from the app's. `CLAUDE.md` tells Claude how the data files are laid out.

## Host it (optional, Railway)
Hosting lets you use the planner from your phone during the week, with live booking and sync. Builder ID sign-in only works on `localhost`, so you sign in locally and give the hosted server your refresh token.

1. Sign in once in the local app (above).
2. `railway init`, then `railway up`.
3. In the Railway service:
   - Add a **volume** mounted at `/data`.
   - Set the variables `DATA_DIR=/data`, `APP_PASSWORD=<a long password>` and `EVENTS_REFRESH_TOKEN=<refresh_token from data/.tokens.json>`.
   - Generate a public domain.
4. Upload your own events and run the first sync:
   ```sh
   export REMOTE_URL=https://<your-app>.up.railway.app APP_PASSWORD=...
   npm run push
   ```
5. Open the URL and sign in with your `APP_PASSWORD`. You stay signed in on that device for months.

Once you're hosted, edit your plan in the hosted app. To change it from your laptop (or with Claude), run `npm run pull` first, edit `data/local.json`, then `npm run push`. Push replaces the hosted copy.

**Security:** the hosted server holds a token that can book and cancel sessions on your account, protected only by `APP_PASSWORD`. Use a long password and keep the URL to yourself. "Sign out" on the hosted copy forgets the token without revoking it. Signing out in the local app revokes it everywhere.

## License
Copyright (C) 2026 Tamara Vasey

This program is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version. It is distributed WITHOUT ANY WARRANTY; see [LICENSE](LICENSE) for details.

Map tiles and walking-route data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors. `public/routes.json` is derived from OpenStreetMap and is available under the [Open Database License](https://opendatacommons.org/licenses/odbl/).
