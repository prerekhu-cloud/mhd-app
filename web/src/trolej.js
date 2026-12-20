/* trolejové vedení z OpenStreetMap (data/trolej.json, pipeline/trolej.py): je vozidlo pod trolejí?
   Trolejbus má pod trolejí sběrače nahoře, na úsecích bez trolejí (jízda na baterie) dole. */
import {MG} from './core.js';

const CELL = .002;                    /* mřížka asi 220 × 145 m */
let G = null, P = null, LN = [];
const key = (a, b) => a * 100000 + b;

export const wiresReady = () => !!G;
export function loadWires() {
 return P || (P = MG.fetchJSON('trolej.json').then(j => {
  const g = new Map();
  LN = [];
  for (const s of (j && j.l) || []) {
   const pts = MG.decode(s);
   if (pts.length > 1) { let a = 90, b = 180, c = -90, d = -180; for (const q of pts) { if (q[0] < a) a = q[0]; if (q[0] > c) c = q[0]; if (q[1] < b) b = q[1]; if (q[1] > d) d = q[1]; } LN.push({pts, bb: [a, b, c, d]}); }
   for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], seg = [a[0], a[1], b[0], b[1]];
    const la0 = Math.floor(Math.min(a[0], b[0]) / CELL), la1 = Math.floor(Math.max(a[0], b[0]) / CELL);
    const lo0 = Math.floor(Math.min(a[1], b[1]) / CELL), lo1 = Math.floor(Math.max(a[1], b[1]) / CELL);
    for (let x = la0; x <= la1; x++) for (let y = lo0; y <= lo1; y++) { const k = key(x, y); const c = g.get(k); if (c) c.push(seg); else g.set(k, [seg]); }
   }
  }
  G = g; MG.emit('trolej'); return g;
 }).catch(e => { P = null; throw e; }));
}
/* trolejové úseky ve výřezu [jih, západ, sever, východ] – pro kreslení drátů ve 3D */
export const trolLinesIn = (bb) => LN.filter(L => !(L.bb[2] < bb[0] || L.bb[0] > bb[2] || L.bb[3] < bb[1] || L.bb[1] > bb[3])).map(L => L.pts);
/* vzdálenost k nejbližšímu troleji v metrech (do ~200 m), jinak Infinity; null = data ještě nejsou */
export function wireDist(lat, lon) {
 if (!G) return null;
 const kx = Math.cos(lat * Math.PI / 180) * 111320, ky = 110540, a = Math.floor(lat / CELL), b = Math.floor(lon / CELL);
 let best = Infinity;
 for (let x = a - 1; x <= a + 1; x++) for (let y = b - 1; y <= b + 1; y++) {
  const c = G.get(key(x, y)); if (!c) continue;
  for (const s of c) {
   const ax = (s[1] - lon) * kx, ay = (s[0] - lat) * ky, dx = (s[3] - s[1]) * kx, dy = (s[2] - s[0]) * ky, L2 = dx * dx + dy * dy;
   const t = L2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L2)) : 0, d = Math.hypot(ax + t * dx, ay + t * dy);
   if (d < best) best = d;
  }
 }
 return best;
}
/* tyče nahoru / dolů s hysterezí (na křižovatkách a u nepřesné polohy neblikají) */
const state = new Map();
export function polesUp(id, lat, lon) {
 const d = wireDist(lat, lon), was = state.get(id);
 if (d == null) return was != null ? was : true;              /* než se data načtou: nahoře (většina jízd) */
 const up = was == null ? d <= 25 : was ? d <= 40 : d <= 18;
 state.set(id, up); if (state.size > 4000) state.clear();
 return up;
}
/* je úsek trasy (vzdálenosti d0 až d1, at(d) → [lat, lon]) převážně pod trolejí? null = data ještě nejsou.
   Podle toho trolejbus v zastávce před úsekem zvedne, nebo stáhne sběrače. */
export function segUnderWire(at, d0, d1) {
 if (!G) return null;
 const n = Math.max(2, Math.ceil(Math.abs(d1 - d0) / 20)); let k = 0;
 for (let i = 0; i <= n; i++) { const q = at(d0 + (d1 - d0) * i / n); const w = q ? wireDist(q[0], q[1]) : Infinity; if (w <= 25) k++; }
 return k / (n + 1) >= .5;
}
