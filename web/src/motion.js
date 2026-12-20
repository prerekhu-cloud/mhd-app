/* Plynulý pohyb vozidel na mapě (2D i 3D): vozidlo se drží trasy spoje a mezi obnovami dat jede plynule
   odhadem podle jízdního řádu od poslední živé polohy. Nová živá poloha se nedožene skokem, ale změnou
   rychlosti (rozjezd a brzdění jako skutečné vozidlo); vozidlo necouvá, nezasekne se a nezmizí, když jedna
   obnova dat vypadne – ještě chvíli jede dál odhadem. */
import {MG, D} from './core.js';

const R2D = 180 / Math.PI, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const backOff = (lat, lon, hd, m) => { const a = hd / R2D; return [lat - Math.cos(a) * m / 110540, lon - Math.sin(a) * m / (111320 * Math.cos(lat / R2D))]; };
/* poloha a směr na trase ve vzdálenosti s; před začátkem a za koncem trasy rovně dál (vozy dlouhého vlaku) */
export function routeAt(g, s) {
 const n = g.cd.length, total = g.cd[n - 1];
 if (n < 2 || total < 1) return [g.lat[0], g.lon[0], 0];
 if (s < 0 || s > total) {
  const e = s < 0 ? 0 : total, a = D.pointAt(g, s < 0 ? 0 : Math.max(0, total - 8)), b = D.pointAt(g, s < 0 ? Math.min(8, total) : total), hd = MG.bearing(a[0], a[1], b[0], b[1]);
  const o = D.pointAt(g, e), q = backOff(o[0], o[1], hd, e - s); return [q[0], q[1], hd];
 }
 const a = D.pointAt(g, Math.max(0, s - 5)), b = D.pointAt(g, Math.min(total, s + 5)), p = D.pointAt(g, s);
 return [p[0], p[1], MG.dist(a[0], a[1], b[0], b[1]) > .5 ? MG.bearing(a[0], a[1], b[0], b[1]) : p[2]];
}
/* průmět polohy na trasu (vzdálenost od začátku a odchylka v metrech), hledá se kolem předchozí polohy */
export function project(g, lat, lon, near) {
 const kx = Math.cos(lat / R2D) * 111320, ky = 110540, N = g.cd.length; let best = null;
 const lo = near != null ? near - 400 : -1, hi = near != null ? near + 2500 : 1e12;
 for (let i = 0; i < N - 1; i++) {
  if (g.cd[i + 1] < lo || g.cd[i] > hi) continue;
  const ax = (g.lon[i] - lon) * kx, ay = (g.lat[i] - lat) * ky, dx = (g.lon[i + 1] - g.lon[i]) * kx, dy = (g.lat[i + 1] - g.lat[i]) * ky, L2 = dx * dx + dy * dy;
  const t = L2 ? clamp(-(ax * dx + ay * dy) / L2, 0, 1) : 0, d = Math.hypot(ax + t * dx, ay + t * dy);
  if (!best || d < best.dist) best = {dist: d, s: g.cd[i] + t * (g.cd[i + 1] - g.cd[i])};
 }
 if (near != null && (!best || best.dist > 70)) return project(g, lat, lon, null);
 return best;
}
export const turnTo = (a, b, dt, k) => { const d = ((b - a + 540) % 360) - 180; return (a + d * Math.min(1, dt * (k || 4)) + 360) % 360; };

/* jak dlouho vozidlo zůstane na mapě, když ho jedna obnova dat nevrátí (s živou polohou déle) */
const GRACE = 25000, GRACE_LIVE = 60000;

