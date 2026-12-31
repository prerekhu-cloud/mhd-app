/* Jízda vozidlem ve 3D mapě (jako v OpavaGO): vozidlo jede po skutečné trase spoje od místa, kde právě je,
   kamera ho sleduje zezadu (joystick otáčí pohledem kolem vozidla), u zastávek zpomalí a chvíli stojí.
   Panel: příští zastávka, vzdálenost, průběh a seznam zastávek. Zvuk: motor / pohon podle druhu vozidla (engine.js).
   Trolejbus zvedá / stahuje sběrače v zastávce podle úseku, který následuje (pod trolejí / na baterie). Kloubová vozidla, tramvaje a vlaky se v zatáčkách lomí. */
import React, {useEffect, useRef, useState} from 'react';
import {loadTrakce, electricOf, electricPts} from '../trakce.js';
import {MG, D, fmtDist, shortName} from '../core.js';
import {Ic, LineBadge} from '../ui.jsx';
import {rideGeometry} from '../routes.js';
import {specOf, carFeats} from './Map3D.jsx';
import {loadWires, wiresReady, segUnderWire} from '../trolej.js';
import {makeEngine, soundKind} from '../engine.js';

export const RIDE_V = 11.5;                         /* m/s, asi 41 km/h jako v OpavaGO */
const ACC = 1.0, DEC = 1.1, ALAT = 1.25;            /* rozjezd, brzdění (m/s²) a příčné zrychlení v oblouku */
/* nejvyšší rychlost, kterou lze jet teď, aby vozidlo stihlo zpomalit před obloukem před sebou (do 90 m) */
function curveLimit(T, d, vmax) {
 let lim = vmax, prev = null;
 for (let x = 0; x <= 90; x += 10) {
  const a = pointAt(T, d + x - 5), b = pointAt(T, d + x + 5); if (MG.dist(a[0], a[1], b[0], b[1]) < 2) continue;
  const h = MG.bearing(a[0], a[1], b[0], b[1]);
  if (prev != null) { const turn = Math.abs(((h - prev + 540) % 360) - 180) * Math.PI / 180; if (turn > .02) { const R = 10 / turn, vc = Math.sqrt(ALAT * R); lim = Math.min(lim, Math.sqrt(vc * vc + 2 * DEC * Math.max(0, x - 5))); } }
  prev = h;
 }
 return Math.max(2.2, lim);
}
export const RIDE_VIEW = {pitch: 66, zoom: 19.1};
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/* trasa s kumulovanými délkami: bod v libovolné vzdálenosti od začátku */
function track(pts) {
 const cd = [0]; for (let i = 1; i < pts.length; i++) cd.push(cd[i - 1] + MG.dist(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]));
 return {pts, cd, total: cd[cd.length - 1] || 0, i: 0};
}
function pointAt(T, d) {
 const n = T.pts.length; if (n < 2) return T.pts[0];
 d = clamp(d, 0, T.total); let i = Math.min(T.i, n - 2);
 while (i > 0 && T.cd[i] > d) i--; while (i < n - 2 && T.cd[i + 1] < d) i++; T.i = i;
 const a = T.pts[i], b = T.pts[i + 1], L = T.cd[i + 1] - T.cd[i], f = L ? (d - T.cd[i]) / L : 0;
 return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
}
/* kde na trase vozidlo je: průmět jeho polohy na úsek mezi poslední a příští zastávkou (jinak na celou trasu) */
function startDist(T, stops, it) {
 const pos = it.pos; if (!pos || pos.end || !isFinite(it.lat)) return stops[0] ? stops[0].dist : 0;
 const i0 = stops.findIndex(s => s.k === pos.k), a = i0 >= 0 ? stops[i0].x : 0, b = i0 >= 0 && stops[i0 + 1] ? stops[i0 + 1].x : T.pts.length - 1;
 const kx = Math.cos(it.lat * Math.PI / 180) * 111320, ky = 110540;
 let bd = 1e12, best = i0 >= 0 ? stops[i0].dist : 0;
 for (let i = Math.max(0, a); i < Math.min(b, T.pts.length - 1); i++) {
  const p = T.pts[i], q = T.pts[i + 1], ax = (p[1] - it.lon) * kx, ay = (p[0] - it.lat) * ky, dx = (q[1] - p[1]) * kx, dy = (q[0] - p[0]) * ky, L2 = dx * dx + dy * dy;
  const t = L2 ? clamp(-(ax * dx + ay * dy) / L2, 0, 1) : 0, d = Math.hypot(ax + t * dx, ay + t * dy);
  if (d < bd) { bd = d; best = T.cd[i] + t * (T.cd[i + 1] - T.cd[i]); }
 }
 return pos.at && i0 >= 0 ? stops[i0].dist : best;
}
const nextIdx = (stops, d) => { const i = stops.findIndex(s => s.dist > d + .5); return i < 0 ? stops.length - 1 : i; };

