// re:Invent planner — local server. Zero dependencies (Node 22+).
// Signs in to the AWS Events API with Builder ID (OAuth code + PKCE), syncs the
// session catalog and your schedule into ./data, and serves the web app.
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DATA = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(ROOT, 'data');
const PUBLIC = path.join(ROOT, 'public');
const VERSION = JSON.parse(await fs.readFile(path.join(ROOT, 'package.json'), 'utf8')).version;
// 8484 is used by the Claude Code MCP sign-in; the API reserves 8484–8489 for local apps.
const PORT = Number(process.env.PORT || 8485);
const EVENT_ID = process.env.EVENT_ID || 'reinvent2026';
const API = 'https://api.awsevents.com/v1';
const OAUTH = 'https://oauth.awsevents.com/oauth2';
const CLIENT_ID = '7vmom55m1qstvq8i71ph127bfq';
const REDIRECT_URI = `http://localhost:${PORT}/callback`;
// Hosted mode (Railway): listen publicly, require APP_PASSWORD (HTTP Basic Auth).
// Builder ID only redirects to localhost, so sign in locally and seed the hosted
// server with EVENTS_REFRESH_TOKEN (see CLAUDE.md "Hosting").
const HOST = process.env.HOST || (process.env.RAILWAY_ENVIRONMENT ? '0.0.0.0' : '127.0.0.1');
const HOSTED = !['127.0.0.1', 'localhost', '::1'].includes(HOST);
const APP_PASSWORD = process.env.APP_PASSWORD || '';
if (HOSTED && !APP_PASSWORD) { console.error('APP_PASSWORD must be set when listening on a public interface.'); process.exit(1); }

const FILES = {
  tokens: path.join(DATA, '.tokens.json'),
  catalog: path.join(DATA, 'catalog.json'),
  schedule: path.join(DATA, 'schedule.json'),
  event: path.join(DATA, 'event.json'),
  local: path.join(DATA, 'local.json'),
  maps: path.join(DATA, 'maps'), // venue map images: maps/<venue>/<timestamp>.<ext>
};

await fs.mkdir(DATA, { recursive: true });

// ---------- helpers ----------
const b64url = (buf) => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function readJSON(file, fallback = null) {
  try { return JSON.parse(await fs.readFile(file, 'utf8')); } catch { return fallback; }
}
async function writeJSON(file, value, mode) {
  const tmp = file + '.tmp';
  await fs.writeFile(tmp, JSON.stringify(value, null, 2), mode ? { mode } : undefined);
  await fs.rename(tmp, file);
}
function send(res, status, body, headers = {}) {
  const isStr = typeof body === 'string' || Buffer.isBuffer(body);
  res.writeHead(status, { 'content-type': isStr ? 'text/plain; charset=utf-8' : 'application/json', ...headers });
  res.end(isStr ? body : JSON.stringify(body));
}
async function readBody(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? JSON.parse(raw) : undefined;
}

// ---------- venue map images ----------
const IMG_EXT = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp', 'image/gif': '.gif' };
const MAX_IMG = 15 * 1024 * 1024;
async function readRaw(req, limit) {
  const chunks = []; let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > limit) throw Object.assign(new Error(`Image too large (max ${limit / 1024 / 1024} MB)`), { status: 413 });
    chunks.push(c);
  }
  return Buffer.concat(chunks);
}
async function listMaps() {
  const out = [];
  for (const venue of await fs.readdir(FILES.maps).catch(() => [])) {
    if (!/^[a-z0-9]+$/.test(venue)) continue;
    for (const file of (await fs.readdir(path.join(FILES.maps, venue)).catch(() => [])).sort()) {
      if (/^\d+\.(png|jpg|webp|gif)$/.test(file)) out.push({ venue, file, url: `/maps/${venue}/${file}` });
    }
  }
  return out;
}

