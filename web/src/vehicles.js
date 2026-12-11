/* vozidla pro mapu: spoje, které právě jedou ve výřezu (jízdní řád), poloha a zpoždění ze živých dat */
import {MG, D, C} from './core.js';

let pats = null, ver = 0;
const bbox = (p) => { if (p._bb) return p._bb; let a = 90, b = 180, c = -90, d = -180; for (const g of p.s) { const q = D.pl.get(g); if (!q) continue; if (q.lat < a) a = q.lat; if (q.lat > c) c = q.lat; if (q.lon < b) b = q.lon; if (q.lon > d) d = q.lon; } return (p._bb = [a - .01, b - .015, c + .01, d + .015]); };
export function activeIn(S, W, N, E, opt) {
 opt = opt || {};
 if (!pats || ver !== D.pt.size) { pats = [...D.pt.values()]; ver = D.pt.size; }
 const c = C.clk(), out = [];
 for (const p of pats) {
  const bb = bbox(p); if (bb[2] < S || bb[0] > N || bb[3] < W || bb[1] > E) continue;
  const L = D.ln.get(p.l); if (!L) continue; if (opt.trainsOnly && L.k !== 'vlak') continue;
  const T = p.T, nt = p.nt;
  for (let dd = 0; dd <= 1; dd++) {
   const mm = c.m + dd * 1440, day = c.day - dd;
   let lo = 0, hi = nt; while (lo < hi) { const mid = (lo + hi) >> 1; if (T[3 * mid] <= mm) lo = mid + 1; else hi = mid; }
   for (let j = lo - 1; j >= 0; j--) {
    const st = T[3 * j]; if (st < mm - p.dur - 45) break;
    const prof = T[3 * j + 1], end = st + p.arr[prof][p.arr[prof].length - 1];
    if (end < mm - .5 || st - 1.5 > mm) continue;
    if (!D.svcOn(T[3 * j + 2], day)) continue;
    out.push(C.mkInst(p, j, day));
   }
  }
 }
 return out;
}
/* poloha a zpoždění; vrací jen vozidla ve výřezu (max. cap nejbližších ke středu) */
export function placeAll(insts, b, center, cap) {
 const live = C.liveOf(insts);
 const res = [];
 for (const it of insts) {
  const v = live.get(it.key), x = C.delayOf(it, v), dl = x && x.d > 0 ? x.d : 0;
  const pos = D.tripPos(it.p, it.prof, it.m - it.start - dl);
  const lat = v && isFinite(v.lat) ? v.lat : pos.lat, lon = v && isFinite(v.lon) ? v.lon : pos.lng != null ? pos.lng : pos.lon;
  if (lat < b[0] || lat > b[2] || lon < b[1] || lon > b[3]) continue;
  res.push(Object.assign(it, {lat, lon, pos, x, live: v || null, dl}));
 }
 if (center && res.length > cap) { res.forEach(it => it._dc = MG.dist(center[0], center[1], it.lat, it.lon) * (it.L.k === 'vlak' ? .6 : 1)); res.sort((a, b2) => a._dc - b2._dc); res.length = cap; }
 return res;
}
