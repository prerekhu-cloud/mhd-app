/* Průlet trasou: panáček dojde z adresy na zastávku, vozidlo projede svůj úsek (při přestupu panáček přejde
   nebo se chvíli čeká), nakonec panáček dojde ze zastávky do cíle. Kamera letí za ním – na 2D mapě shora,
   na 3D mapě šikmo ve směru cesty. Hodiny ukazují čas podle jízdního řádu.
   Úsek: {k: 'walk'|'ride'|'wait', pts: [[lat, lon], …], a, b (čas začátku a konce), fmt(čas) → text, min, cap, sub, L, p, j, lab} */
import React, {useEffect, useRef, useState} from 'react';
import L from 'leaflet';
import {MG, KIND_IC} from './core.js';
import {Ic, LineBadge} from './ui.jsx';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const wrap = d => ((d % 360) + 540) % 360 - 180;
const brg = (a, b) => { const p = Math.PI / 180, dl = (b[1] - a[1]) * p, y = Math.sin(dl) * Math.cos(b[0] * p), x = Math.cos(a[0] * p) * Math.sin(b[0] * p) - Math.sin(a[0] * p) * Math.cos(b[0] * p) * Math.cos(dl); return Math.atan2(y, x) / p; };
/* rozjezd a brzdění vozidla: rychlost roste a klesá na krajích úseku */
const ramp = (f, r) => { if (r <= 0) return f; const v = 1 / (1 - r); return f < r ? v * f * f / (2 * r) : f > 1 - r ? 1 - v * (1 - f) * (1 - f) / (2 * r) : v * (f - r / 2); };

export function prepFly(segs) {
 return segs.map(s => {
  const P = (s.pts || []).filter(p => p && isFinite(p[0]) && isFinite(p[1])), cum = [0];
  for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + MG.dist(P[i - 1][0], P[i - 1][1], P[i][0], P[i][1]));
  const len = cum[cum.length - 1] || 0, min = Math.max(0, s.min || 0);
  const dur = s.k === 'wait' ? 1.5 : s.k === 'walk' ? (len < 40 ? 2 : clamp(2.5 + min * .35, 3, 7)) : clamp(4 + min * .3, 5, 14);
  return {...s, P, cum, len, dur};
 }).filter(s => s.P.length);
}
function posAt(s, f) {
 const P = s.P, c = s.cum; if (P.length < 2 || !s.len) return P[P.length - 1];
 const d = clamp(f, 0, 1) * s.len; let lo = 0, hi = c.length - 1;
 while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (c[mid] <= d) lo = mid; else hi = mid; }
 const u = (d - c[lo]) / ((c[hi] - c[lo]) || 1);
 return [P[lo][0] + (P[hi][0] - P[lo][0]) * u, P[lo][1] + (P[hi][1] - P[lo][1]) * u];
}
/* přiblížení: aby se panáček / vozidlo po obrazovce posouvalo rozumnou rychlostí (2D dlaždice 256 px) */
function zoomOf(s) {
 if (s.k === 'wait' || s.len < 30) return 17.5;
 const v = s.len / s.dur, pxs = s.k === 'walk' ? 70 : 170;
 const z = Math.log2(156543 * Math.cos(s.P[0][0] * Math.PI / 180) * pxs / v);
 return Math.round(clamp(z, s.k === 'walk' ? 15.5 : 9, s.k === 'walk' ? 18 : 16.5) * 2) / 2;
}
const markHtml = s => s.k === 'ride'
 ? '<div class="fly-mk veh" style="--lc:' + s.L.c + ';--lt:' + (s.L.tc || '#fff') + '"><i class="fa-solid ' + (KIND_IC[s.L.k] || 'fa-bus') + '"></i><b>' + MG.h(s.lab || s.L.n || '') + '</b></div>'
 : '<div class="fly-mk man' + (s.k === 'wait' ? ' wait' : '') + '"><i class="fa-solid ' + (s.k === 'wait' ? 'fa-person' : 'fa-person-walking') + '"></i></div>';

