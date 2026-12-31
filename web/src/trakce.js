/* trakční vedení pro 3D mapu (data/trakce.json z OSM, pipeline/trakce.py):
   – kreslení drátů nad tramvajovými tratěmi, elektrizovanými železnicemi a trolejbusovými ulicemi (trolej.json),
   – je vlak elektrický, nebo motorový? Podle toho, zda jeho stanice leží na elektrizované trati. */
import {MG, D} from './core.js';
import {setElec} from './models3d.js';

const CELL = .01;                                  /* mřížka asi 1,1 × 0,7 km */
let P = null, EL = null, LINES = null;
const key = (a, b) => a * 100000 + b;
const bbOf = (pts) => { let a = 90, b = 180, c = -90, d = -180; for (const q of pts) { if (q[0] < a) a = q[0]; if (q[0] > c) c = q[0]; if (q[1] < b) b = q[1]; if (q[1] > d) d = q[1]; } return [a, b, c, d]; };

export const trakceReady = () => !!LINES;
export function loadTrakce() {
 return P || (P = MG.fetchJSON('trakce.json').then(j => {
  const g = new Map(), lines = [];
  for (const [kind, arr] of [['tram', j && j.tram], ['el', j && j.el]]) for (const s of arr || []) {
   const pts = MG.decode(s); if (pts.length < 2) continue;
   lines.push({k: kind, pts, bb: bbOf(pts)});
   if (kind !== 'el') continue;
   for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], seg = [a[0], a[1], b[0], b[1]];
    for (let x = Math.floor(Math.min(a[0], b[0]) / CELL); x <= Math.floor(Math.max(a[0], b[0]) / CELL); x++)
     for (let y = Math.floor(Math.min(a[1], b[1]) / CELL); y <= Math.floor(Math.max(a[1], b[1]) / CELL); y++) { const k = key(x, y), c = g.get(k); if (c) c.push(seg); else g.set(k, [seg]); }
   }
  }
  EL = g; LINES = lines; cache.clear(); MG.emit('trakce'); return lines;
 }).catch(e => { P = null; throw e; }));
}
/* vzdálenost k nejbližší elektrizované koleji (m), do ~1 km; Infinity = žádná */
function elDist(lat, lon) {
 const kx = Math.cos(lat * Math.PI / 180) * 111320, ky = 110540, a = Math.floor(lat / CELL), b = Math.floor(lon / CELL);
 let best = Infinity;
 for (let x = a - 1; x <= a + 1; x++) for (let y = b - 1; y <= b + 1; y++) {
  const c = EL.get(key(x, y)); if (!c) continue;
  for (const s of c) {
   const ax = (s[1] - lon) * kx, ay = (s[0] - lat) * ky, dx = (s[3] - s[1]) * kx, dy = (s[2] - s[0]) * ky, L2 = dx * dx + dy * dy;
   const t = L2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L2)) : 0, d = Math.hypot(ax + t * dx, ay + t * dy);
   if (d < best) best = d;
  }
 }
 return best;
}
/* spoj vlaku: true = všechny stanice v Česku leží u elektrizované koleje, false = žádná (nebo skoro žádná),
   'mix' = část trasy je bez drátů (stanice dál než 400 m od elektrizované koleje) – rozhodne aktuální místo.
   Stanice za hranicí se nepočítají, data o trakci jsou jen za Česko. */
const cache = new Map(), near = new Map();
function railOf(p) {
 if (!p || !p.s || p.s.length < 2) return null;
 const k = p.i != null ? p.i : p; let v = cache.get(k); if (v !== undefined) return v;
 let n = 0, far = 0;
 for (const g of p.s) { const q = D.pl.get(g); if (!q || (D.okresAt && D.okresAt(q.lat, q.lon) < 0)) continue; n++; if (elDist(q.lat, q.lon) > 400) far++; }
 v = !n ? null : !far ? true : far >= n - 1 ? false : 'mix'; cache.set(k, v); return v;
}
/* pos = [lat, lon] vozidla; bez polohy je trasa zčásti bez drátů raději dieselová */
export function electricOf(p, pos, key) {
 if (!EL) return null;
 const v = railOf(p); if (v === true || v === false) return v;
 const ok = pos && isFinite(pos[0]) && isFinite(pos[1]) && !(D.okresAt && D.okresAt(pos[0], pos[1]) < 0);
 if (!ok) return v === 'mix' ? false : null;
 /* místo se posuzuje znovu až po 200 m – model se u hranice drátů nepřepíná sem a tam */
 const k = key || p, c = k && near.get(k); if (c && MG.dist(c[0], c[1], pos[0], pos[1]) < 200) return c[2];
 const r = elDist(pos[0], pos[1]) <= 150; if (k) { if (near.size > 800) near.clear(); near.set(k, [pos[0], pos[1], r]); } return r;
}
/* úsek trasy (průlet): bez drátů kdekoli v Česku → diesel; mimo Česko null */
export function electricPts(pts) {
 if (!EL || !pts || !pts.length) return null;
 let n = 0, far = 0; const st = Math.max(1, Math.floor(pts.length / 40));
 for (let i = 0; i < pts.length; i += st) { const q = pts[i]; if (D.okresAt && D.okresAt(q[0], q[1]) < 0) continue; n++; if (elDist(q[0], q[1]) > 400) far++; }
 return n < 2 ? null : far / n < .06;
}
setElec(electricOf);
/* dráty ve výřezu pro 3D mapu (GeoJSON): tramvaj, železnice; k = druh (výška drátu podle něj) */
export function wiresGeo(bb, trol) {
 const out = [], inB = (q) => !(q[2] < bb[0] || q[0] > bb[2] || q[3] < bb[1] || q[1] > bb[3]);
 for (const L of LINES || []) if (inB(L.bb)) out.push({type: 'Feature', properties: {k: L.k}, geometry: {type: 'LineString', coordinates: L.pts.map(q => [q[1], q[0]])}});
 for (const pts of trol || []) out.push({type: 'Feature', properties: {k: 'trol'}, geometry: {type: 'LineString', coordinates: pts.map(q => [q[1], q[0]])}});
 return {type: 'FeatureCollection', features: out};
}
