// Uploads data/local.json (meetings, picks, attended, settings…) to the hosted planner,
// replacing its copy. Run `npm run pull` first if you've used the hosted app since.
// Starts a full catalog + schedule sync only if the server has never synced.
// Usage: APP_PASSWORD=... node scripts/push-local.mjs <url>   (or set REMOTE_URL)
import fs from 'node:fs/promises';
import { remote, LOCAL_FILE } from './remote.mjs';

const { base, call } = remote('push-local.mjs');
try {
  await call('PUT', '/api/local', await fs.readFile(LOCAL_FILE, 'utf8'));
  const status = await call('GET', '/api/status');
  if (!status.signedIn) { console.error('Uploaded local.json, but the server has no token — set EVENTS_REFRESH_TOKEN and redeploy.'); process.exit(1); }
  if (!status.catalogSyncedAt) {
    await call('POST', '/api/sync');
    console.log(`Uploaded local.json to ${base}; first sync started — watch progress in the app header.`);
  } else console.log(`Uploaded local.json to ${base}.`);
} catch (e) { console.error(e.message); process.exit(1); }
