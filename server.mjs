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

// ---------- auth ----------
const pending = new Map(); // state -> verifier
let tokens = await readJSON(FILES.tokens);
// Seed from env on first boot; afterwards the refreshed tokens on the volume win.
if (!tokens && process.env.EVENTS_REFRESH_TOKEN) tokens = { refresh_token: process.env.EVENTS_REFRESH_TOKEN, expires_at: 0 };

const sha = (v) => crypto.createHash('sha256').update(v).digest();
function authorized(req) {
  const m = (req.headers.authorization || '').match(/^Basic\s+(.+)$/i);
  if (!m) return false;
  const decoded = Buffer.from(m[1], 'base64').toString('utf8');
  const pass = decoded.slice(decoded.indexOf(':') + 1); // any username
  return crypto.timingSafeEqual(sha(pass), sha(APP_PASSWORD));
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
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json' };
async function serveStatic(res, urlPath) {
  const rel = urlPath === '/' ? 'index.html' : urlPath.slice(1);
  const file = path.normalize(path.join(PUBLIC, rel));
  if (!file.startsWith(PUBLIC)) return send(res, 403, 'Forbidden');
  try {
    const buf = await fs.readFile(file);
    send(res, 200, buf, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' });
  } catch { send(res, 404, 'Not found'); }
}

// ---------- routes ----------
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const p = url.pathname;
  try {
    if (p === '/healthz') return send(res, 200, 'ok');
    if (APP_PASSWORD && !authorized(req)) return send(res, 401, 'Password required', { 'www-authenticate': 'Basic realm="re:Invent Planner", charset="UTF-8"' });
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
      return send(res, 200, { eventId: EVENT_ID, signedIn: !!tokens, sync: syncState, catalogSyncedAt: cat?.syncedAt, scheduleSyncedAt: sch?.syncedAt });
    }
    if (p === '/api/data') {
      const [catalog, schedule, event, local] = await Promise.all([
        readJSON(FILES.catalog, { sessions: [] }), readJSON(FILES.schedule, { schedule: {} }),
        readJSON(FILES.event, null), readJSON(FILES.local, {}),
      ]);
      return send(res, 200, { catalog, schedule, event, local });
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
