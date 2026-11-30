// Uploads data/local.json (meetings, picks, walking overrides, settings) to the hosted
// planner and starts a full catalog + schedule sync there.
// Usage: APP_PASSWORD=... node scripts/push-local.mjs https://your-app.up.railway.app
import fs from 'node:fs/promises';
const base = (process.argv[2] || process.env.REMOTE_URL || '').replace(/\/$/, '');
if (!base || !process.env.APP_PASSWORD) { console.error('Usage: APP_PASSWORD=... node scripts/push-local.mjs <url>'); process.exit(1); }
const auth = { authorization: 'Basic ' + Buffer.from(':' + process.env.APP_PASSWORD).toString('base64') };
const local = await fs.readFile(new URL('../data/local.json', import.meta.url), 'utf8');
const put = await fetch(`${base}/api/local`, { method: 'PUT', headers: { ...auth, 'content-type': 'application/json' }, body: local });
if (!put.ok) { console.error(`PUT /api/local → ${put.status} ${await put.text()}`); process.exit(1); }
const status = await (await fetch(`${base}/api/status`, { headers: auth })).json();
if (!status.signedIn) { console.error('Uploaded local.json, but the server has no token — set EVENTS_REFRESH_TOKEN and redeploy.'); process.exit(1); }
const sync = await fetch(`${base}/api/sync`, { method: 'POST', headers: auth });
console.log(`Uploaded local.json; sync ${sync.ok ? 'started' : `failed (${sync.status})`}. Watch progress in the app header.`);