export default function Ride3D({it, getMap, ctl, trim, setRoute, onEnd, onOther}) {
 const R = useRef(null), listRef = useRef(null);
 const [, setT] = useState(0), [ready, setReady] = useState(false), [err, setErr] = useState(''), [open, setOpen] = useState(() => (typeof innerWidth === 'number' ? innerWidth >= 760 : true));
 const L_ = it.L, p = it.p, trol = L_ && L_.k === 'trol';
 useEffect(() => {
  let alive = true, raf = 0, iv = 0, m = null; const offs = [];
  const on = (ev, f) => { m.on(ev, f); offs.push([ev, f]); };
  (async () => {
   const gm = await rideGeometry(p, 0, p.s.length - 1, 1500); if (!alive) return;
   const T = track(gm.pts); if (T.total < 20 || gm.stops.length < 2) throw Error('Trasa spoje není k dispozici.');
   const stops = gm.stops.map(s => ({...s, dist: T.cd[clamp(s.x, 0, T.cd.length - 1)]}));
   for (let i = 1; i < stops.length; i++) if (stops[i].dist < stops[i - 1].dist) stops[i].dist = stops[i - 1].dist;
   if (trol) loadWires().catch(() => {});
   if (L_ && L_.k === 'vlak') await loadTrakce().catch(() => {});   /* elektrický, nebo dieselový model */
   /* počkat na 3D mapu (po přepnutí z 2D se teprve načítá) */
   for (let k = 0; alive && k < 200; k++) { m = getMap(); if (m && m.getSource && m.getSource('vr')) break; m = null; await new Promise(ok => setTimeout(ok, 150)); }
   if (!alive) return; if (!m) throw Error('3D mapa se nenačetla.');
   const d0 = startDist(T, stops, it), p0 = pointAt(T, d0), pa = pointAt(T, d0 - 8), pb = pointAt(T, d0 + 12), hd0 = MG.bearing(pa[0], pa[1], pb[0], pb[1]);
   const r = R.current = {T, stops, d: d0, next: nextIdx(stops, d0), mult: 1, paused: false, follow: true, yaw: 0, pitch: RIDE_VIEW.pitch, zoom: RIDE_VIEW.zoom, sb: hd0,
    dwell: 0, done: false, sound: false, up: true, upK: null, hold: performance.now() + 1700, t: 0, lastTrim: 0, pos: p0, spec: specOf(it, null, L_ && L_.k === 'vlak' ? (electricOf(p) === true ? true : electricPts(gm.pts)) : null), v: it.pos && it.pos.at ? 0 : RIDE_V * .7, ch: hd0};
   /* sběrače pro úsek od zastávky i: podle trolejí na celém úseku (mění se jen v zastávce) */
   r.segUp = (i) => { if (!trol) return; const a = stops[Math.max(0, i)], b = stops[Math.min(stops.length - 1, i + 1)]; if (!a || !b || b.dist <= a.dist) return;
    const u = segUnderWire(d => pointAt(r.T, d), a.dist, b.dist); if (u != null) { r.up = u; r.upK = i; } };
   r.segUp(r.next - 1);
   /* možné modely každého vozu (sběrače nahoře / dole) – jezdí jako objekty zdroje „model“ (viz Map3D._rideModels) */
   if (r.spec) { const vk = (up) => carFeats(r.spec, () => [p0[0], p0[1], 0], 0, {up, ride: 1}).map(f => f.properties.m), A = vk(true), B = vk(false); r.cars = A.map((k, i) => [...new Set([k, B[i]])]); }
   m._riding = true; m._hide = it.key; m._tick && m._tick();
   const fromK = (i) => Math.max(0, stops[Math.max(0, i - 1)].k);
   r.route = () => { const q = pointAt(r.T, Math.max(0, r.d - 30)); setRoute(fromK(r.next), q[0], q[1]); };
   r.route();
   m.flyTo({center: [p0[1], p0[0]], zoom: r.zoom, pitch: r.pitch, bearing: hd0, duration: 1600, essential: true});
   /* ruční posun mapy = volný pohled; otočení / náklon / přiblížení prsty se přenese do pohledu za vozidlem */
   on('dragstart', e => { if (e.originalEvent && r.follow) { r.follow = false; setT(x => x + 1); } });
   on('zoom', e => { if (e.originalEvent) r.zoom = clamp(m.getZoom(), 15.5, 20.8); });
   on('pitch', e => { if (e.originalEvent) r.pitch = clamp(m.getPitch(), 20, 84); });
   on('rotate', e => { if (e.originalEvent) r.yaw = (m.getBearing() - r.sb + 360) % 360; });
   ctl.current = {
    turn(x, y) { if (!r.follow) return false; r.yaw = (r.yaw + x * 2.6 + 360) % 360; r.pitch = clamp(r.pitch - y * 1.6, 20, 84); return true; },
    zoom(dz) { if (!r.follow) return false; r.zoom = clamp(r.zoom + dz * .8, 15.5, 20.8); return true; },
   };
   const loop = (now) => {
    if (!alive) return;
    const dt = Math.min(.25, r.t ? (now - r.t) / 1000 : 0); r.t = now;
    if (now > r.hold && !r.paused && !r.done) {
     if (r.dwell > 0) r.dwell -= dt * r.mult;
     else {
      const nx = r.stops[r.next], toN = nx ? nx.dist - r.d : 1e9, st = dt * r.mult;
      /* jízda jako skutečné vozidlo: plynulý rozjezd, brzdění před zastávkou a zpomalení v obloucích */
      const vStop = Math.sqrt(2 * DEC * Math.max(0, toN - .5)), vt = Math.min(RIDE_V, vStop, curveLimit(r.T, r.d, RIDE_V));
      r.v = r.v < vt ? Math.min(vt, r.v + ACC * st) : Math.max(vt, r.v - DEC * 1.6 * st);
      r.d += Math.max(r.v, toN < 3 ? .6 : 0) * st;
      if (nx && r.d >= nx.dist - .3) {
       r.d = nx.dist; r.v = 0; if (r.sound && r.eng) r.eng.hiss();
       if (r.next >= r.stops.length - 1) r.done = true;
       else { r.next++; r.dwell = 2.4; r.segUp(r.next - 1); }
       setT(x => x + 1);
      }
      if (r.d >= r.T.total) { r.d = r.T.total; r.done = true; }
     }
    }
    const q = pointAt(r.T, r.d), a = pointAt(r.T, r.d - 8), b = pointAt(r.T, r.d + 12);
    const hd = MG.dist(a[0], a[1], b[0], b[1]) > 1 ? MG.bearing(a[0], a[1], b[0], b[1]) : r.hd || hd0; r.hd = hd; r.pos = q;
    /* rychlost otáčení (°/s) – pískání kol v obloucích */
    r.turnR = dt > 0 && r.phd != null ? Math.abs(((hd - r.phd + 540) % 360) - 180) / Math.max(.001, dt * r.mult) : 0; r.phd = hd;
    if (trol && r.upK == null && wiresReady()) r.segUp(r.next - 1);
    if (r.spec) {
     /* vozy / články za sebou po trase, každý natočený podle trasy (v zatáčce se souprava lomí); čelo plynule natočené */
     const fs = carFeats(r.spec, (c) => { const a2 = pointAt(r.T, c - 5), b2 = pointAt(r.T, c + 5), q2 = pointAt(r.T, c); return [q2[0], q2[1], MG.dist(a2[0], a2[1], b2[0], b2[1]) > .5 ? MG.bearing(a2[0], a2[1], b2[0], b2[1]) : hd]; }, r.d, {up: r.up, ride: 1});
     /* modely se posunou přímo (stejný snímek jako kamera); starší mapa bez zdroje modelů → data vrstvy */
     if (r.ms == null) r.ms = !!(r.cars && m._rideModels && m._rideModels(r.cars));
     if (r.ms) m._ridePose(fs.map(f => [f.geometry.coordinates[1], f.geometry.coordinates[0], f.properties.rot[2], f.properties.m]));
     else m._rideSet({feats: fs, cam: [q[0], q[1], hd]});
    }
    /* zvuk: rychlost a zrychlení (vyhlazené) */
    r.acc = (r.acc || 0) + (((r.v - (r.pv || 0)) / Math.max(.001, dt * r.mult || .016)) - (r.acc || 0)) * Math.min(1, dt * 4); r.pv = r.v;
    if (r.sound && r.eng) r.eng.update(r.paused || now <= r.hold || r.dwell > 0 || r.done ? 0 : r.v * r.mult, r.paused ? 0 : r.acc, dt * r.mult, r.turnR || 0);
    if (r.follow && now > r.hold) {
     /* kamera stojí přesně za vozidlem (stejná poloha jako modely v tomto snímku), natočení se mění plynule */
     const c = (r.spec && !r.ms && m._rideCam) || [q[0], q[1], hd];
     const diff = ((c[2] - r.sb + 540) % 360) - 180; r.sb = (r.sb + diff * Math.min(1, dt * 2.4) + 360) % 360;
     try { m.jumpTo({center: [c[1], c[0]], bearing: (r.sb + r.yaw) % 360, pitch: r.pitch, zoom: r.zoom}); } catch (_) {}
    }
    /* trasa pod vozidlem plynule mizí každý snímek – čára končí u čela vozidla, pod ním ji zakrývá model */
    if (m._trimTo) { const f = pointAt(r.T, r.d - 1.5); m._trimTo(f[0], f[1]); }
    raf = requestAnimationFrame(loop);
   };
   raf = requestAnimationFrame(loop);
   iv = setInterval(() => setT(x => x + 1), 400);
   setReady(true);
  })().catch(e => { if (alive) setErr(e.message || String(e)); });
  return () => {
   alive = false; cancelAnimationFrame(raf); clearInterval(iv); ctl.current = null;
   const rr = R.current; if (rr && rr.eng) { rr.eng.stop(); rr.eng = null; }
   const mm = m || getMap(); if (mm) { offs.forEach(([ev, f]) => mm.off(ev, f)); mm._riding = false; mm._hide = null; mm._rideSet && mm._rideSet(null); mm._tick && mm._tick(); }
  };
 }, [it.key]);
 const r = R.current;
 /* aktuální zastávka v seznamu */
 useEffect(() => { const e = listRef.current && listRef.current.querySelector('.ta.next'); if (e) e.scrollIntoView({block: 'center', behavior: 'smooth'}); }, [r && r.next, open, ready]);
 const head = D.headsign(p, it.j);
 const stopEv = e => e.stopPropagation();
 if (err) return <div className="rdp glass" onPointerDown={stopEv}><div className="rd-h"><LineBadge L={L_} p={p} j={it.j} big icon /><div className="vp-t"><small>Jízda vozidlem</small><b>{err}</b></div><button className="ib sm" onClick={onEnd} aria-label="Ukončit jízdu"><Ic n="fa-xmark" /></button></div></div>;
 if (!r || !ready) return <div className="rdp glass" onPointerDown={stopEv}><div className="rd-h"><LineBadge L={L_} p={p} j={it.j} big icon /><div className="vp-t"><small>Jízda vozidlem</small><b><span className="spin" /> Připravuji trasu…</b></div><button className="ib sm" onClick={onEnd} aria-label="Ukončit jízdu"><Ic n="fa-xmark" /></button></div></div>;
 const last = r.stops.length - 1, nx = r.stops[r.next], rem = Math.max(0, (nx ? nx.dist : 0) - r.d), pct = clamp(r.d / Math.max(1, r.stops[last].dist) * 100, 0, 100);
 const label = r.done ? 'Cíl' : r.dwell > 0 ? 'Stojí v zastávce' : r.next === last ? 'Konečná zastávka' : 'Příští zastávka';
 const curName = r.dwell > 0 && r.stops[r.next - 1] ? r.stops[r.next - 1].name : r.done ? r.stops[last].name : nx && nx.name;
 const jump = (i) => { r.d = Math.max(0, r.stops[i].dist - (i ? 60 : 0)); r.next = nextIdx(r.stops, r.d); r.done = false; r.dwell = 0; r.v = i ? RIDE_V * .5 : 0; r.T.i = 0; r.follow = true; r.route(); setT(x => x + 1); };
 return <div className={'rdp glass' + (open ? ' open' : '')} onPointerDown={stopEv} onClick={stopEv} onWheel={stopEv}>
  <div className="rd-h">
   <LineBadge L={L_} p={p} j={it.j} big icon />
   <div className="vp-t"><small>Jízda vozidlem</small><b>→ {head}</b></div>
   <button className="ib sm" onClick={() => setOpen(v => !v)} aria-label={open ? 'Skrýt zastávky' : 'Zobrazit zastávky'} aria-expanded={open}><Ic n={open ? 'fa-chevron-up' : 'fa-list-ul'} /></button>
   <button className="ib sm" onClick={onEnd} aria-label="Ukončit jízdu" title="Ukončit jízdu"><Ic n="fa-xmark" /></button>
  </div>
  <div className="rd-next">
   <small>{label}</small>
   <b>{shortName(curName || '', L_.city)}{(r.dwell > 0 ? r.stops[r.next - 1] : nx) && (r.dwell > 0 ? r.stops[r.next - 1] : nx).req && !r.done ? <Ic n="fa-hand" s="regular" className="rd-req" /> : null}</b>
   {!r.done && r.dwell <= 0 ? <span className="num">{fmtDist(rem)}</span> : null}
  </div>
  <div className="rd-bar" style={{'--lc': L_.c}}><i style={{width: pct.toFixed(1) + '%'}} /></div>
  {open ? <div className="vt-list trip-all rd-list" ref={listRef} data-lenis-prevent>{r.stops.map((s, i) => {
   const past = i < r.next - (r.dwell > 0 ? 1 : 0) || r.done, cur = !r.done && (r.dwell > 0 ? i === r.next - 1 : i === r.next);
   return <button key={i} className={'ta ride' + (past && !cur ? ' past' : '') + (i === 0 ? ' on' : '') + (i === last ? ' off' : '') + (cur ? ' next' : '')} style={{'--lc': L_.c}} onClick={() => jump(i)} title="Jet od této zastávky">
    <span className="ta-dot" /><span className="ta-n">{shortName(s.name, L_.city)}{s.req && i < last ? <Ic n="fa-hand" s="regular" className="rd-req" /> : null}</span>
    {i === last ? <Ic n="fa-flag-checkered" /> : null}
   </button>;
  })}</div> : null}
  <div className="rd-ctl">
   <button className={r.paused ? 'on' : ''} onClick={() => { r.paused = !r.paused; setT(x => x + 1); }} aria-label={r.paused ? 'Pokračovat' : 'Pauza'} title={r.paused ? 'Pokračovat' : 'Pauza'}><Ic n={r.paused ? 'fa-play' : 'fa-pause'} /></button>
   <button className={r.mult === 2 ? 'on' : ''} onClick={() => { r.mult = r.mult === 2 ? 1 : 2; setT(x => x + 1); }} title={r.mult === 2 ? 'Zpomalit na 1×' : '2× rychleji'} aria-label="Rychlost jízdy"><b>{r.mult === 2 ? '2×' : '1×'}</b></button>
   <button className={r.follow ? 'on' : ''} onClick={() => { r.follow = !r.follow; if (r.follow) { r.yaw = 0; r.pitch = RIDE_VIEW.pitch; r.zoom = RIDE_VIEW.zoom; } setT(x => x + 1); }} title={r.follow ? 'Kamera sleduje vozidlo' : 'Volný pohled – klepnutím sledovat'} aria-label="Sledovat vozidlo"><Ic n="fa-location-crosshairs" /></button>
   <button className={r.sound ? 'on' : ''} onClick={() => { r.sound = !r.sound; if (r.sound) { if (!r.eng) r.eng = makeEngine(soundKind(r.spec)); r.eng && r.eng.on(); } else if (r.eng) r.eng.off(); setT(x => x + 1); }} title="Zvuk vozidla" aria-label="Zvuk vozidla"><Ic n={r.sound ? 'fa-volume-high' : 'fa-volume-xmark'} /></button>
   <button onClick={() => jump(0)} title="Od začátku" aria-label="Od začátku"><Ic n="fa-rotate-left" /></button>
   {onOther ? <button onClick={onOther} title="Jiné vozidlo" aria-label="Jiné vozidlo"><Ic n="fa-shuffle" /></button> : null}
  </div>
 </div>;
}
