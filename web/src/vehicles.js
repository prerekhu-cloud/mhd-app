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
  if (opt.lines && !opt.lines.has(p.l)) continue;                       /* zobrazená trasa: jen její linky */
  const L = D.ln.get(p.l); if (!L) continue; if (opt.trainsOnly && L.k !== 'vlak') continue;
  const T = p.T, nt = p.nt;
  for (let dd = 0; dd <= 1; dd++) {
   const mm = c.m + dd * 1440, day = c.day - dd;
   let lo = 0, hi = nt; while (lo < hi) { const mid = (lo + hi) >> 1; if (T[3 * mid] <= mm + 15) lo = mid + 1; else hi = mid; }
   for (let j = lo - 1; j >= 0; j--) {
    const st = T[3 * j]; if (st < mm - p.dur - 45) break;
    const prof = T[3 * j + 1], end = st + p.arr[prof][p.arr[prof].length - 1];
    /* i spoje se zpožděním po plánovaném konci a vozy čekající na výchozí zastávce – aby se živá poloha měla s čím spárovat;
       bez živé polohy se kreslí jen spoje v jízdním okně (placeAll) */
    if (end < mm - 40 || st - 15 > mm) continue;
    if (!D.svcOn(T[3 * j + 2], day)) continue;
    const it = C.mkInst(p, j, day); it.wide = end < mm - .5 || st - 1.5 > mm; out.push(it);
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
  const v = live.get(it.key); if (!v && it.wide) continue;
  const x = C.delayOf(it, v), dl = x && x.d > 0 ? x.d : 0;
  const pos = D.tripPos(it.p, it.prof, it.m - it.start - dl);
  const lat = v && isFinite(v.lat) ? v.lat : pos.lat, lon = v && isFinite(v.lon) ? v.lon : pos.lng != null ? pos.lng : pos.lon;
  if (lat < b[0] || lat > b[2] || lon < b[1] || lon > b[3]) continue;
  res.push(Object.assign(it, {lat, lon, pos, x, live: v || null, dl}));
 }
 if (center && res.length > cap) { res.forEach(it => it._dc = MG.dist(center[0], center[1], it.lat, it.lon) * (it.L.k === 'vlak' ? .6 : 1)); res.sort((a, b2) => a._dc - b2._dc); res.length = cap; }
 return res;
}
/* všechna vozidla ve výřezu: spoje z jízdního řádu (poloha a zpoždění živě, jinak odhad)
   + živá vozidla, která se se spojem spárovat nepodařilo (aby na mapě byla opravdu všechna) */
const EXTRA_L = {k: 'mhd', n: '?', c: '#5f6b7a', tc: '#ffffff'};
/* stálé označení živého vozu bez evidenčního čísla: týž zdroj, linka a směr a nejbližší předchozí poloha (do 1,5 km) –
   jinak by se klíč měnil s polohou a vozidlo by na mapě mizelo a znovu se objevovalo */
const XK = new Map(); let xkN = 0, xkPass = 0;
function stableKey(v) {
 const base = (v.src || '') + ':' + (v.line || '') + ':' + (v.head || ''), now = Date.now();
 let arr = XK.get(base); if (!arr) XK.set(base, arr = []);
 let best = null, bd = 1500;
 for (const e of arr) { if (e.pass === xkPass) continue; const d = MG.dist(e.lat, e.lon, v.lat, v.lon); if (d < bd) { bd = d; best = e; } }
 if (!best) { best = {k: base + '#' + (++xkN)}; arr.push(best); }
 best.lat = v.lat; best.lon = v.lon; best.t = now; best.pass = xkPass;
 if (arr.length > 8) XK.set(base, arr.filter(e => now - e.t < 300000));
 return best.k;
}
export function vehiclesIn(b, center, cap, opt) {
 opt = opt || {};
 const ins = activeIn(b[0], b[1], b[2], b[3], opt), its = placeAll(ins, b, center, cap);
 const LV = MG.live; if (!LV || !LV.on || opt.lines) return its;
 const used = new Set(); for (const it of its) if (it.live) used.add(it.live);
 /* spárované, ale mimo limit počtu – nekreslit znovu jako „cizí“ */
 for (const it of ins) if (it.live) used.add(it.live);
 const inB = v => v && isFinite(v.lat) && isFinite(v.lon) && v.lat >= b[0] && v.lat <= b[2] && v.lon >= b[1] && v.lon <= b[3];
 const ex = [];
 for (const t of LV.trains.values()) {
  if (used.has(t) || !inB(t)) continue;
  /* velké zpoždění nebo odklon mimo výřez: spoj dohledat podle čísla vlaku */
  const ti = C.trainInst(t);
  if (ti) { const x = ti.running || t.delay != null ? C.delayOf(ti, t) : {d: null, est: false, v: t}, dl = x && x.d > 0 ? x.d : 0; its.push(Object.assign(ti, {lat: t.lat, lon: t.lon, pos: D.tripPos(ti.p, ti.prof, ti.m - ti.start - dl), x, live: t, dl})); continue; }
  ex.push({key: 'xT' + t.num, extra: true, L: {k: 'vlak', n: '', cat: t.cat || '', c: '#5f6b7a', tc: '#fff'}, p: {n: [t.num]}, j: 0, lat: t.lat, lon: t.lon, head: t.head || '', x: {d: t.delay == null ? null : +t.delay, est: false, v: t}, live: t});
 }
 /* týž vůz bývá ve více zdrojích (ODIS i celostátní data) – nespárovaný duplikát nekreslit */
 xkPass++;
 const vk = v => v.cis && v.spoj ? v.cis + ':' + v.spoj : '', seenK = new Set(), seenP = new Set();
 for (const v of used) { if (vk(v)) seenK.add(vk(v)); if (v.plate) seenP.add(String(v.plate)); }
 const near = (v) => its.some(it => it.L && String(it.L.n) === String(v.line) && MG.dist(it.lat, it.lon, v.lat, v.lon) < 300);
 if (!opt.trainsOnly) for (const v of (LV.allBus ? LV.allBus() : [])) {
  if (used.has(v) || !inB(v)) continue;
  const k = vk(v), pl = v.plate ? String(v.plate) : '';
  if ((k && seenK.has(k)) || (pl && seenP.has(pl)) || near(v)) continue;
  if (k) seenK.add(k); if (pl) seenP.add(pl);
  const id = v.plate || (v.cis && v.spoj ? v.cis + ':' + v.spoj : stableKey(v));
  ex.push({key: 'xB' + (v.src || '') + id, extra: true, L: {...EXTRA_L, n: String(v.line || '?')}, p: null, j: 0, lat: v.lat, lon: v.lon, head: v.head || '', x: {d: v.delay == null ? null : +v.delay, est: false, v}, live: v});
 }
 if (center && its.length + ex.length > cap * 1.4) { ex.forEach(e => e._dc = MG.dist(center[0], center[1], e.lat, e.lon)); ex.sort((a, c) => a._dc - c._dc); ex.length = Math.max(0, Math.round(cap * 1.4) - its.length); }
 return its.concat(ex);
}
