// Downloads local.json (meetings, picks, attended, settings…) from the hosted planner
// into data/local.json, keeping the previous file as data/local.json.bak.
// Usage: APP_PASSWORD=... node scripts/pull-local.mjs <url>   (or set REMOTE_URL)
import fs from 'node:fs/promises';
import { remote, backupLocal, LOCAL_FILE } from './remote.mjs';

const { base, call } = remote('pull-local.mjs');
try {
  const { local } = await call('GET', '/api/data');
  if (!local || typeof local !== 'object') throw new Error('server returned no local data');
  const backedUp = await backupLocal();
  await fs.mkdir(new URL('../data/', import.meta.url), { recursive: true });
  await fs.writeFile(LOCAL_FILE, JSON.stringify(local, null, 2));
  console.log(`Pulled local.json from ${base}: ${local.events?.length ?? 0} events, ${local.picks?.length ?? 0} picks, ${local.attended?.length ?? 0} attended${backedUp ? ' (previous copy in data/local.json.bak)' : ''}.`);
} catch (e) { console.error(e.message); process.exit(1); }