// ---------- auth ----------
const pending = new Map(); // state -> verifier
let tokens = await readJSON(FILES.tokens);
// Seed from env on first boot; afterwards the refreshed tokens on the volume win.
if (!tokens && process.env.EVENTS_REFRESH_TOKEN) tokens = { refresh_token: process.env.EVENTS_REFRESH_TOKEN, expires_at: 0 };

// App password: a sign-in page sets a long-lived signed cookie (browsers forget Basic Auth quickly,
// and a Basic challenge on a stray request — e.g. iOS fetching apple-touch-icon — pops a prompt over
// the page). Basic Auth is still accepted, without a challenge, for scripts (npm run push/pull).
const sha = (v) => crypto.createHash('sha256').update(v).digest();
const passwordOk = (pass) => crypto.timingSafeEqual(sha(String(pass ?? '')), sha(APP_PASSWORD));
const AUTH_COOKIE = 'planner_auth', AUTH_DAYS = 120;
const cookieKey = sha('reinvent-planner-cookie:' + APP_PASSWORD); // changing APP_PASSWORD signs everyone out
const sign = (exp) => crypto.createHmac('sha256', cookieKey).update(String(exp)).digest('base64url');
function authCookie() {
  const exp = Date.now() + AUTH_DAYS * 86400000;
  return `${AUTH_COOKIE}=${exp}.${sign(exp)}; Path=/; Max-Age=${AUTH_DAYS * 86400}; HttpOnly; SameSite=Lax${HOSTED ? '; Secure' : ''}`;
}
function cookieExpiry(req) { // expiry time of a valid auth cookie, else 0
  const m = (req.headers.cookie || '').match(new RegExp(`(?:^|;\\s*)${AUTH_COOKIE}=(\\d+)\\.([\\w-]+)`));
  if (!m || +m[1] < Date.now()) return 0;
  const want = Buffer.from(sign(m[1])), got = Buffer.from(m[2]);
  return want.length === got.length && crypto.timingSafeEqual(want, got) ? +m[1] : 0;
}
function basicOk(req) {
  const m = (req.headers.authorization || '').match(/^Basic\s+(.+)$/i);
  if (!m) return false;
  const decoded = Buffer.from(m[1], 'base64').toString('utf8');
  return passwordOk(decoded.slice(decoded.indexOf(':') + 1)); // any username
}
// Open without a password: health check, sign-in, and static files that hold no personal data
// (the service worker, manifest and icons must load before/without a session).
const PUBLIC_PATHS = new Set(['/healthz', '/signin', '/sw.js', '/manifest.webmanifest', '/icon-512.png', '/apple-touch-icon.png', '/apple-touch-icon-precomposed.png', '/favicon.ico']);
const safeNext = (n) => (typeof n === 'string' && /^\/(?!\/)/.test(n) ? n : '/');
function signinPage(next, error) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Sign in · re:Invent Planner</title><meta name="theme-color" content="#7b1e2e"><link rel="apple-touch-icon" href="/apple-touch-icon.png">
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f3ebdd;color:#141110;font:16px/1.45 system-ui,-apple-system,sans-serif;padding:16px}
form{background:#fbf7ef;border:1px solid #ddd0ba;border-radius:12px;padding:24px;display:grid;gap:12px;width:min(340px,100%)}
h1{margin:0;font-size:20px}input,button{font:inherit;padding:10px 12px;border-radius:8px;border:1px solid #ddd0ba}
button{background:#7b1e2e;border-color:#7b1e2e;color:#fbf7ef;font-weight:600}.err{color:#b42318;margin:0}.muted{color:#5e544a;margin:0;font-size:13px}</style></head>
<body><form method="post" action="/signin"><h1>re:Invent Planner</h1>
${error ? '<p class="err">Wrong password — try again.</p>' : '<p class="muted">Enter the app password. You’ll stay signed in on this device.</p>'}
<input type="text" name="username" value="planner" autocomplete="username" hidden>
<input type="password" name="password" autocomplete="current-password" placeholder="Password" required autofocus>
<input type="hidden" name="next" value="${String(next).replace(/[&"<>]/g, (c) => `&#${c.charCodeAt(0)};`)}">
<button type="submit">Sign in</button></form></body></html>`;
}

async function tokenRequest(params) {
  const r = await fetch(`${OAUTH}/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: CLIENT_ID, ...params }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`token endpoint ${r.status}: ${j.error || ''} ${j.error_description || ''}`.trim());
  return j;
}
async function saveTokens(j) {
  tokens = {
    access_token: j.access_token,
    refresh_token: j.refresh_token || tokens?.refresh_token,
    expires_at: Date.now() + (j.expires_in || 3600) * 1000,
  };
  await writeJSON(FILES.tokens, tokens, 0o600);
}
async function refresh() {
  if (!tokens?.refresh_token) throw Object.assign(new Error('Not signed in'), { status: 401 });
  try {
    await saveTokens(await tokenRequest({ grant_type: 'refresh_token', refresh_token: tokens.refresh_token }));
  } catch (e) {
    tokens = null;
    await fs.rm(FILES.tokens, { force: true });
    throw Object.assign(new Error('Session expired — sign in again'), { status: 401 });
  }
}
async function accessToken() {
  if (!tokens) throw Object.assign(new Error('Not signed in'), { status: 401 });
  if (Date.now() > tokens.expires_at - 60_000) await refresh();
  return tokens.access_token;
}

