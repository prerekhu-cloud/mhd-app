/* Trasy na mapu, které odpovídají skutečnosti – geometrie je v datech mhdGO (shp/<dlaždice>.json):
   1) kde je linka zmapovaná v OpenStreetMap (relace route=bus/trolleybus/tram…), vede trasa po ní
      (pipeline/osm_routes.py – po úsecích mezi zastávkami, bez děr a zajížděk; vzor má pak p.rel = id relace),
   2) jinak trasa dopočítaná po silnicích / kolejích nad OSM, bez zrušených, polních a zakázaných cest.
   Jazykový model trasy nekreslí – souřadnice by si vymýšlel. Zastávky jsou na svých skutečných místech (CIS JŘ / OSM). */
import {MG, D, C} from './core.js';

const dist = (a, b) => MG.dist(a[0], a[1], b[0], b[1]);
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
  if (g.tmp || p.rel || !BUSK.has(L.k) || !g.pts || g.pts.length < 3) return g;   /* trasa z relace OSM: zajížďky jsou skutečné */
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

/* geometrie úseku spoje (vzor p od zastávky bi po ai) */
export async function rideGeometry(p, bi, ai, wait) {   /* wait: jak dlouho čekat na opravenou trasu (jinak hned základní) */
 const L = D.ln.get(p.l) || {};
 const g = (await within(fixedShape(p), wait || 7000)) || await D.shapeOf(p);
 /* x = index bodu trasy, kde je zastávka (pro jízdu vozidlem) */
 const out = {pts: null, src: 'shape', stops: p.s.slice(bi, ai + 1).map((pg, k) => { const pl = D.pl.get(pg); return pl ? {lat: pl.lat, lon: pl.lon, name: D.stName(pl.st), st: pl.st, k: bi + k, req: D.isRequest(p, bi + k), x: g.x[bi + k] - g.x[bi]} : null; }).filter(Boolean)};
 out.pts = g.pts.slice(g.x[bi], g.x[ai] + 1);
 out.src = g.tmp ? 'stops' : p.rel ? 'osm' : (L.k === 'vlak' ? 'rail' : 'shape');
 return out;
}
/* pěší úsek po chodnících (Valhalla nad OSM) */
/* pěší trasa po chodnících (Mapbox, záložně Valhalla / OSRM nad OpenStreetMap). Dotazy jdou po jednom a při
   nezdaru se jednou zopakují – veřejné servery odmítají více souběžných dotazů a pak zbyla jen přímka. */
let WQ = Promise.resolve();
export function walkGeometry(a, b) {
 if (MG.dist(a.lat, a.lon, b.lat, b.lon) < 25) return Promise.resolve({pts: [[a.lat, a.lon], [b.lat, b.lon]], len: 0});
 const run = async () => {
  for (let t = 0; t < 2; t++) {
   try { const r = await C.walkRoute(a, b); return {pts: [[a.lat, a.lon], ...r.pts, [b.lat, b.lon]], len: r.len, time: r.time, man: r.man}; }
   catch (_) { if (!t) await new Promise(ok => setTimeout(ok, 1300)); }
  }
  return {pts: [[a.lat, a.lon], [b.lat, b.lon]], len: MG.dist(a.lat, a.lon, b.lat, b.lon), straight: true};
 };
 const p = WQ.then(run, run); WQ = p.catch(() => {}); return p;
}
export const SRC_TXT = {osm: 'trasa linky zmapovaná v OpenStreetMap', shape: 'trasa dopočítaná po silnicích (OpenStreetMap)', rail: 'trasa po kolejích (OpenStreetMap)', stops: 'spojnice zastávek (trasa se načítá)'};