export default function Fly({segs, is3d, get2d, get3d, fit, onClose}) {
 const S = useRef(null), [hud, setHud] = useState({i: 0, f: 0, paused: false, done: false, speed: 1});
 if (!S.current) S.current = {i: 0, t: 0, until: 0, paused: false, speed: 1, done: false, mk: null, map: null, el: null, b: null, z: null, lastME: 0, lastHud: 0, flip: false, need: true};
 useEffect(() => {
  const st = S.current; let raf = 0, last = performance.now(), offs = [];
  const el = st.el = document.createElement('div'); el.className = 'fly-wrap';
  const mapNow = () => is3d ? get3d() : get2d();
  /* 3D mapa už může být zrušená (přepnutí na 2D) – úklid nesmí spadnout */
  const detach = () => { offs.forEach(f => { try { f(); } catch (_) {} }); offs = []; if (st.mk) { try { st.mk.remove(); } catch (_) {} st.mk = null; } if (st.map && st.map._fly) { st.map._riding = false; st.map._fly = false; } st.map = null; };
  const pauseByUser = () => { if (!st.paused && !st.done) { st.paused = true; setHud(h => ({...h, paused: true})); } };
  const attach = m => {
   detach(); st.map = m; st.need = true;
   const p0 = posAt(segs[st.i], st.t / segs[st.i].dur);
   if (is3d) {
    st.mk = new window.mapboxgl.Marker({element: el, anchor: 'center'}).setLngLat([p0[1], p0[0]]).addTo(m);
    m._riding = true; m._fly = true;
    const h = e => { if (e && e.originalEvent) pauseByUser(); };
    for (const ev of ['dragstart', 'rotatestart', 'pitchstart']) { m.on(ev, h); offs.push(() => m.off(ev, h)); }
    const w = () => pauseByUser(), cv = m.getCanvas(); if (cv) { cv.addEventListener('wheel', w, {passive: true}); offs.push(() => cv.removeEventListener('wheel', w)); }
   } else {
    st.mk = L.marker(p0, {icon: L.divIcon({className: 'fly-ic', html: el, iconSize: [0, 0]}), pane: 'veh', interactive: false, zIndexOffset: 3000}).addTo(m);
    const h = () => pauseByUser(); m.on('dragstart', h); offs.push(() => m.off('dragstart', h));
    const w = () => pauseByUser(), ct = m.getContainer(); ct.addEventListener('wheel', w, {passive: true}); offs.push(() => ct.removeEventListener('wheel', w));
   }
  };
  const put = p => { if (!st.mk) return; if (is3d) st.mk.setLngLat([p[1], p[0]]); else st.mk.setLatLng(p); };
  const setMark = s => { el.innerHTML = markHtml(s); st.flip = false; };
  /* přelet kamery na začátek úseku (nebo zpět k panáčkovi po pauze) */
  const moveTo = (s, p, now) => {
   const m = st.map, z = zoomOf(s);
   if (is3d) {
    const ah = posAt(s, Math.min(1, st.t / s.dur + (s.len ? Math.max(40, s.len * .08) / s.len : 0)));
    const b = s.len > 5 && MG.dist(p[0], p[1], ah[0], ah[1]) > 3 ? brg(p, ah) : (st.b != null ? st.b : m.getBearing());
    st.b = b; st.z = z - .4;
    try { m.easeTo({center: [p[1], p[0]], zoom: st.z, bearing: b, pitch: 60, duration: 1000}); } catch (_) {}
    st.until = now + 1050;
   } else {
    try { m.flyTo(p, z, {duration: .8}); } catch (_) {}
    st.until = now + 850; st.z = z;
   }
  };
  const follow2 = (m, p, now) => {
   const c = m.getSize().divideBy(2), off = m.latLngToContainerPoint(p).subtract(c).round();
   if (off.x || off.y) { m._rawPanBy(off); m.fire('move'); }
   if (now - st.lastME > 300) { st.lastME = now; m.fire('moveend'); }
  };
  const finish = () => {
   st.done = true; setHud(h => ({...h, done: true, i: segs.length - 1, f: 1}));
   const m = st.map; if (!m || !fit || !fit.length) return;
   try {
    if (is3d) { let s = 90, w = 180, n = -90, e = -180; for (const [a, o] of fit) { s = Math.min(s, a); n = Math.max(n, a); w = Math.min(w, o); e = Math.max(e, o); } m.fitBounds([[w, s], [e, n]], {padding: {top: 90, bottom: 220, left: 40, right: 40}, pitch: 45, bearing: 0, maxZoom: 16, duration: 1400}); }
    else m.flyToBounds(L.latLngBounds(fit), {paddingTopLeft: [30, 90], paddingBottomRight: [30, 230], maxZoom: 17, duration: 1});
   } catch (_) {}
  };
  const loop = now => {
   raf = requestAnimationFrame(loop);
   const dtR = Math.min(.1, (now - last) / 1000); last = now;
   const m = mapNow(); if (!m) return;
   if (m !== st.map) { attach(m); setMark(segs[st.i]); }
   if (st.done) return;
   let s = segs[st.i];
   if (st.need) { st.need = false; setMark(s); moveTo(s, posAt(s, st.t / s.dur), now); setHud(h => ({...h, i: st.i})); }
   if (now < st.until) { put(posAt(s, st.t / s.dur)); return; }
   if (!st.paused) {
    st.t += dtR * st.speed;
    if (st.t >= s.dur) {
     if (st.i >= segs.length - 1) { put(posAt(s, 1)); finish(); return; }
     st.i++; st.t = 0; s = segs[st.i]; setMark(s);
     /* další úsek navazuje: kamera přeletí, jen když je začátek daleko nebo se mění přiblížení */
     const p = s.P[0], z = zoomOf(s), far = is3d ? true : (() => { const q = m.latLngToContainerPoint(p), c = m.getSize(); return q.x < 0 || q.y < 0 || q.x > c.x || q.y > c.y || Math.abs(z - m.getZoom()) > .25; })();
     if (far) moveTo(s, p, now);
     setHud(h => ({...h, i: st.i, f: 0}));
     return;
    }
   }
   const f = st.t / s.dur, fe = s.k === 'ride' ? ramp(f, s.len > 300 ? .12 : 0) : ramp(f, .04), p = posAt(s, fe);
   put(p);
   if (is3d) {
    if (!st.paused) {
     const look = s.k === 'ride' ? Math.max(60, s.len / s.dur * 1.6) : 35, ah = posAt(s, Math.min(1, fe + (s.len ? look / s.len : 0)));
     if (MG.dist(p[0], p[1], ah[0], ah[1]) > 3) { const tb = brg(p, ah); st.b = st.b == null ? tb : st.b + wrap(tb - st.b) * Math.min(1, dtR * 2.2); }
     const z3 = zoomOf(s) - .4; st.z = st.z == null ? z3 : st.z + (z3 - st.z) * Math.min(1, dtR * 1.5);
     try { m.jumpTo({center: [p[1], p[0]], zoom: st.z, bearing: st.b || 0, pitch: 60}); } catch (_) {}
    }
   } else {
    if (s.k !== 'ride' && s.len) { const ah = posAt(s, Math.min(1, fe + 20 / s.len)), fl = ah[1] < p[1] - 1e-7; if (fl !== st.flip) { st.flip = fl; const mk = el.firstChild; if (mk) mk.classList.toggle('l', fl); } }
    if (!st.paused) follow2(m, p, now);
   }
   if (now - st.lastHud > 120) { st.lastHud = now; setHud(h => ({...h, i: st.i, f})); }
  };
  raf = requestAnimationFrame(loop);
  return () => { cancelAnimationFrame(raf); detach(); };
 }, [is3d]);

 const st = S.current, s = segs[Math.min(hud.i, segs.length - 1)];
 const clock = s ? s.fmt(s.a + (s.b - s.a) * (hud.done ? 1 : hud.f)) : '';
 const toggle = () => { if (st.done) { st.i = 0; st.t = 0; st.done = false; st.paused = false; st.need = true; setHud(h => ({...h, i: 0, f: 0, done: false, paused: false})); return; } st.paused = !st.paused; if (!st.paused) st.need = true; setHud(h => ({...h, paused: st.paused})); };
 const next = () => { if (st.done) return; if (st.i < segs.length - 1) { st.i++; st.t = 0; st.need = true; st.paused = false; setHud(h => ({...h, i: st.i, f: 0, paused: false})); } else { st.t = segs[st.i].dur; } };
 const speed = () => { st.speed = st.speed >= 4 ? 1 : st.speed * 2; setHud(h => ({...h, speed: st.speed})); };
 return <div className="fly-hud glass" role="region" aria-label="Průlet trasou">
  <div className="fh-row">
   <span className={'fh-ic ' + (s ? s.k : '')}>{s && s.k === 'ride' ? <LineBadge L={s.L} p={s.p} j={s.j} /> : <Ic n={hud.done ? 'fa-flag-checkered' : s && s.k === 'wait' ? 'fa-hourglass-half' : 'fa-person-walking'} />}</span>
   <div className="fh-tx"><b>{hud.done ? MG.tf('Jste v cíli') : s ? s.cap : ''}</b><small>{hud.done ? (segs[segs.length - 1] && segs[segs.length - 1].dest) || '' : s ? s.sub : ''}</small></div>
   <span className="fh-clk">{clock}</span>
  </div>
  <div className="fh-bar" aria-hidden="true">{segs.map((x, i) => <i key={i} className={x.k} style={{flexGrow: x.dur, '--c': x.k === 'ride' ? x.L.c : x.k === 'walk' ? '#2e8b57' : '#9aa0a6'}}><u style={{width: (hud.done || i < hud.i ? 100 : i === hud.i ? Math.round(hud.f * 100) : 0) + '%'}} /></i>)}</div>
  <div className="fh-btns">
   <button className="ib sm" onClick={toggle} aria-label={hud.done ? 'Přehrát znovu' : hud.paused ? 'Pokračovat' : 'Pozastavit'} title={hud.done ? 'Přehrát znovu' : hud.paused ? 'Pokračovat' : 'Pozastavit'}><Ic n={hud.done ? 'fa-rotate-right' : hud.paused ? 'fa-play' : 'fa-pause'} /></button>
   <button className="ib sm" onClick={next} disabled={hud.done} aria-label="Další úsek" title="Další úsek"><Ic n="fa-forward-step" /></button>
   <button className="ib sm txt" onClick={speed} aria-label="Rychlost průletu" title="Rychlost průletu">{hud.speed}×</button>
   <span className="sp" />
   <button className="btn xs ghost" onClick={onClose}><Ic n="fa-xmark" /> Ukončit průlet</button>
  </div>
 </div>;
}