// Calls the Events API; refreshes once on 401, honours Retry-After on 429.
async function api(method, p, body, { auth = true, retried = false } = {}) {
  const headers = { accept: 'application/json' };
  if (auth) headers.authorization = `Bearer ${await accessToken()}`;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const r = await fetch(API + p, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  if (r.status === 401 && auth && !retried) { await refresh(); return api(method, p, body, { auth, retried: true }); }
  if (r.status === 429) {
    const wait = Number(r.headers.get('retry-after') || 10);
    console.log(`  throttled, waiting ${wait}s`);
    await sleep(wait * 1000 + 250);
    return api(method, p, body, { auth, retried });
  }
  const text = await r.text();
  let data; try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!r.ok) throw Object.assign(new Error(data?.message || `${method} ${p} → ${r.status}`), { status: r.status, data });
  return data;
}

// ---------- sync ----------
let syncState = { running: false, progress: '', error: null };

async function syncSchedule() {
  const schedule = await api('GET', `/events/${EVENT_ID}/schedule`);
  await writeJSON(FILES.schedule, { syncedAt: new Date().toISOString(), schedule });
  return schedule;
}

async function syncAll() {
  if (syncState.running) return;
  syncState = { running: true, progress: 'Fetching event…', error: null };
  try {
    const event = await api('GET', `/events/${EVENT_ID}`);
    await writeJSON(FILES.event, event);
    const sessions = [];
    let nextToken, total, page = 0;
    do {
      const q = new URLSearchParams({ includeAbstracts: 'true' });
      if (nextToken) q.set('nextToken', nextToken);
      const r = await api('GET', `/events/${EVENT_ID}/sessions?${q}`);
      const items = r.items || r.sessions || [];
      sessions.push(...items);
      total = r.totalCount ?? total;
      nextToken = r.nextToken;
      page++;
      syncState.progress = `Catalog: ${sessions.length}${total ? ` / ${total}` : ''} sessions (page ${page})`;
    } while (nextToken);
    await writeJSON(FILES.catalog, { syncedAt: new Date().toISOString(), totalCount: total, sessions });
    syncState.progress = 'Fetching your schedule…';
    await syncSchedule();
    syncState = { running: false, progress: `Synced ${sessions.length} sessions`, error: null, at: new Date().toISOString() };
    console.log(`  ${syncState.progress}`);
  } catch (e) {
    console.error('  sync failed:', e.message);
    syncState = { running: false, progress: '', error: e.message };
  }
}

