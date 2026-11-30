// Precomputes walking routes between every pair of venues from OpenStreetMap data
// and writes public/routes.json ({ "a|b": { m, path: [[lat,lng],...] } }), keys in VENUES order.
// The map draws these instead of straight lines. Re-run only if venues or pins change.
//
// Usage: node scripts/build-routes.mjs [osm.json]
//   Without an argument it downloads walkable ways for the Strip from the Overpass API.
// Route data © OpenStreetMap contributors (ODbL).
import fs from 'node:fs/promises';

const ROOT = new URL('../', import.meta.url);
const BBOX = [36.085, -115.19, 36.137, -115.155]; // S, W, N, E
const QUERY = `[out:json][timeout:120];way["highway"~"footway|pedestrian|path|steps|corridor|living_street|residential|service|tertiary|secondary|primary|unclassified|trunk"](${BBOX.join(',')});out geom;`;
const MIRRORS = ['https://overpass-api.de/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];

// Extra doors per venue. Buildings have no indoor paths in OSM, so a footbridge that ends at a
// wall (e.g. Venetian Expo ↔ Sphere) is a dead end. Each door is linked to the venue pin by an
// "indoor" walk (straight line × INDOOR) and snapped to the path network.
const DOORS = {
  venetian: [[36.12243, -115.16577]], // Venetian Expo end of the Sphere footbridge
  sphere: [[36.12161, -115.16293]],   // Sphere end of the same bridge
};
const INDOOR = 1.15;

// Walking preference: dedicated paths beat walking beside big roads.
const COST = { footway: 1, pedestrian: 1, path: 1, steps: 1.2, corridor: 1, living_street: 1.1, service: 1.3, residential: 1.2, unclassified: 1.3, tertiary: 1.4, secondary: 1.6, primary: 1.8, trunk: 2.5 };

async function loadOSM(file) {
  if (file) return JSON.parse(await fs.readFile(file, 'utf8'));
  for (const url of MIRRORS) {
    const r = await fetch(url, { method: 'POST', body: new URLSearchParams({ data: QUERY }), headers: { 'user-agent': 'reinvent-planner route precompute' } }).catch(() => null);
    if (r?.ok) return r.json();
    console.warn(`  ${url} → ${r?.status ?? 'network error'}, trying next mirror`);
  }
  throw new Error('All Overpass mirrors failed; download the query manually and pass the file.');
}

// Venue keys (in order) and pin positions are read from public/app.js so there's one source of truth.
async function loadVenues() {
  const src = await fs.readFile(new URL('public/app.js', ROOT), 'utf8');
  const order = [...src.slice(0, src.indexOf('];')).matchAll(/key: '([a-z0-9]+)'/g)].map((m) => m[1]);
  const block = src.match(/const VENUE_POS = \{([\s\S]*?)\};/)[1];
  const pos = Object.fromEntries([...block.matchAll(/([a-z0-9]+): \[([-\d.]+), ([-\d.]+)\]/g)].map((m) => [m[1], [+m[2], +m[3]]]));
  return { order: order.filter((k) => pos[k]), pos };
}

const R = 6371000, rad = Math.PI / 180;
function dist([a, b], [c, d]) {
  const x = (d - b) * rad * Math.cos(((a + c) / 2) * rad), y = (c - a) * rad;
  return Math.hypot(x, y) * R;
}

function buildGraph(osm) {
  const nodes = new Map(); // id -> { p, edges: [[id, cost, meters]] }
  for (const w of osm.elements || []) {
    if (w.type !== 'way' || !w.geometry || !w.nodes) continue;
    const t = w.tags || {};
    if (t.foot === 'no' || t.access === 'private' || t.access === 'no' || t.area === 'yes') continue;
    if (t.highway === 'trunk' && !t.sidewalk) continue;
    const k = COST[t.highway] ?? 1.5;
    for (let i = 0; i < w.nodes.length; i++) {
      const id = w.nodes[i], p = [w.geometry[i].lat, w.geometry[i].lon];
      if (!nodes.has(id)) nodes.set(id, { p, edges: [] });
      if (i) {
        const prev = w.nodes[i - 1], m = dist(nodes.get(prev).p, p);
        nodes.get(prev).edges.push([id, m * k, m]);
        nodes.get(id).edges.push([prev, m * k, m]);
      }
    }
  }
  return nodes;
}

// Keep only the largest connected component so venues don't snap to an isolated fragment.
function largestComponent(nodes) {
  const seen = new Set(); let best = [];
  for (const id of nodes.keys()) {
    if (seen.has(id)) continue;
    const comp = [], stack = [id]; seen.add(id);
    while (stack.length) { const n = stack.pop(); comp.push(n); for (const [m] of nodes.get(n).edges) if (!seen.has(m)) { seen.add(m); stack.push(m); } }
    if (comp.length > best.length) best = comp;
  }
  return new Set(best);
}

class Heap {
  a = [];
  push(x) { const a = this.a; a.push(x); let i = a.length - 1; while (i) { const p = (i - 1) >> 1; if (a[p][0] <= a[i][0]) break; [a[p], a[i]] = [a[i], a[p]]; i = p; } }
  pop() { const a = this.a, top = a[0], last = a.pop(); if (a.length) { a[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let s = i; if (l < a.length && a[l][0] < a[s][0]) s = l; if (r < a.length && a[r][0] < a[s][0]) s = r; if (s === i) break; [a[s], a[i]] = [a[i], a[s]]; i = s; } } return top; }
  get size() { return this.a.length; }
}
function dijkstra(nodes, src) {
  const cost = new Map([[src, 0]]), prev = new Map(), h = new Heap(); h.push([0, src]);
  while (h.size) {
    const [c, n] = h.pop();
    if (c > cost.get(n)) continue;
    for (const [m, w] of nodes.get(n).edges) { const nc = c + w; if (nc < (cost.get(m) ?? Infinity)) { cost.set(m, nc); prev.set(m, n); h.push([nc, m]); } }
  }
  return prev;
}

// Douglas–Peucker in metres (local flat projection), to keep routes.json small.
function simplify(pts, tol = 4) {
  if (pts.length < 3) return pts;
  const k = Math.cos(pts[0][0] * rad) * rad * R, xy = pts.map(([la, lo]) => [lo * k, la * rad * R]);
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop(); let idx = -1, max = tol;
    const [ax, ay] = xy[s], [bx, by] = xy[e], dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy);
    for (let i = s + 1; i < e; i++) {
      const [px, py] = xy[i];
      const d = len < 0.01 ? Math.hypot(px - ax, py - ay) : Math.abs(dy * (px - ax) - dx * (py - ay)) / len;
      if (d > max) { max = d; idx = i; }
    }
    if (idx > 0) { keep[idx] = 1; stack.push([s, idx], [idx, e]); }
  }
  return pts.filter((_, i) => keep[i]);
}
const round = ([a, b]) => [+a.toFixed(5), +b.toFixed(5)];

