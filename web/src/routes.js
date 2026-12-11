/* Trasy na mapu, které odpovídají skutečnosti.
   1) Linka zmapovaná v OpenStreetMap (relace route=bus/trolleybus/tram…, PTv2) – skutečné ulice, kudy linka jezdí,
      stažená přes Overpass API, vybraná podle čísla linky a toho, jak těsně vede kolem zastávek spoje, a oříznutá
      mezi nástupní a výstupní zastávkou.
   2) Když relace v OSM chybí: trasa z dat mhdGO (dopočítaná po silnicích / kolejích nad OSM).
   Jazykový model trasy nekreslí – souřadnice by si vymýšlel. Zastávky jsou na svých skutečných místech (CIS JŘ / OSM). */
import {MG, D, C} from './core.js';

const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
const cache = new Map();
const dist = (a, b) => MG.dist(a[0], a[1], b[0], b[1]);

/* nejbližší místo na lomené čáře: {d: vzdálenost v m, s: poloha podél čáry v m, i: index úseku, t} */
function project(line, cum, p) {
 let best = {d: 1e12, s: 0, i: 0, t: 0};
 const kx = Math.cos(p[0] * Math.PI / 180) * 111320, ky = 110574;
 for (let i = 0; i < line.length - 1; i++) {
  const ax = (line[i][1] - p[1]) * kx, ay = (line[i][0] - p[0]) * ky, bx = (line[i + 1][1] - p[1]) * kx, by = (line[i + 1][0] - p[0]) * ky;
  const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy; let t = L2 > 0 ? -(ax * dx + ay * dy) / L2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
  const d = Math.hypot(ax + dx * t, ay + dy * t);
  if (d < best.d) best = {d, i, t, s: cum[i] + (cum[i + 1] - cum[i]) * t};
 }
 return best;
}
const cumOf = line => { const c = [0]; for (let i = 1; i < line.length; i++) c.push(c[i - 1] + dist(line[i - 1], line[i])); return c; };
/* složení cest relace do jedné čáry (cesty jsou v relaci za sebou, směr se dorovná podle navazujících konců) */
function stitch(rel) {
 const ways = (rel.members || []).filter(m => m.type === 'way' && m.geometry && m.geometry.length > 1 && !/platform/.test(m.role || '')).map(m => m.geometry.map(q => [q.lat, q.lon]));
 if (!ways.length) return [];
 let line = ways[0].slice();
 if (ways.length > 1) { const n = ways[1], a = line[0], b = line[line.length - 1]; if (Math.min(dist(a, n[0]), dist(a, n[n.length - 1])) < Math.min(dist(b, n[0]), dist(b, n[n.length - 1]))) line.reverse(); }
 for (let k = 1; k < ways.length; k++) {
  let g = ways[k]; const last = line[line.length - 1];
  if (dist(last, g[g.length - 1]) < dist(last, g[0])) g = g.slice().reverse();
  line.push(...(dist(last, g[0]) < 2 ? g.slice(1) : g));
 }
 return line;
}
async function overpass(q) {
 if (cache.has(q)) return cache.get(q);
 const pr = (async () => {
  for (const u of OVERPASS) {
   try {
    const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 12000);
    const r = await fetch(u, {method: 'POST', body: 'data=' + encodeURIComponent(q), headers: {'Content-Type': 'application/x-www-form-urlencoded'}, signal: ctl.signal});
    clearTimeout(to); if (!r.ok) continue;
    return await r.json();
   } catch (_) {}
  }
  throw Error('Overpass nedostupný');
 })();
 cache.set(q, pr); pr.catch(() => cache.delete(q));
 return pr;
}
const MODE = {mhd: 'bus|trolleybus', regio: 'bus', mezi: 'bus|coach', trol: 'trolleybus|bus', tram: 'tram|light_rail', metro: 'subway|light_rail'};
/* geometrie úseku spoje (vzor p od zastávky bi po ai) */
export async function rideGeometry(p, bi, ai) {
 const L = D.ln.get(p.l) || {}, stops = p.s.slice(bi, ai + 1).map(g => { const pl = D.pl.get(g); return pl ? [pl.lat, pl.lon] : null; }).filter(Boolean);
 const out = {pts: null, src: 'shape', stops: p.s.slice(bi, ai + 1).map((g, k) => { const pl = D.pl.get(g); return pl ? {lat: pl.lat, lon: pl.lon, name: D.stName(pl.st), st: pl.st, k: bi + k, req: D.isRequest(p, bi + k)} : null; }).filter(Boolean)};
 const mode = MODE[L.k];
 if (mode && stops.length >= 2) {
  try {
   const refs = [String(L.n || '')].concat((L.cis || []).slice(0, 2)).filter(x => /^[0-9A-Za-z]{1,7}$/.test(x)).map(x => x.replace(/[^0-9A-Za-z]/g, ''));
   let s = 90, w = 180, n = -90, e = -180; for (const [la, lo] of stops) { s = Math.min(s, la); n = Math.max(n, la); w = Math.min(w, lo); e = Math.max(e, lo); }
   const q = '[out:json][timeout:20];relation["type"="route"]["route"~"^(' + mode + ')$"]["ref"~"^(' + refs.join('|') + ')$"](' + [s - .01, w - .015, n + .01, e + .015].map(x => x.toFixed(4)).join(',') + ');out geom;';
   const j = await overpass(q);
   const sample = stops.length <= 8 ? stops : stops.filter((_, i) => i === 0 || i === stops.length - 1 || i % Math.ceil(stops.length / 8) === 0);
   let best = null;
   for (const rel of (j.elements || [])) {
    const line = stitch(rel); if (line.length < 2) continue;
    const cum = cumOf(line), pr = sample.map(st => project(line, cum, st));
    if (pr.some(x => x.d > 90)) continue;
    let monotone = true; for (let i = 1; i < pr.length; i++) if (pr[i].s < pr[i - 1].s - 30) { monotone = false; break; }
    if (!monotone) continue;
    const score = pr.reduce((a, x) => a + x.d, 0) / pr.length;
    if (!best || score < best.score) best = {score, line, cum, a: pr[0], b: pr[pr.length - 1], rel};
   }
   if (best) {
    const {line, a, b} = best;
    const pts = [[line[a.i][0] + (line[a.i + 1][0] - line[a.i][0]) * a.t, line[a.i][1] + (line[a.i + 1][1] - line[a.i][1]) * a.t], ...line.slice(a.i + 1, b.i + 1), [line[b.i][0] + (line[b.i + 1][0] - line[b.i][0]) * b.t, line[b.i][1] + (line[b.i + 1][1] - line[b.i][1]) * b.t]];
    return Object.assign(out, {pts, src: 'osm', relName: best.rel.tags && (best.rel.tags.name || best.rel.tags.ref), relId: best.rel.id});
   }
  } catch (e) { MG.err('overpass', e); }
 }
 const g = await D.shapeOf(p);
 out.pts = g.pts.slice(g.x[bi], g.x[ai] + 1);
 out.src = g.tmp ? 'stops' : (L.k === 'vlak' ? 'rail' : 'shape');
 return out;
}
/* pěší úsek po chodnících (Valhalla nad OSM) */
export async function walkGeometry(a, b) {
 if (MG.dist(a.lat, a.lon, b.lat, b.lon) < 25) return {pts: [[a.lat, a.lon], [b.lat, b.lon]], len: 0};
 try { const r = await C.walkRoute(a, b); return {pts: [[a.lat, a.lon], ...r.pts, [b.lat, b.lon]], len: r.len, time: r.time, man: r.man}; }
 catch (_) { return {pts: [[a.lat, a.lon], [b.lat, b.lon]], len: MG.dist(a.lat, a.lon, b.lat, b.lon), straight: true}; }
}
export const SRC_TXT = {osm: 'trasa linky zmapovaná v OpenStreetMap', shape: 'trasa dopočítaná po silnicích (OpenStreetMap)', rail: 'trasa po kolejích (OpenStreetMap)', stops: 'spojnice zastávek (trasa se načítá)'};