export function Motion() {
 const MV = new Map();
 /* nová data o vozidle (každá obnova, asi po 2,5 s) */
 function track(it, now) {
  const g = it.p && it.p.s && it.p.s.length > 1 ? D.geo3(it.p) : null; let o = MV.get(it.key);
  if (!o || o.g !== g) {
   const prev = o; o = {g, s: null, sT: null, v: 0, vd: null, tT: now, lat: it.lat, lon: it.lon, hd: null, fix: '', fixS: null, fixD: 0, dLast: null};
   /* dorazila přesná trasa (místo přímek): vozidlo zůstane, kde je, jen se přichytí na novou trasu – bez skoku */
   if (prev) { o.lat = prev.lat; o.lon = prev.lon; o.hd = prev.hd; o.up = prev.up; o.upK = prev.upK; o.vd = prev.vd;
    if (g && isFinite(prev.lat)) { const pr = project(g, prev.lat, prev.lon, null); if (pr && pr.dist < 80) { o.s = pr.s; o.cont = true; } } }
   MV.set(it.key, o);
  }
  o.it = it; o.seen = now; o.ghost = false;
  let sT = null; const d = it.pos && isFinite(it.pos.d) ? it.pos.d : null;
  if (g && g.cd.length > 1) {
   if (it.live && isFinite(it.lat)) {
    const fk = it.lat.toFixed(6) + ',' + it.lon.toFixed(6);
    if (fk !== o.fix) { o.fix = fk; const pr = project(g, it.lat, it.lon, o.s); o.fixS = pr && pr.dist < 70 ? pr.s : null; o.fixD = d != null ? d : 0; o.fixT = now; }
    if (o.fixS != null) sT = o.fixS + (d != null ? clamp(d - o.fixD, 0, 900) : 0);
   } else if (d != null) sT = d;
  }
  if (sT != null) {
   /* rychlost podle jízdního řádu (v zastávce 0), ne podle skoků živé polohy */
   const dt = (now - o.tT) / 1000;
   if (d != null && o.dLast != null && dt > .5 && dt < 30) o.v = clamp((d - o.dLast) / dt, 0, 33);
   else if (d == null && o.sT != null && dt > .5 && dt < 30) o.v = o.v * .6 + clamp((sT - o.sT) / dt, 0, 28) * .4;
   o.dLast = d; o.sT = sT; o.tT = now; o.raw = false;
   if (o.s == null || (o.cont && Math.abs(o.s - sT) > 150)) o.s = sT; o.cont = false;
  } else { o.raw = true; o.tlat = it.lat; o.tlon = it.lon; if (o.lat == null || !isFinite(o.lat)) { o.lat = it.lat; o.lon = it.lon; } }
  return o;
 }
 /* jeden snímek: posun po trase k odhadu, plynulá změna rychlosti */
 function step(o, now, dt) {
  if (!o.raw && o.s != null && o.g) {
   const total = o.g.cd[o.g.cd.length - 1];
   const tgt = Math.min(total, o.sT + o.v * Math.min(o.ghost ? 45 : 8, (now - o.tT) / 1000)), diff = tgt - o.s;
   if (diff > 1200 || diff < -600) { o.s = tgt; o.vd = o.v; }
   else {
    /* žádaná rychlost: podle jízdního řádu + dorovnání rozdílu asi za 6 s; když je vozidlo před odhadem,
       jen zpomalí (necouvá a nezastaví uprostřed jízdy) */
    let vd = o.v + diff / 6;
    if (diff < 0) vd = o.v > .5 ? Math.max(o.v * .3, vd) : 0;
    if (o.v < .3 && diff < 3) vd = Math.max(0, diff / 3);
    vd = clamp(vd, 0, Math.max(17, o.v * 2.2));
    o.vd = o.vd == null ? vd : o.vd + clamp(vd - o.vd, -2.6 * dt, 1.6 * dt);
    o.s = Math.min(total + 2, o.s + Math.max(0, o.vd) * dt);
   }
   const q = routeAt(o.g, o.s); o.lat = q[0]; o.lon = q[1]; o.hd = o.hd == null ? q[2] : turnTo(o.hd, q[2], dt, 5);
  } else if (isFinite(o.tlat)) {
   const f = 1 - Math.exp(-dt / 1.6); if (MG.dist(o.lat, o.lon, o.tlat, o.tlon) > 4) o.rawHd = MG.bearing(o.lat, o.lon, o.tlat, o.tlon);
   o.lat += (o.tlat - o.lat) * f; o.lon += (o.tlon - o.lon) * f;
   const th = o.rawHd != null ? o.rawHd : (o.it.pos && isFinite(o.it.pos.hd) ? o.it.pos.hd : 0); o.hd = o.hd == null ? th : turnTo(o.hd, th, dt);
  }
 }
 /* vozidla k zobrazení: aktuální + ta, která v poslední obnově chyběla (ještě chvíli jedou odhadem;
    ne ta, která dojela na konečnou nebo odjela z výřezu) */
 function sync(its, now, bb) {
  const cur = [], keys = new Set();
  for (const it of its) { if (!isFinite(it.lat)) continue; cur.push(track(it, now)); keys.add(it.key); }
  for (const [k, o] of MV) {
   if (keys.has(k)) continue;
   const age = now - o.seen, end = o.g && o.s != null && o.s >= o.g.cd[o.g.cd.length - 1] - 15;
   const inB = !bb || (o.lat >= bb[0] && o.lat <= bb[2] && o.lon >= bb[1] && o.lon <= bb[3]);
   if (age > (o.it && o.it.live ? GRACE_LIVE : GRACE) || end || !inB || (o.it && o.it.pos && o.it.pos.end)) { if (age > 5000 || end) MV.delete(k); continue; }
   o.ghost = true; cur.push(o);
  }
  return cur;
 }
 return {MV, track, step, sync};
}
