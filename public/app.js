// re:Invent Planner — client. All times are shown in Las Vegas time.
const TZ = 'America/Los_Angeles';

// ---------------- venues & walking ----------------
// Door-to-door walking estimates in minutes (including casino-floor walking).
// Edit them in the "Walking times" tab; overrides are saved to data/local.json.
const VENUES = [
  { key: 'wynn', label: 'Wynn / Encore', re: /wynn|encore/i },
  { key: 'venetian', label: 'Venetian / Palazzo', re: /venetian|palazzo|sands\s*expo/i },
  { key: 'ti', label: 'Treasure Island', re: /treasure\s*island|\bTI\b/ },
  { key: 'sphere', label: 'Sphere', re: /\bsphere\b/i },
  { key: 'vanderpump', label: 'Vanderpump Hotel (Soleia)', re: /soleia|vanderpump|cromwell/i },
  { key: 'area15', label: 'AREA15 (ride)', re: /area\s*15/i },
  { key: 'forum', label: 'Caesars Forum', re: /caesars\s*forum|\bforum\b/i },
  { key: 'caesars', label: 'Caesars Palace', re: /caesars\s*palace|\bcaesars\b/i },
  { key: 'bellagio', label: 'Bellagio', re: /bellagio/i },
  { key: 'cosmo', label: 'Cosmopolitan', re: /cosmopolitan|\bcosmo\b/i },
  { key: 'aria', label: 'ARIA', re: /\baria\b/i },
  { key: 'mgm', label: 'MGM Grand', re: /\bmgm\b/i },
  { key: 'mandalay', label: 'Mandalay Bay', re: /mandalay/i },
];
const VENUE_LABEL = Object.fromEntries(VENUES.map((v) => [v.key, v.label]));
const DEFAULT_WALK = {
  'venetian|venetian': 10, 'wynn|wynn': 5, 'forum|forum': 5, 'caesars|caesars': 8, 'bellagio|bellagio': 5,
  'cosmo|cosmo': 5, 'aria|aria': 5, 'mgm|mgm': 8, 'mandalay|mandalay': 10,
  'venetian|wynn': 15, 'venetian|forum': 15, 'venetian|caesars': 15, 'venetian|bellagio': 25, 'venetian|cosmo': 30,
  'venetian|aria': 35, 'venetian|mgm': 45, 'venetian|mandalay': 60,
  'wynn|forum': 25, 'wynn|caesars': 25, 'wynn|bellagio': 35, 'wynn|cosmo': 40, 'wynn|aria': 45, 'wynn|mgm': 55, 'wynn|mandalay': 70,
  'forum|caesars': 8, 'forum|bellagio': 15, 'forum|cosmo': 20, 'forum|aria': 25, 'forum|mgm': 35, 'forum|mandalay': 50,
  'caesars|bellagio': 10, 'caesars|cosmo': 15, 'caesars|aria': 20, 'caesars|mgm': 30, 'caesars|mandalay': 45,
  'bellagio|cosmo': 8, 'bellagio|aria': 10, 'bellagio|mgm': 25, 'bellagio|mandalay': 35,
  'cosmo|aria': 5, 'cosmo|mgm': 20, 'cosmo|mandalay': 30,
  'aria|mgm': 20, 'aria|mandalay': 25, 'mgm|mandalay': 25,
  // Sphere connects to the Venetian by footbridge; AREA15 is off-Strip, so these are rideshare times incl. waiting.
  'sphere|sphere': 5, 'wynn|sphere': 20, 'venetian|sphere': 10, 'sphere|forum': 25, 'sphere|caesars': 25, 'sphere|bellagio': 35,
  'sphere|cosmo': 40, 'sphere|aria': 45, 'sphere|mgm': 55, 'sphere|mandalay': 70, 'area15|area15': 5,
  'wynn|area15': 20, 'venetian|area15': 20, 'sphere|area15': 20, 'area15|forum': 25, 'area15|caesars': 25, 'area15|bellagio': 25,
  'area15|cosmo': 25, 'area15|aria': 25, 'area15|mgm': 25, 'area15|mandalay': 25,
  // Vanderpump Hotel (ex-Cromwell, Soleia rooftop) — Flamingo Rd & the Strip, across from Caesars Palace.
  'vanderpump|vanderpump': 5, 'wynn|vanderpump': 25, 'venetian|vanderpump': 15, 'sphere|vanderpump': 25, 'vanderpump|forum': 8,
  'vanderpump|caesars': 5, 'vanderpump|bellagio': 8, 'vanderpump|cosmo': 12, 'vanderpump|aria': 15, 'vanderpump|mgm': 25,
  'vanderpump|mandalay': 40, 'vanderpump|area15': 25,
  // Treasure Island — Spring Mountain Rd & the Strip, footbridge to the Venetian.
  'ti|ti': 5, 'wynn|ti': 15, 'venetian|ti': 10, 'ti|sphere': 15, 'ti|vanderpump': 20, 'ti|forum': 15, 'ti|caesars': 18,
  'ti|bellagio': 25, 'ti|cosmo': 28, 'ti|aria': 32, 'ti|mgm': 45, 'ti|mandalay': 60, 'ti|area15': 15,
};
const STEPS_PER_MIN = 100;
const KM_PER_MIN = 0.075;

function venueKey(str) {
  if (!str) return '';
  return VENUES.find((v) => v.re.test(str))?.key || '';
}
// Legs you'll ride (Uber/taxi) rather than walk: AREA15 always, plus pairs saved in local.json `rides`.
const DEFAULT_RIDES = ['sphere|vanderpump'];
function isRide(a, b) {
  if (!a || !b || a === b) return false;
  if (a === 'area15' || b === 'area15') return true;
  return (state.local.rides ?? DEFAULT_RIDES).some((r) => r === `${a}|${b}` || r === `${b}|${a}`);
}
function walkMins(a, b) {
  if (isRide(a, b) && a !== 'area15' && b !== 'area15') return 15; // Strip ride: ~5m pickup wait + ~10m drive

  if (!a || !b) return null;
  const k = VENUES.findIndex((v) => v.key === a) <= VENUES.findIndex((v) => v.key === b) ? `${a}|${b}` : `${b}|${a}`;
  return state.local.walking?.[k] ?? DEFAULT_WALK[k] ?? null;
}

// ---------------- time ----------------
const fmtTime = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' });
const fmtDay = new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'short', month: 'short', day: 'numeric' });
const fmtParts = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });

function partsIn(epoch, tz = TZ) {
  const f = tz === TZ ? fmtParts : new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  return Object.fromEntries(f.formatToParts(new Date(epoch)).map((x) => [x.type, x.value]));
}
function wallToEpoch(y, mo, d, h = 0, mi = 0, s = 0, tz = TZ) {
  const guess = Date.UTC(y, mo - 1, d, h, mi, s);
  const off = (t) => { const p = partsIn(t, tz); return Date.UTC(+p.year, p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - t; };
  let t = guess - off(guess);
  t = guess - off(t);
  return t;
}
function parseTime(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return v < 1e12 ? v * 1000 : v;
  const str = String(v).trim();
  if (/^\d+$/.test(str)) return parseTime(Number(str));
  if (/(Z|[+-]\d\d:?\d\d)$/.test(str)) { const t = Date.parse(str); return Number.isNaN(t) ? null : t; }
  const m = str.match(/^(\d{4})-(\d\d)-(\d\d)(?:[T ](\d\d):(\d\d)(?::(\d\d))?)?/);
  if (m) return wallToEpoch(+m[1], +m[2], +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
  const t = Date.parse(str);
  return Number.isNaN(t) ? null : t;
}
const dayKey = (t) => { const p = partsIn(t); return `${p.year}-${p.month}-${p.day}`; };
const hm = (t) => { const p = partsIn(t); return `${p.hour}:${p.minute}`; };
const localWall = (t) => { const p = partsIn(t); return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:00`; };
const fromDayHM = (day, hhmm) => { const [y, m, d] = day.split('-').map(Number); const [h, mi] = hhmm.split(':').map(Number); return wallToEpoch(y, m, d, h, mi); };
const mins = (ms) => Math.round(ms / 60000);
const durLabel = (m) => (m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}` : `${m}m`);

// ---------------- normalization (API fields are all optional) ----------------
const txt = (v) => (v == null ? '' : Array.isArray(v) ? v.map(txt).filter(Boolean).join(', ')
  : typeof v === 'object' ? txt(v.name ?? v.label ?? v.value ?? v.title ?? v.displayName ?? '') : String(v));
function pick(o, ...keys) {
  for (const k of keys) {
    const v = k.split('.').reduce((a, kk) => (a == null ? a : a[kk]), o);
    if (v != null && v !== '') return v;
  }
  return undefined;
}
function normSession(raw) {
  const r = raw?.session && typeof raw.session === 'object' ? { ...raw, ...raw.session } : raw;
  const st = r.sessionTime;
  const stStart = st?.date ? parseTime(`${st.date}T${st.time || '00:00'}:00`) : null;
  const start = stStart ?? parseTime(pick(r, 'startDateTime', 'startTime', 'start', 'startsAt', 'times.0.startDateTime', 'times.0.startTime', 'schedule.start'));
  const end = (stStart && st.length ? stStart + Number(st.length) * 60000 : null) ?? parseTime(pick(r, 'endDateTime', 'endTime', 'end', 'endsAt', 'times.0.endDateTime', 'times.0.endTime', 'schedule.end'));
  const venue = txt(pick(r, 'venue', 'venueName', 'location.venue', 'location.venueName', 'times.0.venue', 'times.0.venueName', 'location'));
  const room = txt(pick(r, 'room', 'roomName', 'location.room', 'location.roomName', 'times.0.room', 'times.0.roomName'));
  return {
    id: String(pick(r, 'sessionId', 'id') ?? ''),
    title: txt(pick(r, 'title', 'name')) || '(untitled)',
    code: txt(pick(r, 'sessionCode', 'code', 'shortCode', 'abbreviation')),
    raw: r,
    abstract: txt(pick(r, 'abstract', 'description')),
    type: txt(pick(r, 'sessionType', 'type', 'format')),
    level: txt(pick(r, 'level', 'sessionLevel')),
    tracks: txt(pick(r, 'tracks', 'track')),
    topics: txt(pick(r, 'topics', 'areasOfInterest')),
    services: txt(pick(r, 'services', 'awsServices')),
    speakers: txt(pick(r, 'speakers', 'speakerNames', 'participants')),
    start, end,
    allDay: !!pick(r, 'isAllDaySession', 'allDay', 'isAllDay'),
    venue, room, venueKey: venueKey(venue) || venueKey(room),
    reservable: pick(r, 'reservable', 'isReservable', 'canReserve'),
    availability: SEAT_LABEL[pick(r, 'seatAvailability')] ?? txt(pick(r, 'availability', 'capacity', 'capacityStatus', 'seatAvailability', 'reservationStatus', 'fullness')),
  };
}
const SEAT_LABEL = { unavailable: 'no seats', available: 'seats available', limited: 'limited seats', veryLimited: 'very limited seats' };
function normPersonal(raw) {
  const location = txt(pick(raw, 'location'));
  return {
    id: String(pick(raw, 'personalTimeId', 'id') ?? ''),
    title: txt(pick(raw, 'title', 'name')) || 'Personal time',
    notes: txt(pick(raw, 'description')),
    start: parseTime(pick(raw, 'startDateTime', 'startTime', 'start')),
    end: parseTime(pick(raw, 'endDateTime', 'endTime', 'end')),
    location, venueKey: venueKey(location),
  };
}
function normSchedule(raw) {
  const out = { reserved: new Set(), favorites: new Set(), invited: [], personal: [], extra: [] };
  const visit = (obj, depth) => {
    if (!obj || typeof obj !== 'object' || depth > 3) return;
    for (const [k, v] of Object.entries(obj)) {
      const key = k.toLowerCase();
      const bucket = key.includes('reserv') ? 'reserved' : key.includes('favo') ? 'favorites'
        : key.includes('personal') ? 'personal' : key.includes('invit') ? 'invited' : null;
      if (Array.isArray(v) && bucket) {
        for (const it of v) {
          if (bucket === 'personal') out.personal.push(normPersonal(it));
          else if (bucket === 'invited') out.invited.push(normSession(it));
          else {
            const id = typeof it === 'string' ? it : pick(it, 'sessionId', 'id', 'session.sessionId');
            if (id) out[bucket].add(String(id));
            if (it && typeof it === 'object' && pick(it, 'title', 'session.title')) out.extra.push(normSession(it));
          }
        }
      } else if (v && typeof v === 'object' && !Array.isArray(v)) visit(v, depth + 1);
    }
  };
  visit(raw, 0);
  return out;
}

// ---------------- state ----------------
const APP_VERSION = '__APP_VERSION__'; // filled in by server.mjs from package.json
const state = {
  status: null, event: null,
  sessions: [], byId: new Map(),
  sched: normSchedule({}),
  local: { events: [], walking: {}, settings: {} },
  view: 'day', day: null,
  catalogQuery: { q: '', day: '', time: '', venue: '', type: '', level: '', only: '', fits: false, limit: 100 },
  icsPreview: null, editing: null,
};

async function api(method, url, body) {
  let r;
  try {
    r = await fetch(url, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  } catch {
    throw new Error(navigator.onLine === false ? 'You’re offline — try again when you have signal' : 'Couldn’t reach the server');
  }
  if (method === 'GET' && (url === '/api/data' || url === '/api/status')) state.offline = !!r.headers.get('x-offline');
  const j = await r.json().catch(() => ({}));
  // Hosted copy: the session cookie expired or was cleared — go to the sign-in page.
  if (r.status === 401 && j.signin) { location.href = `/signin?next=${encodeURIComponent(location.pathname + location.hash)}`; await new Promise(() => {}); }
  if (!r.ok) throw Object.assign(new Error(j.message || `Request failed (${r.status})`), { status: r.status, data: j });
  return j;
}
let ROUTES = {};
const routesReady = fetch('routes.json').then((r) => (r.ok ? r.json() : {})).then((j) => { ROUTES = j.routes || {}; }).catch(() => {});
function routePath(a, b) {
  if (ROUTES[`${a}|${b}`]) return ROUTES[`${a}|${b}`];
  const r = ROUTES[`${b}|${a}`];
  return r && { m: r.m, path: [...r.path].reverse() };
}
async function loadData() {
  const d = await api('GET', '/api/data');
  state.event = d.event?.event ?? d.event;
  state.sessions = (d.catalog?.sessions || []).map(normSession).filter((s) => s.id);
  state.byId = new Map(state.sessions.map((s) => [s.id, s]));
  applySchedule(d.schedule?.schedule || {});
  state.local = { events: [], walking: {}, settings: {}, ...d.local };
  state.maps = d.maps || [];
}
function applySchedule(raw) {
  state.sched = normSchedule(raw);
  for (const s of state.sched.extra) if (s.id && !state.byId.has(s.id)) { state.byId.set(s.id, s); state.sessions.push(s); }
}
async function saveLocal() { await api('PUT', '/api/local', state.local); }
async function loadStatus() { state.status = await api('GET', '/api/status'); }

// ---------------- derived: days, items, plan ----------------
function eventDays() {
  const start = parseTime(state.event?.startDate) ?? parseTime('2026-11-30T08:00:00');
  const end = parseTime(state.event?.endDate) ?? parseTime('2026-12-04T20:00:00');
  const days = new Set();
  for (let t = start; t <= end + 1; t += 86400000) days.add(dayKey(t));
  days.add(dayKey(end));
  for (const it of allItems()) if (it.start) days.add(dayKey(it.start));
  return [...days].sort();
}

function allItems() {
  const items = [];
  const seen = new Set();
  for (const id of state.sched.reserved) {
    const s = state.byId.get(id);
    if (s) { items.push({ ...sessItem(s), kind: 'booked' }); seen.add(id); }
  }
  for (const s of state.sched.invited) {
    // Pickup windows (e.g. a 6h wristband pickup) aren't commitments — list them with the all-day items.
    const window = /pick\s*-?up/i.test(s.title) && s.end - s.start >= 3 * 3600000;
    // local.json inviteTimes[sessionId] = { start, end, note } trims an invite to the part you'll attend.
    const o = state.local.inviteTimes?.[s.id];
    const t = o ? { start: parseTime(o.start) ?? s.start, end: parseTime(o.end) ?? s.end } : {};
    items.push({ ...sessItem(s), ...t, kind: 'invited', allDay: !o && (s.allDay || window), title: window && !o ? `${s.title} (${fmtTime.format(s.start)}–${fmtTime.format(s.end)})` : s.title, ...(o?.note ? { notes: o.note } : {}) });
    seen.add(s.id);
  }
  for (const id of state.local.picks || []) {
    if (seen.has(id)) continue;
    const s = state.byId.get(id);
    if (s) { items.push({ ...sessItem(s), kind: 'going' }); seen.add(id); }
  }
  for (const id of state.sched.favorites) {
    if (seen.has(id)) continue;
    const s = state.byId.get(id);
    if (s) items.push({ ...sessItem(s), kind: 'starred' });
  }
  const localKeys = new Set(state.local.events.map((e) => `${e.title}|${parseTime(e.start)}`));
  for (const p of state.sched.personal) {
    if (localKeys.has(`${p.title}|${p.start}`)) continue; // pushed from here; show the local copy
    items.push({ key: `p:${p.id}`, kind: 'personal', title: p.title, start: p.start, end: p.end, venueKey: p.venueKey, where: p.location, notes: p.notes, personalId: p.id });
  }
  for (const e of state.local.events) {
    const vk = e.venue || venueKey(e.location);
    items.push({ key: `l:${e.id}`, kind: e.kind || 'meeting', title: e.title, start: parseTime(e.start), end: parseTime(e.end), venueKey: vk, where: [VENUE_LABEL[vk], e.location].filter(Boolean).join(' · '), notes: e.notes, localId: e.id, pushed: e.pushed });
  }
  return items.filter((i) => i.start);
}
function sessItem(s) {
  return { key: `s:${s.id}`, sessionId: s.id, title: s.title, code: s.code, start: s.start, end: s.end || s.start, venueKey: s.venueKey, where: [s.venue, s.room].filter(Boolean).join(' · '), type: s.type, allDay: s.allDay, reservable: s.reservable, availability: s.availability };
}
// Star, book/cancel (only when seats exist), and the local "in plan" toggle for walk-ups and full sessions.
function sessionButtons(id, { star = true } = {}) {
  const s = state.byId.get(id) || {};
  const fav = state.sched.favorites.has(id), res = state.sched.reserved.has(id);
  const going = (state.local.picks || []).includes(id);
  const b = [];
  if (star) b.push(`<button class="icon star ${fav ? 'on' : ''}" data-act="fav" data-id="${esc(id)}" title="${fav ? 'Unstar' : 'Star'}">${fav ? '★' : '☆'}</button>`);
  if (res) return [...b, `<button class="booked-btn on" data-act="cancel" data-id="${esc(id)}" title="Cancel reservation">Booked ✓</button>`].join('');
  if (s.reservable && s.availability !== 'no seats') b.push(`<button data-act="reserve" data-id="${esc(id)}">Book${s.availability ? ` · ${esc(s.availability)}` : ''}</button>`);
  b.push(`<button class="${going ? 'going-btn on' : 'going-btn'}" data-act="pick" data-id="${esc(id)}" title="Add to your route without booking (walk-up / standby)">${going ? '✓ In plan' : '+ Plan'}</button>`);
  if (!s.reservable) b.push('<span class="chip">walk-up</span>');
  else if (s.availability === 'no seats') b.push('<span class="chip warn">full · walk-up line</span>');
  return b.join('');
}

// Meal service windows (e.g. "Lunch" 11:00–1:00 for all attendees) are when food is served, not a
// two-hour commitment: they never count as clashes, and planDay fits a 30-minute meal into the first
// free gap in the window, eaten wherever you already are.
const MEAL_MINS = 30;
const isMealWindow = (i) => !!i.sessionId && /^(breakfast|lunch|dinner)\b/i.test(i.title || '') && i.end - i.start > MEAL_MINS * 60000;
const isCommitted = (i) => i.kind !== 'starred' && !i.allDay && !isMealWindow(i);
// "I attended" — local.json attended: [sessionId]. Offered once the session has started.
const isAttended = (id) => (state.local.attended || []).includes(id);
// "↻ Repeats": other runs of the same session (same code without the -R/-R1 suffix) — for when you turn
// up and it's full, or you're late. Works for any session, starred or not.
function runsOf(s) {
  const b = baseCode(s?.code);
  return b ? state.sessions.filter((o) => o.code && baseCode(o.code) === b) : [];
}
function repeatsBtn(id) {
  const s = state.byId.get(id);
  const n = s ? runsOf(s).filter((o) => o.id !== id).length : 0;
  return n ? `<button data-act="repeats" data-id="${esc(id)}" title="Other times this session runs">↻ Repeats (${n})</button>` : '';
}
// "🗺 Map": venue floor maps (your uploaded images + known links) and walking directions.
function mapBtn(vk, where) {
  if (!vk || !VENUE_LABEL[vk]) return '';
  const n = (state.maps || []).filter((m) => m.venue === vk).length;
  return `<button data-act="venue-map" data-venue="${vk}" data-where="${esc(where || '')}" title="Venue map and directions">🗺 Map${n ? ` <span class="muted">${n}</span>` : ''}</button>`;
}
function attendBtn(id, start) {
  const on = isAttended(id);
  // Only for sessions in your plan (booked, + Plan, invited); keep it on anything already marked so it can be undone.
  const inPlan = state.sched.reserved.has(id) || (state.local.picks || []).includes(id) || state.sched.invited.some((x) => x.id === id);
  if (!on && !inPlan) return '';
  if (!on && start && start > Date.now()) return '';
  return `<button class="${on ? 'attended-btn on' : 'attended-btn'}" data-act="attended" data-id="${esc(id)}" title="${on ? 'Unmark as attended' : 'Mark that you went to this session'}">${on ? '✓ Attended' : 'I attended'}</button>`;
}
// Arrive-early time: walk-up sessions need you in line ~30 min before start to be sure of a seat,
// booked ones ~15 min (reservations are released shortly before start). local.json settings
// walkupLead / bookedLead override. Catalog candidates count as booked if seats are still open.
function leadKind(i) {
  const id = i?.sessionId ?? (i?.key ? null : i?.id);
  if (!id || i.flexible || i.allDay || i.kind === 'invited' || isMealWindow({ ...i, sessionId: id })) return null;
  if (state.sched.reserved.has(id)) return 'booked';
  if (i.kind === 'going' || (state.local.picks || []).includes(id)) return 'walkup';
  return i.reservable && i.availability !== 'no seats' ? 'booked' : 'walkup';
}
function leadMins(i) {
  const k = leadKind(i), set = state.local.settings || {};
  return k === 'booked' ? Number(set.bookedLead ?? 15) : k === 'walkup' ? Number(set.walkupLead ?? 30) : 0;
}
const leadLabel = (i) => (leadKind(i) === 'booked' ? 'booked' : 'walk-up line');
function dayWindow(day) {
  const s = state.local.settings || {};
  return { from: fromDayHM(day, s.dayStart || '08:00'), to: fromDayHM(day, s.dayEnd || '18:30') };
}

// Builds the committed route for a day with hops, conflicts and free blocks.
function planDay(day) {
  const items = allItems().filter((i) => dayKey(i.start) === day).sort((a, b) => a.start - b.start || a.end - b.end);
  const committed = items.filter(isCommitted);
  const mealNoGap = [];
  for (const m of items.filter((i) => isMealWindow(i) && i.kind !== 'starred')) {
    const busy = committed.filter((c) => c.end > c.start).sort((a, b) => a.start - b.start);
    const dur = MEAL_MINS * 60000;
    const starts = [m.start, ...busy.filter((c) => c.end > m.start && c.end < m.end).map((c) => c.end)].sort((a, b) => a - b);
    let placed = null;
    for (const t of starts) {
      const end = t + dur;
      if (end > m.end || busy.some((c) => c.start < end && c.end > t)) continue;
      const prev = busy.filter((c) => c.end <= t).at(-1), next = busy.find((c) => c.start >= end);
      const here = m.venueKey || prev?.venueKey || next?.venueKey || '';
      const walkOn = here && next?.venueKey ? (walkMins(here, next.venueKey) ?? 0) : 0;
      const walkIn = here && prev?.venueKey && prev.venueKey !== here ? (walkMins(prev.venueKey, here) ?? 0) : 0;
      if ((next && end + (walkOn + leadMins(next)) * 60000 > next.start) || (prev && t < prev.end + walkIn * 60000)) continue;
      placed = { ...m, start: t, end, venueKey: here, flexible: true, where: m.where || (here ? VENUE_LABEL[here] : ''),
        notes: `served ${fmtTime.format(m.start)}–${fmtTime.format(m.end)}, fitted into your first free ${MEAL_MINS} min` };
      break;
    }
    if (placed) committed.push(placed);
    else mealNoGap.push({ ...m, allDay: true, title: `${m.title} (${fmtTime.format(m.start)}–${fmtTime.format(m.end)}) — no ${MEAL_MINS}-min gap` });
  }
  committed.sort((a, b) => a.start - b.start || a.end - b.end);
  // Leave-hotel / back-at-hotel bookends, derived from the first and last located items of the day.
  const home = state.local.settings?.homeVenue;
  const located = committed.filter((i) => i.venueKey);
  if (home && located.length) {
    const first = located[0];
    const last = located.reduce((a, b) => (b.end > a.end ? b : a));
    const out = (walkMins(home, first.venueKey) ?? 0) + Math.max(5, leadMins(first));
    const back = walkMins(last.venueKey, home) ?? 0;
    const name = VENUE_LABEL[home];
    committed.unshift({ key: `h:out:${day}`, kind: 'hotel', title: `Leave ${name}`, start: first.start - out * 60000, end: first.start - out * 60000, venueKey: home, where: name });
    committed.push({ key: `h:back:${day}`, kind: 'hotel', title: `Back at ${name}`, start: last.end + back * 60000, end: last.end + back * 60000, venueKey: home, where: name });
    committed.sort((a, b) => a.start - b.start || a.end - b.end);
  }
  const starred = items.filter((i) => i.kind === 'starred');
  const allDay = [...items.filter((i) => i.allDay), ...mealNoGap];
  const steps = [];
  let walk = 0, hops = 0, unknownHops = 0;
  const conflicts = new Set();
  const win = dayWindow(day);
  const free = [];
  let cursor = { end: win.from, venueKey: state.local.settings?.homeVenue || '' };
  committed.forEach((it, idx) => {
    const prev = committed[idx - 1];
    if (prev) {
      const gap = mins(it.start - prev.end);
      const w = prev.venueKey && it.venueKey ? walkMins(prev.venueKey, it.venueKey) : null;
      const lead = prev.kind === 'hotel' ? 0 : leadMins(it);
      let status = 'ok';
      if (gap < 0) { status = 'bad'; conflicts.add(prev.key); conflicts.add(it.key); }
      else if (w != null && gap < w) status = 'bad';
      else if (w != null && gap < w + lead) status = 'warn';
      else if (w != null && gap < w + lead + 5 && prev.kind !== 'hotel' && it.kind !== 'hotel') status = 'warn';
      if (w != null && isRide(prev.venueKey, it.venueKey)) { hops++; } else if (w != null && prev.venueKey !== it.venueKey) { walk += w; hops++; } else if (w != null) walk += Math.min(w, Math.max(gap, 0));
      if (w == null && gap >= 0) unknownHops++;
      steps.push({ hop: true, from: prev, to: it, gap, walk: w, lead, status });
    }
    // free time before this item (after walking there)
    const w = cursor.venueKey && it.venueKey ? walkMins(cursor.venueKey, it.venueKey) || 0 : 0;
    const freeStart = Math.max(cursor.end, win.from), freeEnd = Math.min(it.start - (w + leadMins(it)) * 60000, win.to);
    if (freeEnd - freeStart >= 30 * 60000) free.push({ start: freeStart, end: freeEnd, near: cursor.venueKey || it.venueKey, before: it });
    steps.push({ item: it });
    if (it.end > cursor.end) cursor = { end: it.end, venueKey: it.venueKey || cursor.venueKey };
  });
  if (win.to - Math.max(cursor.end, win.from) >= 30 * 60000) free.push({ start: Math.max(cursor.end, win.from), end: win.to, near: cursor.venueKey, before: null });
  return { items, committed, starred, allDay, steps, walk, hops, unknownHops, conflicts, free };
}

// Can a session be added to the committed plan without clashes and with enough walking time?
function fitCheck(s, committed) {
  if (!s.start || !s.end) return { ok: false, reason: 'no time', cls: '' };
  const day = committed.filter((c) => !c.flexible && dayKey(c.start) === dayKey(s.start) && c.sessionId !== (s.sessionId || s.id));
  const clash = day.find((c) => c.start < s.end && c.end > s.start);
  if (clash) return { ok: false, reason: `clashes with ${clash.code || clash.title}`, cls: 'bad' };
  const prev = day.filter((c) => c.end <= s.start).sort((a, b) => b.end - a.end)[0];
  const next = day.filter((c) => c.start >= s.end).sort((a, b) => a.start - b.start)[0];
  const vk = s.venueKey;
  const early = (lead, what) => (lead ? ` + ${lead}m early (${what})` : '');
  if (prev && vk && prev.venueKey) {
    const w = walkMins(prev.venueKey, vk), g = mins(s.start - prev.end), lead = leadMins(s);
    if (w != null && g < w + lead) return { ok: false, reason: `${w}m walk from ${VENUE_LABEL[prev.venueKey]}${early(lead, leadLabel(s))}, only ${g}m gap`, cls: 'warn' };
  }
  if (next && vk && next.venueKey) {
    const w = walkMins(vk, next.venueKey), g = mins(next.start - s.end), lead = leadMins(next);
    if (w != null && g < w + lead) return { ok: false, reason: `${w}m walk to ${VENUE_LABEL[next.venueKey]}${early(lead, leadLabel(next))}, only ${g}m gap`, cls: 'warn' };
  }
  return { ok: true, reason: 'fits', cls: 'ok' };
}

// ---------------- rendering ----------------
const $view = document.getElementById('view');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const KIND_LABEL = { hotel: 'Hotel', meal: 'Meal', booked: 'Booked', going: 'Going', starred: 'Starred', invited: 'Invited', personal: 'Personal', meeting: 'Meeting', calendar: 'Calendar' };
function toast(msg, err = false) {
  const el = document.getElementById('toast');
  el.textContent = msg; el.className = `show${err ? ' err' : ''}`;
  clearTimeout(toast.t); toast.t = setTimeout(() => (el.className = ''), err ? 6000 : 3000);
}

function renderHeader() {
  const st = state.status;
  const line = document.getElementById('sync-line');
  const actions = document.getElementById('auth-actions');
  if (!st) return;
  const bits = [];
  if (st.sync?.running) bits.push(st.sync.progress);
  else if (st.sync?.error) bits.push(`Sync error: ${st.sync.error}`);
  else if (st.catalogSyncedAt) bits.push(`${state.sessions.length.toLocaleString()} sessions · synced ${new Date(st.scheduleSyncedAt || st.catalogSyncedAt).toLocaleString()}`);
  else bits.push(st.signedIn ? 'Signed in — not synced yet' : 'Not signed in');
  if (state.offline) bits.unshift('📴 Offline — showing data saved on this device');
  bits.push(`v${APP_VERSION}`);
  line.textContent = bits.join(' · ');
  // Running code older than the server's? (e.g. a cached copy after a deploy) — offer a reload.
  if (st.version && st.version !== APP_VERSION && !state.offline) {
    line.insertAdjacentHTML('beforeend', ` · <button class="ghost small" data-act="reload-app">v${esc(st.version)} available — reload</button>`);
  }
  actions.innerHTML = st.signedIn
    ? `<button data-act="sync-schedule" ${st.sync?.running ? 'disabled' : ''}>↻ Schedule</button>
       <button data-act="sync-all" ${st.sync?.running ? 'disabled' : ''}>↻ Full catalog</button>
       <button data-act="export-ics">Export .ics</button>
       <button class="ghost" data-act="logout">Sign out</button>`
    : `<a class="btn primary" href="/login">Sign in with AWS Builder ID</a>`;
}

function render() {
  renderHeader();
  document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('active', b.dataset.view === state.view));
  if (!state.status?.signedIn && !state.sessions.length && state.view !== 'add' && state.view !== 'walking') {
    $view.innerHTML = `<div class="card empty"><h2>Connect your re:Invent account</h2>
      <p>Sign in with the AWS Builder ID you registered with. The app pulls the session catalog and your schedule<br>(reserved, favorites, personal time, invites) into <code>data/</code> on this machine.</p>
      <p style="margin-top:16px"><a class="btn primary" href="/login">Sign in with AWS Builder ID</a></p></div>`;
    return;
  }
  ({ day: renderDay, catalog: renderCatalog, add: renderAdd, walking: renderWalking })[state.view]();
}

function itemHTML(it, conflict) {
  const done = !it.allDay && it.end <= Date.now(); // ended: greyed in the timeline (kept in place, not collapsed)
  if (it.kind === 'hotel') return `<div class="item k-hotel hotel-row ${done ? 'past' : ''}"><div class="time">${fmtTime.format(it.start)}</div><div class="title">🏨 ${esc(it.title)}</div></div>`;
  const where = it.where || (it.venueKey ? VENUE_LABEL[it.venueKey] : '');
  const actions = [];
  if (it.sessionId) {
    if (it.kind !== 'invited') actions.push(sessionButtons(it.sessionId));
    actions.push(attendBtn(it.sessionId, it.start));
    actions.push(repeatsBtn(it.sessionId));
  }
  if (it.localId) {
    actions.push(`<button data-act="edit-local" data-id="${esc(it.localId)}">Edit</button>`);
    actions.push(`<button data-act="del-local" data-id="${esc(it.localId)}">Delete</button>`);
    if (!it.pushed && state.status?.signedIn) actions.push(`<button data-act="push-local" data-id="${esc(it.localId)}" title="Add as personal time in your re:Invent schedule">Block in re:Invent</button>`);
  }
  if (it.personalId) actions.push(`<button data-act="del-personal" data-id="${esc(it.personalId)}">Remove</button>`);
  actions.push(mapBtn(it.venueKey, where));
  const went = it.sessionId && isAttended(it.sessionId);
  return `<div class="item k-${it.kind} ${conflict ? 'conflict' : ''} ${went ? 'attended' : ''} ${done ? 'past' : ''}">
    <div class="time">${it.allDay ? 'All day' : fmtTime.format(it.start)}${it.allDay ? '' : `<span class="end">${fmtTime.format(it.end)} · ${durLabel(mins(it.end - it.start))}</span>`}</div>
    <div>
      <div><span class="badge">${KIND_LABEL[it.kind]}</span>${went ? '<span class="chip ok">✓ attended</span> ' : ''}${it.pushed ? '<span class="chip">in re:Invent</span> ' : ''}${conflict ? '<span class="chip bad">overlap</span> ' : ''}${it.code ? `<span class="code muted">${esc(it.code)}</span> ` : ''}</div>
      <div class="title">${it.sessionId ? sessLink(it.sessionId, it.title) : esc(it.title)}</div>
      <div class="meta">${where ? `📍 ${esc(where)}` : '<span class="chip warn">venue unknown</span>'}${it.notes ? ` · ${esc(it.notes)}` : ''}${!it.allDay && leadMins(it) && it.kind !== 'starred' ? ` · 🕒 arrive by ${fmtTime.format(it.start - leadMins(it) * 60000)} (${leadLabel(it)})` : ''}</div>
      ${actions.length ? `<div class="actions">${actions.join('')}</div>` : ''}
    </div></div>`;
}

function renderDay() {
  const days = eventDays();
  if (!state.day || !days.includes(state.day)) {
    const today = dayKey(Date.now());
    state.day = days.includes(today) ? today : days.find((d) => planDay(d).committed.length) || days[0];
  }
  const plan = planDay(state.day);
  const pills = days.map((d) => {
    const p = planDay(d);
    return `<button class="day-pill ${d === state.day ? 'active' : ''}" data-act="day" data-day="${d}"><b>${fmtDay.format(fromDayHM(d, '12:00'))}</b><span>${p.committed.length} planned · ${p.starred.length}★</span></button>`;
  }).join('');

  const timeline = plan.steps.map((st) => {
    if (st.item) return itemHTML(st.item, plan.conflicts.has(st.item.key));
    const { from, to, gap, walk, lead, status } = st;
    const done = to.start <= Date.now(); // this walk/gap is behind you
    if (gap < 0) return `<div class="hop bad ${done ? 'past' : ''}">⚠ Overlaps by ${durLabel(-gap)}</div>`;
    const moving = from.venueKey && to.venueKey && from.venueKey !== to.venueKey;
    let txt = walk == null ? `${durLabel(gap)} gap · walking time unknown (set venue)`
      : moving ? `${isRide(from.venueKey, to.venueKey) ? '🚕' : '🚶'} ${VENUE_LABEL[from.venueKey]} → ${VENUE_LABEL[to.venueKey]} · ~${walk}m ${isRide(from.venueKey, to.venueKey) ? 'ride' : 'walk'} · ${durLabel(gap)} gap`
        : `${durLabel(gap)} gap · same venue (~${walk}m inside)`;
    if (lead) txt += ` · be there ${lead}m early (${leadLabel(to)})`;
    if (status === 'bad') txt += ` — you'll be ~${walk - gap}m late`;
    else if (status === 'warn' && walk != null && gap < walk + lead) txt += ` — only ${gap - walk}m early`;
    else if (status === 'warn') txt += ' — tight';
    const spare = (walk == null ? gap : gap - walk) - lead;
    const btn = spare >= 30 && !done ? ` <button data-act="new-meeting" data-start="${from.end + (moving ? walk * 60000 : 0)}" data-end="${to.start - lead * 60000}" data-venue="${moving ? to.venueKey : from.venueKey}">+ meeting</button>` : '';
    return `<div class="hop ${status === 'ok' ? '' : status} ${done ? 'past' : ''}">${txt}${btn}</div>`;
  }).join('');

  // A starred session that has ended and isn't marked attended shows its upcoming repeats inline.
  const allCommitted = allItems().filter(isCommitted);
  const missedRepeats = (s) => {
    const self = state.byId.get(s.sessionId);
    const later = runsOf(self).filter((o) => o.id !== s.sessionId && o.start > Date.now()).sort((a, b) => a.start - b.start);
    if (!later.length) return '<div class="missed small muted">Missed — no later runs.</div>';
    return `<div class="missed"><div class="small"><b>Missed it?</b> Upcoming repeats:</div>${later.map((o) => {
      const f = state.sched.reserved.has(o.id) ? { cls: 'ok', reason: 'booked' } : fitCheck(o, allCommitted);
      return `<div class="mini-run"><div class="small"><b>${fmtDay.format(o.start)} · ${fmtTime.format(o.start)}</b> · ${sessLink(o.id, o.code)} · ${esc(o.venue || '')} <span class="chip ${f.cls}">${esc(f.reason)}</span></div>
        <div class="actions">${sessionButtons(o.id, { star: false })}</div></div>`;
    }).join('')}</div>`;
  };
  // Ended starred sessions are greyed and collapsed under "Ended (n)"; missed ones keep their repeats.
  const starredItem = (s) => {
    const f = fitCheck(s, plan.committed);
    const ended = s.end <= Date.now(), missed = ended && !isAttended(s.sessionId), onNow = !ended && s.start <= Date.now();
    return `<div class="item k-starred ${ended ? 'past' : ''}"><div class="time">${fmtTime.format(s.start)}<span class="end">${fmtTime.format(s.end)}</span></div>
      <div><div>${s.code ? `<span class="code muted">${esc(s.code)}</span> ` : ''}${ended ? '<span class="chip">ended</span>' : onNow ? `<span class="chip warn">on now · until ${fmtTime.format(s.end)}</span>` : `<span class="chip ${f.cls}">${esc(f.reason)}</span>`}${isAttended(s.sessionId) ? ' <span class="chip ok">✓ attended</span>' : ''}</div>
      <div class="title">${sessLink(s.sessionId, s.title)}</div><div class="meta">📍 ${esc(s.where || 'venue unknown')}</div>
      <div class="actions">${sessionButtons(s.sessionId)}</div>
      ${missed ? missedRepeats(s) : ''}</div></div>`;
  };
  const endedStarred = plan.starred.filter((s) => s.end <= Date.now());
  const withRepeats = endedStarred.filter((s) => !isAttended(s.sessionId) && runsOf(state.byId.get(s.sessionId)).some((o) => o.id !== s.sessionId && o.start > Date.now())).length;
  const upcomingStarred = plan.starred.filter((s) => s.end > Date.now());
  const starred = (endedStarred.length ? `<details class="ended-starred" ${state.endedStarredOpen ? 'open' : ''}>
      <summary class="muted">Ended (${endedStarred.length})${withRepeats ? ` · ${withRepeats} with upcoming repeats` : ''}</summary>
      <div class="stack">${endedStarred.map(starredItem).join('')}</div></details>` : '') + upcomingStarred.map(starredItem).join('');

  const free = plan.free.map((f) => `<div class="spread"><span><b>${fmtTime.format(f.start)}–${fmtTime.format(f.end)}</b> <span class="muted">${durLabel(mins(f.end - f.start))}${f.near ? ` · near ${VENUE_LABEL[f.near]}` : ''}</span></span>
    <button data-act="new-meeting" data-start="${f.start}" data-end="${Math.min(f.end, f.start + 3600000)}" data-venue="${f.near || ''}">+ meeting</button></div>`).join('');

  const unknown = plan.committed.filter((i) => !i.venueKey).length;
  $view.innerHTML = `<div class="stack">
    <div class="days">${pills}</div>
    <div class="stats">
      <div class="card stat"><div class="v">${plan.committed.length}</div><div class="l">planned items</div></div>
      <div class="card stat"><div class="v">~${durLabel(plan.walk)}</div><div class="l">walking · ${plan.hops} venue change${plan.hops === 1 ? '' : 's'}</div></div>
      <div class="card stat"><div class="v">~${(plan.walk * STEPS_PER_MIN).toLocaleString()}</div><div class="l">steps between sessions</div></div>
      <div class="card stat"><div class="v">~${(plan.walk * KM_PER_MIN).toFixed(1)} km</div><div class="l">${(plan.walk * KM_PER_MIN * 0.621).toFixed(1)} mi</div></div>
      <div class="card stat"><div class="v" style="color:${plan.conflicts.size ? 'var(--bad)' : 'inherit'}">${plan.conflicts.size ? plan.conflicts.size : '0'}</div><div class="l">items overlapping</div></div>
    </div>
    <div class="card map-card">
      <div id="daymap" aria-label="Map of your route for the day"></div>
      <ol class="map-legend" id="map-legend"></ol>
    </div>
    <div class="grid-2">
      <section class="stack">
        <div class="spread"><h3>Your route · ${fmtDay.format(fromDayHM(state.day, '12:00'))}</h3>
          <button data-act="new-meeting" data-start="${fromDayHM(state.day, '12:00')}" data-end="${fromDayHM(state.day, '12:30')}">+ Add to this day</button></div>
        ${plan.allDay.length ? `<div class="small muted">All-day: ${plan.allDay.map((a) => esc(a.title)).join(' · ')}</div>` : ''}
        ${unknown ? `<div class="small muted">${unknown} item${unknown > 1 ? 's have' : ' has'} no venue, so walking time around ${unknown > 1 ? 'them' : 'it'} isn't counted.</div>` : ''}
        <div class="timeline">${timeline || '<div class="card empty">Nothing planned yet for this day. Use <b>+ Plan</b> (walk-up) or <b>Book</b> on your starred sessions →, or browse the Catalog.</div>'}</div>
      </section>
      <aside class="stack">
        <div class="card pad stack"><h3>Free time for meetings</h3>
          <p class="small muted">Gaps of 30m+ between ${esc(state.local.settings?.dayStart || '08:00')} and ${esc(state.local.settings?.dayEnd || '18:30')}, after walking.</p>
          ${free || '<p class="muted">No free blocks — packed day.</p>'}</div>
        <div class="card pad stack"><h3>Starred on this day (${endedStarred.length ? `${upcomingStarred.length} upcoming · ${endedStarred.length} ended` : plan.starred.length})</h3>
          <p class="small muted">Checked against your booked sessions, meetings and walking times.</p>
          ${starred || '<p class="muted">No other starred sessions this day.</p>'}</div>
      </aside>
    </div></div>`;
  drawDayMap(plan);
}

// ---------------- day map (Leaflet + OpenStreetMap tiles) ----------------
// Approximate convention-entrance coordinates. Walking legs follow precomputed OpenStreetMap paths from
// routes.json (scripts/build-routes.mjs); ride legs and any missing pair fall back to a straight line.
// Labels use the walking matrix.
const VENUE_POS = {
  ti: [36.1247, -115.1716], wynn: [36.1279, -115.1649], venetian: [36.1213, -115.1693], sphere: [36.1209, -115.1622], forum: [36.1181, -115.1646],
  caesars: [36.1163, -115.1745], vanderpump: [36.1156, -115.1717], bellagio: [36.1126, -115.1767], cosmo: [36.1097, -115.1740], aria: [36.1073, -115.1766],
  mgm: [36.1018, -115.1688], mandalay: [36.0909, -115.1761], area15: [36.1316, -115.1825],
};
let dayMap = null;
function cssVar(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }
function drawDayMap(plan) {
  const el = document.getElementById('daymap');
  if (dayMap) { dayMap.remove(); dayMap = null; }
  if (!el) return;
  if (!window.L) { el.innerHTML = '<div class="empty">Map unavailable — the map library could not load (offline?).</div>'; return; }
  const theme = document.documentElement.dataset.theme;
  const dark = theme ? theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  dayMap = L.map(el, { scrollWheelZoom: false, attributionControl: true });
  el.classList.toggle('map-dark', dark);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }).addTo(dayMap);

  // Group consecutive items at the same venue into one stop.
  const stops = [];
  for (const it of plan.committed) {
    if (!VENUE_POS[it.venueKey]) continue;
    const last = stops.at(-1);
    if (last && last.venueKey === it.venueKey) last.items.push(it);
    else stops.push({ venueKey: it.venueKey, items: [it] });
  }
  const used = new Set(stops.map((s) => s.venueKey));
  const muted = cssVar('--muted');
  for (const [k, pos] of Object.entries(VENUE_POS)) {
    if (used.has(k)) continue;
    L.circleMarker(pos, { radius: 4, color: muted, weight: 1, fillOpacity: 0.4 }).addTo(dayMap)
      .bindTooltip(VENUE_LABEL[k] || k, { direction: 'right', className: 'venue-label' });
  }

  // Legs between stops, coloured by how much slack you have.
  const colors = { ok: cssVar('--accent'), warn: cssVar('--warn'), bad: cssVar('--bad') };
  const chips = new Map(); // destination venue -> [{ html, detail }]
  for (let i = 1; i < stops.length; i++) {
    const a = stops[i - 1], b = stops[i];
    const from = a.items.at(-1), to = b.items[0];
    const hop = plan.steps.find((st) => st.hop && st.from === from && st.to === to);
    const ride = isRide(a.venueKey, b.venueKey);
    const w = walkMins(a.venueKey, b.venueKey);
    const route = ride ? null : routePath(a.venueKey, b.venueKey);
    const path = route ? route.path : [VENUE_POS[a.venueKey], VENUE_POS[b.venueKey]];
    const status = hop?.status || 'ok', icon = ride ? '🚕' : '🚶';
    // Full details on hover (desktop) or tap (phone); a small time chip sits beside the line near the destination.
    const detail = `<b>${icon} ${esc(VENUE_LABEL[a.venueKey])} → ${esc(VENUE_LABEL[b.venueKey])}</b><br>~${w} min${route ? ` · ${(route.m / 1000).toFixed(1)} km` : ''}${hop?.gap != null ? ` · ${durLabel(hop.gap)} gap` : ''}${hop?.lead ? ` · be there ${hop.lead}m early` : ''}${status === 'bad' ? ' · ⚠ not enough time' : status === 'warn' ? ' · tight' : ''}`;
    L.polyline(path, {
      color: colors[status], weight: route ? 5 : 4, opacity: 0.85, dashArray: route ? null : ride ? '2 8' : '10 8', lineCap: 'round', lineJoin: 'round',
    }).addTo(dayMap).bindTooltip(detail, { sticky: true, className: 'walk-detail' }).bindPopup(detail);
    // Time chips are grouped per destination pin (numbered by stop when a venue has several arrivals)
    // and placed beside the pin after all pins are drawn — see placeChips below.
    const multi = stops.filter((st) => st.venueKey === b.venueKey).length > 1;
    if (!chips.has(b.venueKey)) chips.set(b.venueKey, []);
    chips.get(b.venueKey).push({ detail, html: `<span class="walk-chip ${status}">${multi ? `<b>${i + 1}</b> ` : ''}${icon} ${w} min${status === 'bad' ? ' ⚠' : ''}</span>` });
  }

  // Numbered pins; a venue visited twice shows both numbers.
  const byVenue = new Map();
  stops.forEach((s, i) => { if (!byVenue.has(s.venueKey)) byVenue.set(s.venueKey, []); byVenue.get(s.venueKey).push({ n: i + 1, s }); });
  for (const [k, visits] of byVenue) {
    const label = k === state.local.settings?.homeVenue ? '🏨' : visits.map((v) => v.n).join(',');
    const popup = `<b>${esc(VENUE_LABEL[k])}</b>` + visits.map((v) => v.s.items.map((it) =>
      `<div class="pop-item"><span class="pop-n">${v.n}</span>${fmtTime.format(it.start)}–${fmtTime.format(it.end)} · ${esc(it.code ? `${it.code} ` : '')}${esc(it.title)}</div>`).join('')).join('');
    L.marker(VENUE_POS[k], { icon: L.divIcon({ className: '', html: `<div class="pin">${label}</div>`, iconSize: [label.length > 1 ? 34 : 26, 26], iconAnchor: [label.length > 1 ? 17 : 13, 13] }) })
      .addTo(dayMap).bindPopup(popup, { maxWidth: 300 });
  }

  // One chip stack per destination. Try right, left, below, above (and corners) of the pin and take the
  // first spot that covers no pin or other stack; re-run after zooming, since pins move relative to each other.
  const stacks = [...chips].map(([k, list]) => ({ k, m: L.marker(VENUE_POS[k], { keyboard: false, zIndexOffset: -100,
    icon: L.divIcon({ className: 'walk-chip-anchor', iconSize: [0, 0], html: `<div class="walk-stack">${list.map((c) => c.html).join('')}</div>` }) })
    .addTo(dayMap).bindPopup(list.map((c) => c.detail).join('<hr>'), { maxWidth: 280 }) }));
  const overlap = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  function placeChips() {
    if (!dayMap) return;
    const placed = [...byVenue.keys()].map((k) => { const p = dayMap.latLngToContainerPoint(VENUE_POS[k]); return { x: p.x - 18, y: p.y - 14, w: 36, h: 28 }; });
    for (const st of stacks) {
      const el = st.m.getElement()?.querySelector('.walk-stack');
      if (!el) continue;
      const w = el.offsetWidth, h = el.offsetHeight, p = dayMap.latLngToContainerPoint(VENUE_POS[st.k]);
      const spots = [[20, -h / 2], [-20 - w, -h / 2], [-w / 2, 17], [-w / 2, -17 - h], [18, 6], [18, -6 - h], [-18 - w, 6], [-18 - w, -6 - h]];
      let best = null;
      for (const [dx, dy] of spots) {
        const box = { x: p.x + dx, y: p.y + dy, w, h };
        const score = placed.reduce((sum, o) => sum + overlap(box, o), 0);
        if (!best || score < best.score) best = { dx, dy, box, score };
        if (!score) break;
      }
      el.style.left = `${best.dx}px`; el.style.top = `${best.dy}px`;
      placed.push(best.box);
    }
  }
  dayMap.on('zoomend', placeChips);

  const pts = stops.length ? stops.map((s) => VENUE_POS[s.venueKey]) : Object.values(VENUE_POS).slice(0, 9);
  for (let i = 1; i < stops.length; i++) if (!isRide(stops[i - 1].venueKey, stops[i].venueKey)) pts.push(...(routePath(stops[i - 1].venueKey, stops[i].venueKey)?.path || []));
  if (pts.length === 1) dayMap.setView(pts[0], 16);
  else dayMap.fitBounds(L.latLngBounds(pts), { padding: [40, 40], maxZoom: 16 });
  requestAnimationFrame(placeChips);

  document.getElementById('map-legend').innerHTML = stops.length
    ? stops.map((s, i) => `<li><span class="pin sm">${s.venueKey === state.local.settings?.homeVenue ? '🏨' : i + 1}</span><b>${esc(VENUE_LABEL[s.venueKey])}</b> <span class="muted">${s.items[0].kind === 'hotel' && s.items.length === 1 ? `${s.items[0].title.startsWith('Leave') ? 'leave' : 'back'} ${fmtTime.format(s.items[0].start)}` : `${fmtTime.format(s.items[0].start)}–${fmtTime.format(s.items.at(-1).end)} · ${s.items.length} item${s.items.length > 1 ? 's' : ''}`}</span></li>`).join('')
    : '<li class="muted">No located items yet for this day.</li>';
}

function renderCatalog() {
  const q = state.catalogQuery;
  const types = [...new Set(state.sessions.map((s) => s.type).filter(Boolean))].sort();
  const levels = [...new Set(state.sessions.map((s) => s.level).filter(Boolean))].sort();
  const days = eventDays();
  const opt = (vals, cur, label, fmt = (v) => v) => `<option value="">${label}</option>` + vals.map((v) => `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${esc(fmt(v))}</option>`).join('');
  $view.innerHTML = `<div class="stack">
    <div class="card pad stack">
      <div class="filters">
        <input class="q" id="cq" type="search" placeholder="Search title, code, speaker, service…" value="${esc(q.q)}">
        <select id="cday">${opt(days, q.day, 'Any day', (d) => fmtDay.format(fromDayHM(d, '12:00')))}</select>
        <select id="cvenue">${opt(VENUES.map((v) => v.key), q.venue, 'Any venue', (k) => VENUE_LABEL[k])}</select>
        <select id="ctype">${opt(types, q.type, 'Any type')}</select>
        <select id="clevel">${opt(levels, q.level, 'Any level')}</select>
        <div class="ctime" title="Only sessions starting after this time (PT)">After<input type="time" id="ctime" step="300" value="${esc(q.time)}"><button type="button" data-act="cat-now" title="Today, from now">Now</button><button type="button" class="ghost" data-act="cat-time-clear" title="Clear time">✕</button></div>
      </div>
      <div class="row small">
        <label class="row" style="display:flex"><input type="checkbox" id="cfits" ${q.fits ? 'checked' : ''}> Only sessions that fit my plan (incl. walking)</label>
        <select id="conly"><option value="">All sessions</option><option value="starred" ${q.only === 'starred' ? 'selected' : ''}>Starred</option><option value="booked" ${q.only === 'booked' ? 'selected' : ''}>Booked</option><option value="plan" ${q.only === 'plan' ? 'selected' : ''}>In my plan</option><option value="attended" ${q.only === 'attended' ? 'selected' : ''}>Attended (${(state.local.attended || []).length})</option><option value="neither" ${q.only === 'neither' ? 'selected' : ''}>Not starred/booked</option></select>
        <span class="muted" id="ccount"></span>
      </div>
    </div>
    <div class="results" id="cresults"></div></div>`;
  const bind = (id, key, ev = 'change', val = (e) => e.target.value) => document.getElementById(id).addEventListener(ev, (e) => { q[key] = val(e); q.limit = 100; renderResults(); });
  bind('cq', 'q', 'input'); bind('cday', 'day'); bind('cvenue', 'venue'); bind('ctype', 'type'); bind('clevel', 'level'); bind('conly', 'only');
  bind('cfits', 'fits', 'change', (e) => e.target.checked);
  document.getElementById('ctime').addEventListener('change', (e) => { q.time = e.target.value; q.limit = 100; renderResults(); });
  renderResults();
}
function renderResults() {
  const q = state.catalogQuery;
  const terms = q.q.toLowerCase().split(/\s+/).filter(Boolean);
  const committed = allItems().filter(isCommitted);
  const list = state.sessions.filter((s) => {
    if (q.day && (!s.start || dayKey(s.start) !== q.day)) return false;
    if (q.time && (!s.start || (q.day ? s.start <= fromDayHM(q.day, q.time) : hm(s.start) <= q.time))) return false;
    if (q.venue && s.venueKey !== q.venue) return false;
    if (q.type && s.type !== q.type) return false;
    if (q.level && s.level !== q.level) return false;
    const fav = state.sched.favorites.has(s.id), res = state.sched.reserved.has(s.id);
    if (q.only === 'starred' && !fav) return false;
    if (q.only === 'booked' && !res) return false;
    if (q.only === 'plan' && !(state.local.picks || []).includes(s.id)) return false;
    if (q.only === 'attended' && !isAttended(s.id)) return false;
    if (q.only === 'neither' && (fav || res)) return false;
    if (terms.length) {
      s._hay ??= [s.title, s.code, s.abstract, s.speakers, s.services, s.topics, s.tracks, s.type].join(' ').toLowerCase();
      if (!terms.every((t) => s._hay.includes(t))) return false;
    }
    if (q.fits && (res || !fitCheck(s, committed).ok)) return false;
    return true;
  }).sort((a, b) => (a.start || Infinity) - (b.start || Infinity));
  document.getElementById('ccount').textContent = `${list.length.toLocaleString()} match${list.length === 1 ? '' : 'es'}`;
  const html = list.slice(0, q.limit).map((s) => {
    const fav = state.sched.favorites.has(s.id), res = state.sched.reserved.has(s.id);
    const f = res ? { cls: '', reason: '' } : fitCheck(s, committed);
    return `<div class="card sess">
      <div>
        <div class="row"><span class="code">${esc(s.code)}</span>${s.type ? `<span class="chip">${esc(s.type)}</span>` : ''}${s.level ? `<span class="chip">${esc(s.level)}</span>` : ''}${res ? '<span class="chip ok">booked</span>' : f.reason ? `<span class="chip ${f.cls}">${esc(f.reason)}</span>` : ''}${(state.local.picks || []).includes(s.id) ? '<span class="chip ok">in plan</span>' : ''}</div>
        <div class="title">${sessLink(s.id, s.title)}</div>
        <div class="small muted">${s.start ? `${fmtDay.format(s.start)} · ${fmtTime.format(s.start)}–${fmtTime.format(s.end || s.start)}` : 'Time TBA'}${s.venue || s.room ? ` · 📍 ${esc([s.venue, s.room].filter(Boolean).join(' · '))}` : ''}</div>
        ${s.speakers ? `<div class="small muted">🎤 ${esc(s.speakers)}</div>` : ''}
        ${s.abstract ? `<div class="abstract" data-act="toggle-abs">${esc(s.abstract)}</div>` : ''}
      </div>
      <div class="side">
        ${sessionButtons(s.id)}${attendBtn(s.id, s.start)}${repeatsBtn(s.id)}${mapBtn(s.venueKey, [s.venue, s.room].filter(Boolean).join(' · '))}
      </div></div>`;
  }).join('');
  document.getElementById('cresults').innerHTML = (html || '<div class="card empty">No sessions match.</div>') +
    (list.length > q.limit ? `<button data-act="more">Show more (${(list.length - q.limit).toLocaleString()} left)</button>` : '');
}

function venueOptions(cur) {
  return `<option value="">— none / other —</option>` + VENUES.map((v) => `<option value="${v.key}" ${v.key === cur ? 'selected' : ''}>${v.label}</option>`).join('');
}
function renderAdd() {
  const e = state.editing || {};
  const day = e.start ? dayKey(parseTime(e.start)) : state.day || eventDays()[0];
  const preview = state.icsPreview;
  const locals = [...state.local.events].sort((a, b) => parseTime(a.start) - parseTime(b.start));
  $view.innerHTML = `<div class="grid-2">
    <section class="stack">
      <form class="card pad stack" id="ev-form">
        <div class="spread"><h2>${e.id ? 'Edit event' : 'Add a meeting or block'}</h2>${e.id ? '<button type="button" data-act="cancel-edit" class="ghost">Cancel</button>' : ''}</div>
        <div class="form-grid">
          <label class="wide">Title<input name="title" required maxlength="128" value="${esc(e.title || '')}" placeholder="Coffee with Acme team"></label>
          <label>Day<select name="day">${eventDays().map((d) => `<option value="${d}" ${d === day ? 'selected' : ''}>${fmtDay.format(fromDayHM(d, '12:00'))}</option>`).join('')}</select></label>
          <label>Start<input type="time" name="start" required step="300" value="${e.start ? hm(parseTime(e.start)) : '10:00'}"></label>
          <label>End<input type="time" name="end" required step="300" value="${e.end ? hm(parseTime(e.end)) : '10:30'}"></label>
          <label>Type<select name="kind">${['meeting', 'meal', 'personal', 'calendar'].map((k) => `<option value="${k}" ${k === (e.kind || 'meeting') ? 'selected' : ''}>${KIND_LABEL[k]}</option>`).join('')}</select></label>
          <label>Venue (for walking)<select name="venue">${venueOptions(e.venue ?? venueKey(e.location))}</select></label>
          <label>Exact spot<input name="location" maxlength="255" value="${esc(e.location || '')}" placeholder="Venetian L2 Starbucks"></label>
          <label class="wide">Notes<textarea name="notes" rows="2" maxlength="250">${esc(e.notes || '')}</textarea></label>
        </div>
        <div class="row"><button class="primary" type="submit">${e.id ? 'Save' : 'Add event'}</button>
          <span class="small muted">Saved to <code>data/local.json</code>. Use “Block in re:Invent” on the timeline to also add it as personal time in your official schedule.</span></div>
      </form>

      <div class="card pad stack">
        <h2>Import from your calendar (.ics)</h2>
        <p class="small muted">Export from Google Calendar (Settings → Import &amp; export), Outlook (Save calendar / .ics) or Apple Calendar (File → Export). Only events during re:Invent week are shown. Recurring events are imported as their first occurrence only.</p>
        <input type="file" id="ics-file" accept=".ics,text/calendar">
        ${preview ? `<div class="spread"><span class="small">${preview.length} events in re:Invent week</span>
            <span class="row"><button data-act="ics-all">Select all</button><button class="primary" data-act="ics-import">Import selected</button></span></div>
          <div class="ics-list">${preview.map((p, i) => `<label><input type="checkbox" data-ics="${i}" ${p.checked ? 'checked' : ''}><span><b>${esc(p.title)}</b><br><span class="muted">${fmtDay.format(p.start)} · ${fmtTime.format(p.start)}–${fmtTime.format(p.end)}${p.location ? ` · ${esc(p.location)}` : ''}${p.venue ? ` · 🚶 ${VENUE_LABEL[p.venue]}` : ''}${p.dup ? ' · already imported' : ''}</span></span></label>`).join('')}</div>` : ''}
      </div>
    </section>
    <aside class="card pad stack">
      <h3>Your added events (${locals.length})</h3>
      ${locals.map((l) => { const vk = l.venue || venueKey(l.location); return `<div class="item k-${l.kind || 'meeting'}"><div class="time">${fmtTime.format(parseTime(l.start))}<span class="end">${fmtDay.format(parseTime(l.start))}</span></div>
        <div><div class="title">${esc(l.title)}</div><div class="meta">${esc([VENUE_LABEL[vk], l.location].filter(Boolean).join(' · ') || 'no venue')}</div>
        <div class="actions"><button data-act="edit-local" data-id="${l.id}">Edit</button><button data-act="del-local" data-id="${l.id}">Delete</button></div></div></div>`; }).join('') || '<p class="muted">None yet.</p>'}
    </aside></div>`;

  document.getElementById('ev-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const f = Object.fromEntries(new FormData(ev.target));
    const start = fromDayHM(f.day, f.start), end = fromDayHM(f.day, f.end);
    if (end <= start) return toast('End must be after start', true);
    const rec = { id: e.id || crypto.randomUUID(), title: f.title.trim(), start: new Date(start).toISOString(), end: new Date(end).toISOString(), kind: f.kind, venue: f.venue, location: f.location.trim(), notes: f.notes.trim(), pushed: e.pushed };
    state.local.events = state.local.events.filter((x) => x.id !== rec.id).concat(rec);
    await saveLocal();
    state.editing = null; state.day = f.day;
    toast(e.id ? 'Saved' : 'Added — see it in My days');
    render();
  });
  document.getElementById('ics-file').addEventListener('change', async (ev) => {
    const file = ev.target.files[0]; if (!file) return;
    const days = new Set(eventDays());
    const existing = new Set(state.local.events.map((x) => x.uid).filter(Boolean));
    state.icsPreview = parseICS(await file.text()).filter((x) => days.has(dayKey(x.start)))
      .sort((a, b) => a.start - b.start).map((x) => ({ ...x, dup: existing.has(x.uid), checked: !existing.has(x.uid) }));
    if (!state.icsPreview.length) toast('No events found during re:Invent week in that file', true);
    render();
  });
  document.querySelectorAll('[data-ics]').forEach((cb) => cb.addEventListener('change', (ev) => { state.icsPreview[+cb.dataset.ics].checked = ev.target.checked; }));
}

function renderWalking() {
  const keys = VENUES.map((v) => v.key);
  const s = state.local.settings || {};
  $view.innerHTML = `<div class="stack">
    <div class="card pad stack">
      <h2>Walking times between venues (minutes)</h2>
      <p class="small muted">Door-to-door estimates for a brisk walk, including the long walks through casino floors. The diagonal is moving between rooms inside the same venue. re:Invent also runs shuttles between venues; if you plan to use them, lower these numbers. Changes save automatically.</p>
      <div class="matrix-wrap"><table class="matrix"><tr><th></th>${keys.map((k) => `<th>${VENUE_LABEL[k]}</th>`).join('')}</tr>
        ${keys.map((a, i) => `<tr><th>${VENUE_LABEL[a]}</th>${keys.map((b, j) => j < i ? `<td class="muted">${walkMins(a, b)}</td>` : `<td class="${i === j ? 'diag' : ''}"><input type="number" min="0" max="180" data-walk="${a}|${b}" value="${walkMins(a, b)}"></td>`).join('')}</tr>`).join('')}
      </table></div>
      <div><button data-act="reset-walk">Reset to defaults</button></div>
    </div>
    <div class="card pad stack">
      <h2>Day settings</h2>
      <div class="form-grid">
        <label>Day starts<input type="time" id="set-start" value="${esc(s.dayStart || '08:00')}"></label>
        <label>Day ends<input type="time" id="set-end" value="${esc(s.dayEnd || '18:30')}"></label>
        <label>Hotel (start of day)<select id="set-home">${venueOptions(s.homeVenue || '')}</select></label>
        <label>Walk-up: arrive early (min)<input type="number" id="set-walkup" min="0" max="120" step="5" value="${esc(s.walkupLead ?? 30)}"></label>
        <label>Booked: arrive early (min)<input type="number" id="set-booked" min="0" max="120" step="5" value="${esc(s.bookedLead ?? 15)}"></label>
      </div>
      <p class="small muted">Used to find free blocks for meetings. Arrive-early times are added to every walk: walk-up sessions need you in line early to be sure of a seat, and booked seats can be released shortly before start.</p>
    </div></div>`;
  document.querySelectorAll('[data-walk]').forEach((inp) => inp.addEventListener('change', async () => {
    state.local.walking = { ...state.local.walking, [inp.dataset.walk]: Math.max(0, Number(inp.value) || 0) };
    await saveLocal(); toast('Saved');
  }));
  const set = (id, key) => document.getElementById(id).addEventListener('change', async (e) => { state.local.settings = { ...state.local.settings, [key]: e.target.value }; await saveLocal(); toast('Saved'); });
  set('set-start', 'dayStart'); set('set-end', 'dayEnd'); set('set-home', 'homeVenue');
  for (const [id, key] of [['set-walkup', 'walkupLead'], ['set-booked', 'bookedLead']]) document.getElementById(id).addEventListener('change', async (e) => { state.local.settings = { ...state.local.settings, [key]: Math.max(0, Number(e.target.value) || 0) }; await saveLocal(); toast('Saved'); });
}

// ---------------- ICS import / export ----------------
const WIN_TZ = { 'Pacific Standard Time': 'America/Los_Angeles', 'Mountain Standard Time': 'America/Denver', 'Central Standard Time': 'America/Chicago', 'Eastern Standard Time': 'America/New_York', 'GMT Standard Time': 'Europe/London', 'W. Europe Standard Time': 'Europe/Berlin', 'Romance Standard Time': 'Europe/Paris', 'AUS Eastern Standard Time': 'Australia/Sydney', 'India Standard Time': 'Asia/Kolkata', 'Tokyo Standard Time': 'Asia/Tokyo', 'Singapore Standard Time': 'Asia/Singapore', UTC: 'UTC' };
function validTz(tz) { try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; } catch { return false; } }
function icsTime(value, params) {
  const m = value.match(/^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)?(Z)?)?$/);
  if (!m) return null;
  const [, y, mo, d, h, mi, s, z] = m;
  if (!h) return { t: wallToEpoch(+y, +mo, +d, 0, 0, 0), allDay: true };
  if (z) return { t: Date.UTC(+y, mo - 1, +d, +h, +mi, +(s || 0)) };
  let tz = (params.TZID || '').replace(/^"|"$/g, '');
  tz = WIN_TZ[tz] || tz;
  if (!tz || !validTz(tz)) tz = TZ;
  return { t: wallToEpoch(+y, +mo, +d, +h, +mi, +(s || 0), tz) };
}
const unescapeICS = (s) => s.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1').trim();
function parseICS(text) {
  const lines = text.replace(/\r\n/g, '\n').replace(/\n[ \t]/g, '').split('\n');
  const out = [];
  let cur = null;
  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') { cur = {}; continue; }
    if (line === 'END:VEVENT') {
      if (cur?.start && !/^CANCELLED$/i.test(cur.status || '')) {
        const end = cur.end ?? (cur.allDay ? cur.start + 86400000 : cur.start + 1800000);
        if (!cur.allDay) out.push({ uid: cur.uid, title: cur.title || '(busy)', start: cur.start, end, location: cur.location || '', notes: cur.notes || '', venue: venueKey(`${cur.location} ${cur.title}`) });
      }
      cur = null; continue;
    }
    if (!cur) continue;
    const idx = line.indexOf(':'); if (idx < 0) continue;
    const [name, ...rawParams] = line.slice(0, idx).split(';');
    const params = Object.fromEntries(rawParams.map((p) => p.split('=')));
    const value = line.slice(idx + 1);
    switch (name.toUpperCase()) {
      case 'SUMMARY': cur.title = unescapeICS(value); break;
      case 'LOCATION': cur.location = unescapeICS(value); break;
      case 'DESCRIPTION': cur.notes = unescapeICS(value).slice(0, 250); break;
      case 'UID': cur.uid = value; break;
      case 'STATUS': cur.status = value; break;
      case 'DTSTART': { const r = icsTime(value, params); if (r) { cur.start = r.t; cur.allDay = !!r.allDay; } break; }
      case 'DTEND': { const r = icsTime(value, params); if (r) cur.end = r.t; break; }
    }
  }
  return out;
}
function exportICS() {
  const stamp = (t) => new Date(t).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const escI = (s) => String(s || '').replace(/([,;\\])/g, '\\$1').replace(/\n/g, '\\n');
  const items = allItems().filter((i) => !i.allDay && i.end);
  const body = items.map((i) => ['BEGIN:VEVENT', `UID:${i.key.replace(/[^\w:-]/g, '')}@reinvent-planner`, `DTSTAMP:${stamp(Date.now())}`, `DTSTART:${stamp(i.start)}`, `DTEND:${stamp(i.end)}`,
    `SUMMARY:${escI(`${i.kind === 'starred' ? '★ ' : ''}${i.code ? `${i.code} ` : ''}${i.title}`)}`, `LOCATION:${escI(i.where)}`, `DESCRIPTION:${escI(`${KIND_LABEL[i.kind]}${i.notes ? ` — ${i.notes}` : ''}`)}`,
    `TRANSP:${i.kind === 'starred' ? 'TRANSPARENT' : 'OPAQUE'}`, 'END:VEVENT'].join('\r\n'));
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//reinvent-planner//EN', 'CALSCALE:GREGORIAN', ...body, 'END:VCALENDAR'].join('\r\n');
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([ics], { type: 'text/calendar' })), download: 'reinvent-schedule.ics' });
  a.click(); URL.revokeObjectURL(a.href);
  toast(`Exported ${items.length} events (starred ones marked ★ and free/busy = free)`);
}

// ---------------- actions ----------------
function describeResult(result, verb) {
  const fails = result?.failures || result?.failed || result?.errors || result?.unprocessed || [];
  if (Array.isArray(fails) && fails.length) {
    const why = fails.map((f) => [txt(pick(f, 'reason', 'code', 'errorCode', 'message')), txt(pick(f, 'conflictsWith', 'clashesWith', 'conflict.title'))].filter(Boolean).join(': ')).join('; ');
    throw new Error(`Couldn't ${verb}: ${why || 'refused'}`);
  }
}
async function awsWrite(method, path, body, verb) {
  const r = await api(method, `/api/aws/${path}`, body);
  if (r.schedule) applySchedule(r.schedule);
  describeResult(r.result, verb);
  return r;
}

document.addEventListener('click', async (ev) => {
  const tab = ev.target.closest('.tabs button');
  if (tab) { state.view = tab.dataset.view; history.replaceState(null, '', `#${state.view}`); render(); return; }
  const el = ev.target.closest('[data-act]');
  if (!el) return;
  const { act, id } = el.dataset;
  try {
    switch (act) {
      case 'day': state.day = el.dataset.day; state.endedStarredOpen = false; render(); break;
      case 'close-panel': closePanel(); break;
      case 'copy-code': await navigator.clipboard.writeText(el.dataset.code); toast(`Copied ${el.dataset.code}`); break;
      case 'toggle-abs': el.classList.toggle('open'); break;
      case 'more': state.catalogQuery.limit += 100; renderResults(); break;
      case 'cat-now': {
        const q = state.catalogQuery, now = Date.now(), today = dayKey(now);
        if (!eventDays().includes(today)) { toast('Today isn’t an event day'); break; }
        q.day = today; q.time = hm(now); q.limit = 100; renderCatalog(); break;
      }
      case 'cat-time-clear': state.catalogQuery.time = ''; state.catalogQuery.limit = 100; renderCatalog(); break;
      case 'fav': {
        el.disabled = true;
        const on = state.sched.favorites.has(id);
        await awsWrite(on ? 'DELETE' : 'POST', on ? `favorites/${encodeURIComponent(id)}` : 'favorites', on ? undefined : { sessionIds: [id] }, on ? 'unstar' : 'star');
        toast(on ? 'Unstarred' : 'Starred'); rerender(); break;
      }
      case 'repeats': state.repeatsFor = id; renderRepeats(); break;
      case 'close-repeats': state.repeatsFor = null; renderRepeats(); break;
      case 'reload-app': location.reload(); break;
      case 'venue-map': state.venueMap = { venue: el.dataset.venue, where: el.dataset.where }; renderVenueMap(); break;
      case 'close-vmap': state.venueMap = null; renderVenueMap(); break;
      case 'vmap-zoom': el.classList.toggle('zoomed'); break;
      case 'vmap-del': {
        if (!confirm('Remove this map image?')) break;
        state.maps = (await api('DELETE', `/api/maps/${el.dataset.venue}/${el.dataset.file}`)).maps;
        renderVenueMap(); rerender(); break;
      }
      case 'attended': {
        const went = new Set(state.local.attended || []);
        if (went.has(id)) went.delete(id); else went.add(id);
        state.local.attended = [...went]; await saveLocal();
        toast(went.has(id) ? 'Marked as attended' : 'Unmarked'); rerender(); break;
      }
      case 'pick': {
        const picks = new Set(state.local.picks || []);
        if (picks.has(id)) picks.delete(id); else picks.add(id);
        state.local.picks = [...picks]; await saveLocal();
        toast(picks.has(id) ? 'Added to your plan' : 'Removed from your plan'); rerender(); break;
      }
      case 'reserve': {
        el.disabled = true;
        await awsWrite('POST', 'reservations', { sessionIds: [id] }, 'book');
        toast(state.sched.reserved.has(id) ? 'Booked ✓' : 'Request sent — check your schedule'); rerender(); break;
      }
      case 'cancel': {
        const s = state.byId.get(id);
        if (!confirm(`Cancel your reservation for “${s?.title || id}”? Your seat may go to someone else.`)) return;
        await awsWrite('DELETE', `reservations/${encodeURIComponent(id)}`, undefined, 'cancel');
        toast('Reservation cancelled'); rerender(); break;
      }
      case 'del-personal': {
        if (!confirm('Remove this personal time from your re:Invent schedule?')) return;
        await awsWrite('DELETE', `personal-time/${encodeURIComponent(id)}`, undefined, 'remove');
        toast('Removed'); rerender(); break;
      }
      case 'push-local': {
        const e = state.local.events.find((x) => x.id === id);
        const s = parseTime(e.start), en = parseTime(e.end);
        if (dayKey(s) !== dayKey(en)) throw new Error('Personal time must start and end on the same day');
        if (mins(en - s) % 5 || new Date(s).getMinutes() % 5) throw new Error('re:Invent needs personal time on 5-minute boundaries');
        await awsWrite('POST', 'personal-time', { title: e.title.slice(0, 128), description: (e.notes || e.title).slice(0, 250), startDateTime: localWall(s), endDateTime: localWall(en), ...(e.location || e.venue ? { location: [VENUE_LABEL[e.venue], e.location].filter(Boolean).join(' · ').slice(0, 255) } : {}) }, 'add personal time');
        e.pushed = true; await saveLocal();
        toast('Blocked in your re:Invent schedule'); rerender(); break;
      }
      case 'new-meeting': {
        state.editing = { start: new Date(+el.dataset.start).toISOString(), end: new Date(+el.dataset.end).toISOString(), venue: el.dataset.venue || '', kind: 'meeting' };
        state.view = 'add'; render(); document.querySelector('[name=title]')?.focus(); break;
      }
      case 'edit-local': state.editing = { ...state.local.events.find((x) => x.id === id) }; state.view = 'add'; render(); break;
      case 'cancel-edit': state.editing = null; render(); break;
      case 'del-local': {
        const e = state.local.events.find((x) => x.id === id);
        if (!confirm(`Delete “${e.title}”?${e.pushed ? ' (The copy in your re:Invent schedule stays — remove it there separately.)' : ''}`)) return;
        state.local.events = state.local.events.filter((x) => x.id !== id); await saveLocal(); toast('Deleted'); render(); break;
      }
      case 'ics-all': state.icsPreview.forEach((p) => (p.checked = true)); render(); break;
      case 'ics-import': {
        const chosen = state.icsPreview.filter((p) => p.checked);
        const byUid = new Map(state.local.events.filter((x) => x.uid).map((x) => [x.uid, x]));
        for (const p of chosen) {
          const rec = { id: byUid.get(p.uid)?.id || crypto.randomUUID(), uid: p.uid, title: p.title, start: new Date(p.start).toISOString(), end: new Date(p.end).toISOString(), kind: 'calendar', venue: p.venue, location: p.location, notes: p.notes };
          state.local.events = state.local.events.filter((x) => x.id !== rec.id).concat(rec);
        }
        await saveLocal(); state.icsPreview = null; toast(`Imported ${chosen.length} events`); render(); break;
      }
      case 'reset-walk': state.local.walking = {}; await saveLocal(); render(); break;
      case 'sync-all': await api('POST', '/api/sync'); pollSync(); break;
      case 'sync-schedule': applySchedule(await api('POST', '/api/sync/schedule')); await loadStatus(); toast('Schedule refreshed'); render(); break;
      case 'export-ics': exportICS(); break;
      case 'logout': if (confirm('Sign out and revoke this app’s token? Synced data stays in data/.')) { await api('POST', '/api/logout'); await loadStatus(); render(); } break;
    }
  } catch (e) {
    toast(e.message, true);
    if (e.status === 401) { await loadStatus(); render(); }
    el.disabled = false;
    rerender();
  }
});
function rerender() {
  if (state.view === 'catalog') { renderHeader(); renderResults(); } else render();
  renderPanel();
  renderRepeats();
}

// ---------------- repeats popout ----------------
function renderRepeats() {
  let el = document.getElementById('repeats');
  const s = state.repeatsFor && state.byId.get(state.repeatsFor);
  if (!s) { if (el) el.remove(); if (!panelId() && !state.venueMap) document.body.classList.remove('panel-open'); return; }
  if (!el) { el = document.createElement('div'); el.id = 'repeats'; document.body.append(el); }
  document.body.classList.add('panel-open');
  // Check fit against your plan without this session (you'd be swapping it for a repeat).
  const committed = allItems().filter((i) => isCommitted(i) && i.sessionId !== s.id);
  const now = Date.now();
  const others = runsOf(s).filter((o) => o.id !== s.id).sort((a, b) => (a.start || 0) - (b.start || 0));
  const upcoming = others.filter((o) => !o.start || (o.end || o.start) > now), past = others.filter((o) => o.start && (o.end || o.start) <= now);
  const when = (o) => (o.start ? `${fmtDay.format(o.start)} · ${fmtTime.format(o.start)}–${fmtTime.format(o.end || o.start)}` : 'Time TBA');
  const row = (o) => {
    const f = state.sched.reserved.has(o.id) ? { cls: 'ok', reason: 'booked' } : fitCheck(o, committed);
    const live = o.start && o.start <= now && (o.end || o.start) > now;
    return `<div class="run">
      <div><b>${when(o)}</b> · ${sessLink(o.id, o.code)}${live ? ' <span class="chip warn">happening now</span>' : ''}</div>
      <div class="small muted">📍 ${esc([o.venue, o.room].filter(Boolean).join(' · ') || 'Venue TBA')} · ${o.reservable ? esc(o.availability || 'reservable') : 'walk-up'} <span class="chip ${f.cls}">${esc(f.reason)}</span></div>
      <div class="actions row">${sessionButtons(o.id)}${mapBtn(o.venueKey, [o.venue, o.room].filter(Boolean).join(' · '))}</div></div>`;
  };
  el.innerHTML = `<div class="panel-backdrop repeats-backdrop" data-act="close-repeats"></div>
    <aside class="panel card repeats" role="dialog" aria-label="Other times for this session">
      <div class="spread"><span class="row"><span class="code">↻ ${esc(baseCode(s.code))}</span><span class="chip">${others.length + 1} runs</span></span>
        <button class="ghost icon" data-act="close-repeats" aria-label="Close">✕</button></div>
      <h2 class="panel-title">${esc(s.title)}</h2>
      <div class="muted small">This one: ${when(s)} · ${esc(s.venue || '')}</div>
      <div><h3>Upcoming runs (${upcoming.length})</h3>
        <div class="runs">${upcoming.map(row).join('') || '<p class="muted">No more runs after this one.</p>'}</div></div>
      ${past.length ? `<details><summary class="muted small">Earlier runs (${past.length})</summary><div class="runs">${past.map(row).join('')}</div></details>` : ''}
    </aside>`;
}
document.addEventListener('toggle', (ev) => { if (ev.target.matches?.('details.ended-starred')) state.endedStarredOpen = ev.target.open; }, true);
document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && state.repeatsFor && !state.venueMap) { ev.stopImmediatePropagation(); state.repeatsFor = null; renderRepeats(); } }, true);

