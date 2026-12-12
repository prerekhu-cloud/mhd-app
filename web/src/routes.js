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
/* ---------- dopočítané trasy bez „zajížděk tam a zpět“ ----------
   Trasa dopočítaná po silnicích se u některých zastávek otočí a vrací stejnou ulicí, i když autobus ve skutečnosti
   objede blok nebo smyčku. Takový úsek se přepočítá autobusovou trasou (Valhalla nad OSM) přes zastávku
   „bez otáčení“ a se směrem jízdy; výsledek se použije, jen když není nesmyslně delší a sám se neotáčí
   (u skutečné slepé ulice tak zůstane původní trasa). Výsledky se pamatují v zařízení. */
const BUSK = new Set(['mhd', 'regio', 'mezi', 'trol']);
const brg = (a, b) => { const kx = Math.cos(a[0] * Math.PI / 180); return (Math.atan2((b[1] - a[1]) * kx, b[0] - a[0]) * 180 / Math.PI + 360) % 360; };
const dec6 = (s) => { const out = []; let i = 0, la = 0, lo = 0; while (i < s.length) { for (let w = 0; w < 2; w++) { let sh = 0, r = 0, b; do { b = s.charCodeAt(i++) - 63; r |= (b & 31) << sh; sh += 5; } while (b >= 32); const d = r & 1 ? ~(r >> 1) : r >> 1; if (w) lo += d; else la += d; } out.push([la / 1e6, lo / 1e6]); } return out; };
const enc5 = pts => { let o = '', pa = 0, pb = 0; const e = v => { v = v < 0 ? ~(v << 1) : v << 1; let s = ''; while (v >= 32) { s += String.fromCharCode((32 | (v & 31)) + 63); v >>= 5; } return s + String.fromCharCode(v + 63); }; for (const [la, lo] of pts) { const a = Math.round(la * 1e5), b = Math.round(lo * 1e5); o += e(a - pa) + e(b - pb); pa = a; pb = b; } return o; };
function spursOf(g, cum) {
 const out = []; let i = 0;
 while (i < g.length) {
  let best = -1;
  for (let k = i + 1; k < g.length; k++) {
   const dd = cum[k] - cum[i]; if (dd > 900) break;
   if (dd > 50 && dist(g[i], g[k]) < 15) { let far = 0; for (let m = i; m <= k; m++) far = Math.max(far, dist(g[i], g[m])); if (far > 25) best = k; }
  }
  if (best > 0) { out.push([i, best]); i = best; } else i++;
 }
 return out;
}
const sharpTurn = q => { for (let i = 1; i < q.length - 1; i++) { if (dist(q[i - 1], q[i]) < 2 || dist(q[i], q[i + 1]) < 2) continue; if (Math.abs(((brg(q[i], q[i + 1]) - brg(q[i - 1], q[i]) + 540) % 360) - 180) > 150) return true; } return false; };
let spurDB = null;
const sdb = () => spurDB || (spurDB = MG.store.get('spur1', {}) || {});
let sdbT = 0;
const sdbSave = () => { clearTimeout(sdbT); sdbT = setTimeout(() => { try { const k = Object.keys(spurDB); if (k.length > 400) for (const x of k.slice(0, k.length - 300)) delete spurDB[x]; MG.store.set('spur1', spurDB); } catch (_) {} }, 500); };
async function reroute(P, cum, x, kp, kn) {
 const at = s => { let i = 0; while (i < cum.length - 1 && cum[i] < s) i++; return P[i]; };
 const loc = (k, type, h) => ({lat: +P[x[k]][0].toFixed(6), lon: +P[x[k]][1].toFixed(6), type, heading: Math.round(h), heading_tolerance: 60});
 const locs = [loc(kp, 'break', brg(P[x[kp]], at(cum[x[kp]] + 25)))];
 for (let t = kp + 1; t < kn; t++) locs.push(loc(t, 'through', brg(at(cum[x[t]] - 20), P[x[t]])));
 locs.push(loc(kn, 'break', brg(at(cum[x[kn]] - 25), P[x[kn]])));
 const key = locs.map(l => l.lat.toFixed(4) + ',' + l.lon.toFixed(4)).join(';'), db = sdb();
 if (key in db) return db[key] ? MG.decode(db[key]) : null;
 try {
  const q = {locations: locs, costing: 'bus', directions_type: 'none'};
  const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 9000);
  const r = await fetch('https://valhalla1.openstreetmap.de/route?json=' + encodeURIComponent(JSON.stringify(q)), {signal: ctl.signal}); clearTimeout(to);
  if (!r.ok) { if (r.status === 400) { db[key] = 0; sdbSave(); } return null; }
  const j = await r.json(); let pts = [];
  for (const lg of j.trip.legs) { const d = dec6(lg.shape); pts = pts.concat(pts.length ? d.slice(1) : d); }
  const nl = j.trip.summary.length * 1000, orig = cum[x[kn]] - cum[x[kp]];
  const ok = pts.length > 1 && nl <= orig * 1.8 + 400 && !sharpTurn(pts);
  db[key] = ok ? enc5(pts) : 0; sdbSave();
  return ok ? MG.decode(enc5(pts)) : null;
 } catch (_) { return null; }
}
const fixCache = new Map();
export function fixedShape(p) {
 if (fixCache.has(p.i)) return fixCache.get(p.i);
 const pr = (async () => {
  const g = await D.shapeOf(p), L = D.ln.get(p.l) || {};
  if (g.tmp || !BUSK.has(L.k) || !g.pts || g.pts.length < 3) return g;
  const P = g.pts, x = g.x, cum = Array.from(g.cd), pieces = [];
  for (const [a, b] of spursOf(P, cum)) {
   let kp = -1, kn = -1; for (let k = 0; k < x.length; k++) { if (x[k] <= a) kp = k; if (x[k] >= b && kn < 0) kn = k; }
   if (kp < 0 || kn < 0 || kn - kp < 2) continue;                          /* zajížďka bez zastávky – nech být */
   if (pieces.length && kp < pieces[pieces.length - 1].kn) continue;       /* překryv s předchozí */
   pieces.push({kp, kn});
  }
  if (!pieces.length) return g;
  const res = await Promise.all(pieces.map(pc => reroute(P, cum, x, pc.kp, pc.kn)));
  const segs = []; for (let k = 0; k < x.length - 1; k++) segs.push(P.slice(x[k], x[k + 1] + 1));
  let changed = false;
  pieces.forEach((pc, n) => {
   const R = res[n]; if (!R) return; changed = true;
   const cuts = [0]; let from = 0;
   for (let t = pc.kp + 1; t < pc.kn; t++) {                               /* rozdělit u zastávek uvnitř úseku */
    const tp = P[x[t]]; let bi = from, bd = 1e12;
    for (let q = from; q < R.length; q++) { const d = dist(R[q], tp); if (d < bd) { bd = d; bi = q; } else if (bd < 30 && d > bd + 60) break; }
    cuts.push(bi); from = bi;
   }
   cuts.push(R.length - 1);
   for (let t = pc.kp; t < pc.kn; t++) segs[t] = R.slice(cuts[t - pc.kp], cuts[t - pc.kp + 1] + 1);
  });
  if (!changed) return g;
  const pts = [segs[0][0]], X = [0];
  for (const s of segs) { for (let q = dist(s[0], pts[pts.length - 1]) < 1 ? 1 : 0; q < s.length; q++) pts.push(s[q]); X.push(pts.length - 1); }
  return {pts, x: X, tmp: false, fixed: true};
 })();
 fixCache.set(p.i, pr); pr.catch(() => fixCache.delete(p.i));
 return pr;
}
const within = (pr, ms) => Promise.race([pr, new Promise(ok => setTimeout(() => ok(null), ms))]);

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
 const g = (await within(fixedShape(p), 7000)) || await D.shapeOf(p);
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