// ---------- static ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.webmanifest': 'application/manifest+json' };
async function serveStatic(res, urlPath) {
  const rel = urlPath === '/' ? 'index.html' : urlPath.slice(1);
  const file = path.normalize(path.join(PUBLIC, rel));
  if (!file.startsWith(PUBLIC)) return send(res, 403, 'Forbidden');
  try {
    let buf = await fs.readFile(file);
    // app.js carries the version it was served at, so the page can tell when the server has moved on.
    if (rel === 'app.js') buf = Buffer.from(buf.toString('utf8').replace('__APP_VERSION__', VERSION));
    send(res, 200, buf, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' });
  } catch { send(res, 404, 'Not found'); }
}

// ---------- routes ----------
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const p = url.pathname;
  try {
    if (p === '/healthz') return send(res, 200, 'ok');
    if (p === '/favicon.ico') return send(res, 404, 'Not found');
    if (p === '/apple-touch-icon-precomposed.png') return serveStatic(res, '/apple-touch-icon.png');
    if (APP_PASSWORD && p === '/signin') {
      if (req.method === 'POST') {
        const form = new URLSearchParams((await readRaw(req, 8192)).toString('utf8'));
        if (!passwordOk(form.get('password'))) {
          await sleep(600); // slow down guessing
          return send(res, 401, signinPage(safeNext(form.get('next')), true), { 'content-type': 'text/html; charset=utf-8' });
        }
        return send(res, 303, '', { location: safeNext(form.get('next')), 'set-cookie': authCookie() });
      }
      return send(res, 200, signinPage(safeNext(url.searchParams.get('next')), false), { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
    }
    if (APP_PASSWORD && !PUBLIC_PATHS.has(p)) {
      const exp = cookieExpiry(req);
      if (!exp && !basicOk(req)) {
        // Never send a Basic challenge (that's what pops the browser's password prompt).
        if (req.method === 'GET' && (req.headers.accept || '').includes('text/html')) {
          return send(res, 302, '', { location: `/signin?next=${encodeURIComponent(p + url.search)}` });
        }
        return send(res, 401, { message: 'Signed out — reload to sign in again', signin: true });
      }
      // Keep active devices signed in: renew the cookie when it's past the halfway point.
      if (exp - Date.now() < (AUTH_DAYS / 2) * 86400000) res.setHeader('set-cookie', authCookie());
    }
    if (HOSTED && (p === '/login' || p === '/callback')) {
      return send(res, 400, 'Builder ID sign-in only works on the local app (it redirects to localhost).\nSign in locally, then set EVENTS_REFRESH_TOKEN on the hosted server and restart it.');
    }
    if (p === '/login') {
      const verifier = b64url(crypto.randomBytes(48));
      const state = b64url(crypto.randomBytes(16));
      pending.set(state, verifier);
      const q = new URLSearchParams({
        response_type: 'code', client_id: CLIENT_ID, redirect_uri: REDIRECT_URI,
        scope: 'openid email events/access', identity_provider: 'AWSBuilderID',
        code_challenge: b64url(crypto.createHash('sha256').update(verifier).digest()),
        code_challenge_method: 'S256', state,
      });
      return send(res, 302, '', { location: `${OAUTH}/authorize?${q}` });
    }
    if (p === '/callback') {
      const state = url.searchParams.get('state');
      const verifier = pending.get(state);
      pending.delete(state);
      if (!verifier) return send(res, 400, 'Sign-in state mismatch. Go back to the app and try again.');
      if (url.searchParams.get('error')) return send(res, 400, `Sign-in failed: ${url.searchParams.get('error_description') || url.searchParams.get('error')}`);
      await saveTokens(await tokenRequest({ grant_type: 'authorization_code', code: url.searchParams.get('code'), redirect_uri: REDIRECT_URI, code_verifier: verifier }));
      syncAll(); // kick off first sync in the background
      return send(res, 302, '', { location: '/?signedin=1' });
    }

    if (p === '/api/status') {
      const cat = await readJSON(FILES.catalog);
      const sch = await readJSON(FILES.schedule);
      return send(res, 200, { version: VERSION, eventId: EVENT_ID, signedIn: !!tokens, sync: syncState, catalogSyncedAt: cat?.syncedAt, scheduleSyncedAt: sch?.syncedAt });
    }
    if (p === '/api/data') {
      const [catalog, schedule, event, local] = await Promise.all([
        readJSON(FILES.catalog, { sessions: [] }), readJSON(FILES.schedule, { schedule: {} }),
        readJSON(FILES.event, null), readJSON(FILES.local, {}),
      ]);
      return send(res, 200, { catalog, schedule, event, local, maps: await listMaps() });
    }
    // Venue map images (e.g. screenshots of the AWS Events app's floor maps).
    let vm = p.match(/^\/api\/maps\/([a-z0-9]+)$/);
    if (vm && req.method === 'POST') {
      const ext = IMG_EXT[(req.headers['content-type'] || '').split(';')[0].trim()];
      if (!ext) return send(res, 415, { message: 'Use a PNG, JPEG, WebP or GIF image (iPhone: screenshots are PNG; set Camera → Formats → Most Compatible for photos).' });
      const buf = await readRaw(req, MAX_IMG);
      await fs.mkdir(path.join(FILES.maps, vm[1]), { recursive: true });
      await fs.writeFile(path.join(FILES.maps, vm[1], `${Date.now()}${ext}`), buf);
      return send(res, 200, { maps: await listMaps() });
    }
    vm = p.match(/^\/api\/maps\/([a-z0-9]+)\/(\d+\.(?:png|jpg|webp|gif))$/);
    if (vm && req.method === 'DELETE') {
      await fs.rm(path.join(FILES.maps, vm[1], vm[2]), { force: true });
      return send(res, 200, { maps: await listMaps() });
    }
    vm = p.match(/^\/maps\/([a-z0-9]+)\/(\d+\.(png|jpg|webp|gif))$/);
    if (vm) {
      const buf = await fs.readFile(path.join(FILES.maps, vm[1], vm[2])).catch(() => null);
      if (!buf) return send(res, 404, 'Not found');
      return send(res, 200, buf, { 'content-type': MIME['.' + vm[3]], 'cache-control': 'private, max-age=31536000, immutable' });
    }
    if (p === '/api/sync' && req.method === 'POST') { syncAll(); return send(res, 202, { started: true }); }
    if (p === '/api/sync/schedule' && req.method === 'POST') return send(res, 200, await syncSchedule());
    if (p === '/api/local' && req.method === 'PUT') { await writeJSON(FILES.local, await readBody(req)); return send(res, 200, { ok: true }); }
    if (p === '/api/logout' && req.method === 'POST') {
      // Hosted copy shares the local app's refresh token — forget it there, don't revoke it.
      if (tokens?.refresh_token && !HOSTED) {
        await fetch(`${OAUTH}/revoke`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: CLIENT_ID, token: tokens.refresh_token }) }).catch(() => {});
      }
      tokens = null;
      await fs.rm(FILES.tokens, { force: true });
      return send(res, 200, { ok: true });
    }
    // Pass-through for schedule writes: favorites, reservations, personal-time.
    const m = p.match(/^\/api\/aws\/((?:favorites|reservations|personal-time)(?:\/[^/]+)?)$/);
    if (m && ['POST', 'PUT', 'DELETE'].includes(req.method)) {
      const body = req.method === 'DELETE' ? undefined : await readBody(req);
      const result = await api(req.method, `/events/${EVENT_ID}/${m[1]}`, body);
      const schedule = await syncSchedule().catch(() => null);
      return send(res, 200, { result, schedule });
    }
    if (p.startsWith('/api/')) return send(res, 404, { message: 'Unknown endpoint' });
    return serveStatic(res, p);
  } catch (e) {
    send(res, e.status || 500, { message: e.message, data: e.data });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`\n  re:Invent planner → http://${HOSTED ? HOST : 'localhost'}:${PORT}${HOSTED ? '  (hosted, password required)' : ''}\n  event: ${EVENT_ID}  signed in: ${!!tokens}\n`);
});