// ---------------- venue map popout ----------------
// Floor plans published by venues are patchy, and AWS's own wayfinding maps live in the AWS Events app,
// so the popout shows images you attach per venue (e.g. screenshots from that app) plus known public plans.
const VENUE_LINKS = {
  mgm: [{ label: 'Conference Center, Level 3 (Premier & Chairman’s ballrooms) — from a 2025 event', url: 'https://www.aapa.org/wp-content/uploads/2025/07/Galaxy2025_Map_MGMlevel3.pdf' },
    { label: 'Conference Center map — from a 2023 event', url: 'https://www.nmhc.org/globalassets/meetings/2023-meetings/2023-shc/2023_nmhc_student_housing_conference_mgm_grand_map.pdf' }],
  forum: [{ label: 'CAESARS FORUM fact sheet (layout overview)', url: 'https://s202.q4cdn.com/508919455/files/doc_downloads/factsheets/caesars_forum/CAESARS-FORUM-fact-sheet-2022-UPDATED.pdf' }],
};
function renderVenueMap() {
  let el = document.getElementById('vmap');
  const v = state.venueMap;
  if (!v) { if (el) el.remove(); if (!panelId() && !state.repeatsFor) document.body.classList.remove('panel-open'); return; }
  if (!el) { el = document.createElement('div'); el.id = 'vmap'; document.body.append(el); }
  document.body.classList.add('panel-open');
  const imgs = (state.maps || []).filter((m) => m.venue === v.venue);
  const pos = VENUE_POS[v.venue];
  const links = VENUE_LINKS[v.venue] || [];
  el.innerHTML = `<div class="panel-backdrop vmap-backdrop" data-act="close-vmap"></div>
    <aside class="panel card vmap" role="dialog" aria-label="Venue map">
      <div class="spread"><h2 class="panel-title">🗺 ${esc(VENUE_LABEL[v.venue])}</h2>
        <button class="ghost icon" data-act="close-vmap" aria-label="Close">✕</button></div>
      ${v.where ? `<div class="vmap-room">📍 ${esc(v.where)}</div>` : ''}
      ${pos ? `<div class="row"><a class="btn" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${pos[0]},${pos[1]}&travelmode=walking">🚶 Walking directions</a></div>` : ''}
      <div class="stack">
        ${imgs.length ? imgs.map((m) => `<figure class="vmap-fig">
            <div class="vmap-scroll"><img src="${esc(m.url)}" alt="Map of ${esc(VENUE_LABEL[v.venue])}" data-act="vmap-zoom" loading="lazy"></div>
            <figcaption class="row small muted">Tap to zoom · <a href="${esc(m.url)}" target="_blank" rel="noopener">full size</a> · added ${new Date(+m.file.split('.')[0]).toLocaleDateString()}
              <button class="ghost" data-act="vmap-del" data-venue="${esc(m.venue)}" data-file="${esc(m.file)}">Remove</button></figcaption></figure>`).join('')
          : '<p class="muted small">No map images for this venue yet. Tip: open the venue map in the AWS Events app, take a screenshot, and add it here — it’s then one tap away on every session at this venue.</p>'}
        <label class="btn vmap-add">＋ Add map image<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" multiple hidden id="vmap-file"></label>
      </div>
      ${links.length ? `<div><h3>Published floor plans</h3><ul class="vmap-links">${links.map((l) => `<li><a target="_blank" rel="noopener" href="${esc(l.url)}">${esc(l.label)}</a></li>`).join('')}</ul>
        <p class="small muted">Not specific to re:Invent — room names match, but check signage on the day.</p></div>` : ''}
    </aside>`;
  el.querySelector('#vmap-file').addEventListener('change', async (e) => {
    const files = [...e.target.files];
    try {
      for (const f of files) {
        toast(`Uploading ${f.name}…`);
        const r = await fetch(`/api/maps/${v.venue}`, { method: 'POST', headers: { 'content-type': f.type }, body: f });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.message || `Upload failed (${r.status})`);
        state.maps = j.maps;
      }
      toast(files.length > 1 ? `Added ${files.length} images` : 'Map added');
    } catch (err) { toast(err.message, true); }
    renderVenueMap(); rerender();
  });
}
document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && state.venueMap) { ev.stopImmediatePropagation(); state.venueMap = null; renderVenueMap(); } }, true);

// ---------------- session details panel (#session/<id>) ----------------
const baseCode = (code) => (code || '').replace(/-R\d*(-.*)?$/, '');
const sessLink = (id, text) => `<a class="sess-link" href="#session/${encodeURIComponent(id)}">${esc(text)}</a>`;
function panelId() { const m = location.hash.match(/^#session\/(.+)$/); return m ? decodeURIComponent(m[1]) : null; }
function renderPanel() {
  let el = document.getElementById('panel');
  const id = panelId();
  const s = id && state.byId.get(id);
  if (!s) { if (el) el.remove(); document.body.classList.remove('panel-open'); return; }
  if (!el) { el = document.createElement('div'); el.id = 'panel'; document.body.append(el); }
  document.body.classList.add('panel-open');
  const raw = s.raw || {};
  const committed = allItems().filter(isCommitted);
  const runs = state.sessions.filter((o) => o.code && baseCode(o.code) === baseCode(s.code)).sort((a, b) => (a.start || 0) - (b.start || 0));
  const status = state.sched.reserved.has(s.id) ? '<span class="chip ok">booked</span>'
    : (state.local.picks || []).includes(s.id) ? '<span class="chip ok">in plan</span>' : '';
  const tags = [['Topics', s.topics], ['Services', s.services], ['Areas of interest', txt(raw.areasOfInterest)], ['Roles', txt(raw.roles)],
    ['Industries', txt(raw.industries)], ['Format', txt(raw.features)]].filter(([, v]) => v);
  el.innerHTML = `<div class="panel-backdrop" data-act="close-panel"></div>
    <aside class="panel card" role="dialog" aria-label="Session details">
      <div class="spread"><span class="row"><span class="code">${esc(s.code)}</span>${s.type ? `<span class="chip">${esc(s.type)}</span>` : ''}${s.level ? `<span class="chip">${esc(s.level)}</span>` : ''}${status}</span>
        <button class="ghost icon" data-act="close-panel" aria-label="Close">✕</button></div>
      <h2 class="panel-title">${esc(s.title)}</h2>
      <div class="muted">${s.start ? `${fmtDay.format(s.start)} · ${fmtTime.format(s.start)}–${fmtTime.format(s.end)} (${durLabel(mins(s.end - s.start))})` : 'Time TBA'}</div>
      <div class="muted">📍 ${esc([s.venue, s.room].filter(Boolean).join(' · ') || 'Venue TBA')}</div>
      <div class="actions row">${sessionButtons(s.id)}${attendBtn(s.id, s.start)}${repeatsBtn(s.id)}${mapBtn(s.venueKey, [s.venue, s.room].filter(Boolean).join(' · '))}<button data-act="copy-code" data-code="${esc(s.code)}" title="Copy the session code to search the official catalog">Copy code</button></div>
      ${s.speakers ? `<div><h3>Speakers</h3><p>${esc(s.speakers)}</p></div>` : ''}
      <div><h3>Description</h3><p class="abstract-full">${esc(s.abstract || 'No description provided.')}</p></div>
      ${tags.length ? `<dl class="tags">${tags.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>` : ''}
      ${runs.length > 1 ? `<div><h3>All runs of this session (${runs.length})</h3><div class="runs">${runs.map((o) => {
        const f = state.sched.reserved.has(o.id) ? { cls: 'ok', reason: 'booked' } : fitCheck(o, committed);
        return `<div class="run ${o.id === s.id ? 'current' : ''}"><div>${o.id === s.id ? `<b>${esc(o.code)}</b>` : sessLink(o.id, o.code)} · ${o.start ? `${fmtDay.format(o.start)} ${fmtTime.format(o.start)}–${fmtTime.format(o.end)}` : 'TBA'}</div>
          <div class="small muted">${esc(o.venue || '')} · ${o.reservable ? esc(o.availability || 'reservable') : 'walk-up'} <span class="chip ${f.cls}">${esc(f.reason)}</span></div></div>`;
      }).join('')}</div></div>` : ''}
    </aside>`;
}
function closePanel() {
  if (history.state?.fromApp) history.back();
  else { history.replaceState(null, '', `#${state.view}`); renderPanel(); }
}
window.addEventListener('hashchange', renderPanel);
document.addEventListener('click', (ev) => {
  const a = ev.target.closest('a.sess-link');
  if (!a) return;
  ev.preventDefault();
  if (state.repeatsFor) { state.repeatsFor = null; renderRepeats(); } // the panel sits underneath
  history.pushState({ fromApp: true }, '', a.getAttribute('href'));
  renderPanel();
}, true);
window.addEventListener('popstate', renderPanel);
document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && panelId()) closePanel(); });