const osm = await loadOSM(process.argv[2]);
const { order, pos } = await loadVenues();
const all = buildGraph(osm);
const main = largestComponent(all);
const nodes = new Map([...all].filter(([id]) => main.has(id)));
console.log(`  graph: ${nodes.size.toLocaleString()} nodes (of ${all.size.toLocaleString()})`);

// Each venue becomes a virtual node linked to the nearest path node from its pin and from each door.
const nearest = (p) => { let best, bd = Infinity; for (const [id, n] of nodes) { if (typeof id === 'string') continue; const d = dist(p, n.p); if (d < bd) { bd = d; best = id; } } return [best, bd]; };
const snap = {};
for (const k of order) {
  const id = `venue:${k}`, v = { p: pos[k], edges: [] };
  nodes.set(id, v);
  for (const door of [pos[k], ...(DOORS[k] || [])]) {
    const [n, d] = nearest(door);
    if (d > 120) console.warn(`  ${k}: nearest path is ${Math.round(d)} m from ${door}`);
    const m = dist(pos[k], door) + d, cost = dist(pos[k], door) * INDOOR + d;
    v.edges.push([n, cost, m]);
    nodes.get(n).edges.push([id, cost, m]);
  }
  snap[k] = id;
}

const routes = {};
for (let i = 0; i < order.length; i++) {
  const a = order[i], prev = dijkstra(nodes, snap[a]);
  for (let j = i + 1; j < order.length; j++) {
    const b = order[j], path = [];
    for (let n = snap[b]; n !== undefined; n = n === snap[a] ? undefined : prev.get(n)) path.push(nodes.get(n).p);
    if (path.at(-1) !== nodes.get(snap[a]).p) { console.warn(`  no route ${a}|${b}`); continue; }
    path.reverse();
    const full = path;
    let m = 0; for (let x = 1; x < full.length; x++) m += dist(full[x - 1], full[x]);
    routes[`${a}|${b}`] = { m: Math.round(m), path: simplify(full).map(round) };
  }
}
await fs.writeFile(new URL('public/routes.json', ROOT), JSON.stringify({ source: '© OpenStreetMap contributors (ODbL)', builtAt: new Date().toISOString(), routes }));
const size = (await fs.stat(new URL('public/routes.json', ROOT))).size;
console.log(`  wrote public/routes.json — ${Object.keys(routes).length} routes, ${(size / 1024).toFixed(0)} KB`);