async function pollSync() {
  await loadStatus(); renderHeader();
  if (state.status.sync?.running) { setTimeout(pollSync, 1500); return; }
  await loadData(); render();
  if (state.status.sync?.error) toast(state.status.sync.error, true);
}

// ---------------- boot ----------------
(async () => {
  try {
    const h = location.hash.slice(1);
    if (['day', 'catalog', 'add', 'walking'].includes(h)) state.view = h;
    await Promise.all([loadStatus(), loadData(), routesReady]);
    render();
    renderPanel();
    if (state.status.sync?.running) pollSync();
    if (location.search.includes('signedin')) { history.replaceState(null, '', '/' + location.hash); toast('Signed in — syncing your catalog and schedule…'); pollSync(); }
  } catch (e) {
    $view.innerHTML = `<div class="card empty"><h2>Couldn't reach the server</h2><p>${esc(e.message)}</p></div>`;
  }
})();

// Offline support (public/sw.js): cache the app and the last data so it opens without signal.
if ('serviceWorker' in navigator) {
  // When an updated service worker takes over (after a deploy), reload once so the new code shows.
  const hadController = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController && !reloaded) { reloaded = true; location.reload(); } });
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

// When the phone wakes or signal returns, quietly fetch fresh data — unless you're mid-edit.
let lastRefresh = Date.now();
async function quietRefresh() {
  if (document.hidden || Date.now() - lastRefresh < 60_000) return;
  if (state.view === 'add' || state.venueMap || document.activeElement?.matches('input, textarea, select')) return;
  lastRefresh = Date.now();
  try { await loadStatus(); await loadData(); rerender(); } catch {}
}
document.addEventListener('visibilitychange', quietRefresh);
window.addEventListener('online', () => { lastRefresh = 0; quietRefresh(); });
