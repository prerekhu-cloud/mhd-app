/* Mapa: otevře se na městě uživatele (bez polohy celá ČR), všechna vozidla naživo, zastávky (klepnutí → název a Odjezdy),
   trasa spojení / spoje / pěší cesty s panelem, který jde zasunout zobáčkem, a pěší navigace jako v OpavaGO */
import React, {useEffect, useRef, useState} from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {gsap} from 'gsap';
import {MG, D, C, geo, ctx, fmtDist, hm, lineLabel, shortName, mbToken} from '../core.js';
import {Ic, LineBadge, DelayPill, Plat, Spinner, Empty} from '../ui.jsx';
import {walkMin} from '../core.js';
import {t as tt} from '../i18n.js';
import {locOf} from '../voice.js';
import {useNav} from '../App.jsx';
import {useMGEvent, useStored, useOffline} from '../hooks.js';
import {LP_DAWN, LP_DAY, LP_DUSK, LP_NIGHT} from '../lp3d.js';
import Map3D, {lightPreset, hasModel} from './Map3D.jsx';
import {Motion} from '../motion.js';
import Ride3D from './Ride3D.jsx';
import {rideGeometry, walkGeometry} from '../routes.js';
import {euGeom, legStops, hmTz} from '../eu.js';
import {NAT_SRC} from '../nat.js';
import {vehiclesIn} from '../vehicles.js';
import Fly, {prepFly} from '../Fly.jsx';

let grid = null, gridN = 0;
const GC = .02;
function stopsIn(S, W, N, E) {
 if (!grid || gridN !== D.st.size) { grid = new Map(); gridN = D.st.size; for (const s of D.st.values()) { if (!s.lines.size) continue; const k = Math.floor(s.lat / GC) + ':' + Math.floor(s.lon / GC); (grid.get(k) || grid.set(k, []).get(k)).push(s); } }
 const out = []; for (let a = Math.floor(S / GC); a <= Math.floor(N / GC); a++) for (let b = Math.floor(W / GC); b <= Math.floor(E / GC); b++) { const c = grid.get(a + ':' + b); if (c) for (const s of c) if (s.lat >= S && s.lat <= N && s.lon >= W && s.lon <= E) out.push(s); }
 return out;
}
const CZ = [[48.55, 12.09], [51.06, 18.86]];
const stopCol = () => isDarkT() ? '#f2a15c' : '#c86a24';
const isDarkT = () => document.documentElement.dataset.theme === 'dark';
const vehHtml = (it) => { const Ln = it.L, x = it.x, d = x && x.d != null ? (x.d <= .5 ? '✓' : '+' + Math.round(x.d)) : ''; const cls = x ? (x.d == null ? 'on' : x.d <= .5 ? 'ok' : x.d <= 3 ? 'mid' : 'bad') : ''; return '<div class="mveh' + (Ln.k === 'vlak' ? ' train' : '') + '" style="--lc:' + Ln.c + ';--lt:' + Ln.tc + '"><b>' + MG.h(lineLabel(Ln, it.p, it.j)) + '</b>' + (x ? '<i class="' + cls + '">' + (d || '•') + '</i>' : '') + '</div>'; };

/* podklad mapy: jen Mapbox (základní, světlá / tmavá podle vzhledu, letecká); bez tokenu žádný podklad */
const ATTR_MB = '© <a href="https://www.mapbox.com/about/maps/">Mapbox</a> © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
const mbStyle = (kind, dark) => kind === 'sat' ? 'satellite-streets-v12' : kind === 'basic' ? 'streets-v12' : dark ? 'dark-v11' : 'light-v11';
function baseLayer(kind, dark) {
 const tok = mbToken(); if (!tok) return null;
 return L.tileLayer('https://api.mapbox.com/styles/v1/mapbox/' + mbStyle(kind, dark) + '/tiles/512/{z}/{x}/{y}@2x?access_token=' + tok, {tileSize: 512, zoomOffset: -1, maxZoom: 20, crossOrigin: true, attribution: ATTR_MB + ' · CIS JŘ'});
}
/* výběr podkladu: kolečka s náhledem skutečné dlaždice v místě mapy (světlá mapa je v tmavém vzhledu tmavá) */
const tileXY = (lat, lon, z) => { const n = 2 ** z, r = lat * Math.PI / 180; return [Math.floor((lon + 180) / 360 * n), Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n)]; };
function thumbUrl(kind, dark, c, z) {
 const [x, y] = tileXY(c[0], c[1], z), tok = mbToken();
 return tok ? 'https://api.mapbox.com/styles/v1/mapbox/' + mbStyle(kind, dark) + '/tiles/256/' + z + '/' + x + '/' + y + '@2x?access_token=' + tok : '';
}
const LIGHTS = [['dawn', 'Ráno', LP_DAWN], ['day', 'Den', LP_DAY], ['dusk', 'Večer', LP_DUSK], ['night', 'Noc', LP_NIGHT]];
function LayerPick({opts, value, onPick, foot}) {
 return <div className="lpick glass" data-lenis-prevent role="listbox" aria-label="Podklad mapy">
  <div className="lp-row">{opts.map(([k, t, img]) => <button key={k} role="option" aria-selected={value === k} className={'lp' + (value === k ? ' on' : '')} onClick={() => onPick(k)}><span className="lp-img" style={{backgroundImage: 'url(' + img + ')'}} /><span className="lp-t">{t}</span></button>)}</div>
  {foot || null}
 </div>;
}
const isDark = () => document.documentElement.dataset.theme === 'dark';

/* souběžné úseky různých jízd (přestup, cesta zpět) vedle sebe: posun o pár pixelů doleva po směru jízdy –
   protisměrné úseky se tak rozejdou samy, stejným směrem se druhá jízda posune doprava */
const densify = (pts, step) => { const o = [pts[0]]; for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], n = Math.floor(MG.dist(a[0], a[1], b[0], b[1]) / step); for (let k = 1; k <= n; k++) { const f = k / (n + 1); o.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]); } o.push(b); } return o; };
function overlapOffsets(legs, px) {
 const kx = Math.cos((legs[0] && legs[0][0] ? legs[0][0][0] : 50) * Math.PI / 180) * 111320, ky = 110574;
 const xy = legs.map(L_ => L_.map(p => [p[1] * kx, p[0] * ky]));
 const dirAt = (Q, i) => { const a = Q[Math.max(0, i - 1)], b = Q[Math.min(Q.length - 1, i + 1)]; return Math.atan2(b[1] - a[1], b[0] - a[0]); };
 const raw = xy.map((Q, k) => Q.map((q, i) => {
  for (let m = 0; m < xy.length; m++) {
   if (m === k) continue; const R = xy[m];
   for (let j = 0; j < R.length - 1; j++) {
    const ax = R[j][0] - q[0], ay = R[j][1] - q[1], dx = R[j + 1][0] - R[j][0], dy = R[j + 1][1] - R[j][1], l2 = dx * dx + dy * dy;
    if (Math.abs(ax) > 60 && Math.abs(ax + dx) > 60) continue;
    let t = l2 ? -(ax * dx + ay * dy) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
    if (Math.hypot(ax + dx * t, ay + dy * t) > 9) continue;
    let da = Math.abs(dirAt(Q, i) - Math.atan2(dy, dx)) % (2 * Math.PI); if (da > Math.PI) da = 2 * Math.PI - da;
    if (da > 2.36) return px;                       /* protisměr: obě doleva = každá na svou stranu */
    if (da < .78) return k < m ? px : -px;          /* stejný směr */
   }
  }
  return 0;
 }));
 const smooth = raw.map(a => a.map((v, i) => (a[Math.max(0, i - 1)] + 2 * v + a[Math.min(a.length - 1, i + 1)]) / 4));
 return {raw, smooth};
}
function offsetLL(map, pts, offs) {
 const z = map.getZoom(), P = pts.map(p => map.project(p, z));
 return pts.map((p, i) => {
  const o = offs[i]; if (!o) return p;
  const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)]; let dx = b.x - a.x, dy = b.y - a.y; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
  return map.unproject(L.point(P[i].x + dy * o, P[i].y - dx * o), z);
 });
}
/* úseky se stejným posunem (pro 3D mapu, kde se posun zadává pro celou čáru) */
const runsOf = (pts, offs) => { const out = []; let cur = null; pts.forEach((p, i) => { const o = offs[i]; if (!cur || cur.o !== o) { if (cur) cur.pts.push(p); cur = {o, pts: cur ? [cur.pts[cur.pts.length - 1], p] : [p]}; out.push(cur); } else cur.pts.push(p); }); return out.filter(r => r.pts.length > 1); };

/* animované „nakreslení“ čáry (GSAP) */
function drawIn(layer, dur) {
 const path = layer && layer._path; if (!path || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
 const len = path.getTotalLength ? path.getTotalLength() : 0; if (!len) return;
 path.style.strokeDasharray = len; path.style.strokeDashoffset = len;
 gsap.to(path, {strokeDashoffset: 0, duration: dur || 1.1, ease: 'power2.inOut', onComplete: () => { path.style.strokeDasharray = ''; }});
}


/* ---------- pěší navigace (jako v OpavaGO): poloha na trase, další pokyn, hlas, v cíli odjezdy ---------- */
const say = (t) => { try { if (!window.speechSynthesis || !t) return; const u = new SpeechSynthesisUtterance(t); u.lang = locOf(MG.lang || 'cs'); u.rate = 1.02; speechSynthesis.cancel(); speechSynthesis.speak(u); } catch (_) {} };
const fmtM = d => d < 950 ? Math.max(5, Math.round(d / 10) * 10) + ' m' : (d / 1000).toFixed(1).replace('.', ',') + ' km';
function walkProgress(w, me) {
 const P = w.pts; if (!P || P.length < 2 || !me) return null;
 if (!w.cd) { w.cd = [0]; for (let i = 1; i < P.length; i++) w.cd.push(w.cd[i - 1] + MG.dist(P[i - 1][0], P[i - 1][1], P[i][0], P[i][1])); }
 /* poloha promítnutá na nejbližší úsek trasy (ne jen na nejbližší vrchol – jinak by pokyn
    k odbočení zmizel už v půlce dlouhé rovinky) */
 const kx = Math.cos(me.lat * Math.PI / 180) * 111320, ky = 110540;
 let bi = 0, bd = 1e12, along = 0;
 for (let i = 0; i < P.length - 1; i++) {
  const ax = (P[i][1] - me.lon) * kx, ay = (P[i][0] - me.lat) * ky, dx = (P[i + 1][1] - P[i][1]) * kx, dy = (P[i + 1][0] - P[i][0]) * ky, L2 = dx * dx + dy * dy;
  const t = L2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L2)) : 0, d = Math.hypot(ax + t * dx, ay + t * dy);
  if (d < bd) { bd = d; bi = i; along = w.cd[i] + t * (w.cd[i + 1] - w.cd[i]); }
 }
 const total = w.cd[w.cd.length - 1], left = Math.max(0, total - along);
 const man = (w.man || []).map(m => ({...m, at: Math.min(m.i + 1, P.length - 1)})); /* +1: trasa začíná bodem A */
 /* další pokyn = první, jehož bod je ještě před námi; úvodní „Vyjděte…“ přeskočíme, jakmile stojíme na startu */
 let next = man.findIndex((m, j) => w.cd[m.at] > along + 4 && !(j === 0 && man.length > 1 && w.cd[m.at] - along < 25));
 if (next < 0) next = man.length - 1;
 const m = man[next], toNext = m ? Math.max(0, w.cd[m.at] - along) : left;
 return {i: bi, off: bd, left, total, next, m, toNext, man, arrived: left < 20};
}

function WalkNav({info, nav, map, dest}) {
 const [on, setOn] = useState(false), [voice, setVoice] = useState(true), spoke = useRef({});
 useMGEvent('me');
 const pr = walkProgress(info, geo.me);
 useEffect(() => {
  if (!on || !geo.me || !map.current) return;
  map.current.flyTo([geo.me.lat, geo.me.lon], Math.max(17, map.current.getZoom()), {duration: .6});
 }, [on, geo.me && geo.me.lat, geo.me && geo.me.lon]);
 useEffect(() => {
  if (!on || !voice || !pr) return;
  if (pr.arrived) { if (!spoke.current.end) { spoke.current.end = 1; say(tt('Jste v cíli.') + ' ' + (dest && dest.name ? dest.name : '')); } return; }
  const m = pr.m; if (!m) return; const k = pr.next;
  if (pr.toNext > 60 && !spoke.current['f' + k]) { spoke.current['f' + k] = 1; say((MG.lang || 'cs') !== 'cs' ? fmtM(pr.toNext) + ' – ' + (m.v || m.t) : 'Za ' + fmtM(pr.toNext).replace(' m', ' metrů').replace(' km', ' kilometru') + ' ' + (m.v || m.t).replace(/^\p{Lu}(?!\p{Lu})/u, c => c.toLowerCase())); }
  else if (pr.toNext <= 25 && !spoke.current['n' + k]) { spoke.current['n' + k] = 1; say(m.v || m.t); }
 }, [on, voice, pr && pr.next, pr && Math.round(pr.toNext / 10), pr && pr.arrived]);
 const start = async () => { if (!geo.me) await geo.locate(); geo.watch(); spoke.current = {}; setOn(true); if (voice) say(tt('Navigace spuštěna.') + ' ' + ((info.man && info.man[0] && (info.man[0].v || info.man[0].t)) || '')); };
 const destStop = async () => { if (dest && dest.st != null) return nav.openStop(dest.st); if (!dest) return; const n = await C.nearestStops(dest.lat, dest.lon, 1, 400); if (n.length) nav.openStop(n[0][1].g); };
 const mins = pr ? Math.max(1, Math.ceil(pr.left / C.WALK_V / 60)) : Math.ceil(info.time || 0);
 return <div className="mc-walk">
  {on && pr ? (pr.arrived ? <div className="wn-big"><Ic n="fa-flag-checkered" /><div><b>Jste v cíli</b><small>{dest && dest.name}</small></div></div> :
   <div className="wn-big"><Ic n={pr.m && /vlevo|doleva/.test(pr.m.t) ? 'fa-arrow-turn-up fa-flip-horizontal' : pr.m && /vpravo|doprava/.test(pr.m.t) ? 'fa-arrow-turn-up' : 'fa-arrow-up'} /><div><b>{pr.m ? pr.m.t : 'Pokračujte'}</b><small>za {fmtM(pr.toNext)} · do cíle {fmtM(pr.left)}, asi {mins} min{pr.off > 60 ? ' · jste mimo trasu (' + fmtM(pr.off) + ')' : ''}</small></div></div>) :
   <div><b>{fmtDist(info.len || 0)}</b> · asi {Math.ceil(info.time || 0)} min chůze po chodnících{pr && pr.off < 300 ? ' · zbývá ' + fmtM(pr.left) : ''}</div>}
  {info.man && info.man.length ? <ol className="wn-steps">{(on && pr ? pr.man.slice(pr.next + 1, pr.next + 4) : info.man.slice(0, 5)).map((x, i) => <li key={i}>{x.t}{x.len > 0 ? <small> · {fmtM(x.len)}</small> : null}</li>)}</ol> : null}
  <div className="fcard-acts" style={{marginTop: 10}}>
   {!on ? <button className="btn pink" onClick={start}><Ic n="fa-location-arrow" /> Spustit navigaci</button> : <button className="btn" onClick={() => { setOn(false); try { speechSynthesis.cancel(); } catch (_) {} }}><Ic n="fa-stop" /> Ukončit</button>}
   <button className={'btn sm ghost' + (voice ? '' : ' off')} onClick={() => { setVoice(v => !v); try { speechSynthesis.cancel(); } catch (_) {} }} aria-label="Hlas"><Ic n={voice ? 'fa-volume-high' : 'fa-volume-xmark'} /></button>
   {(on && pr && pr.arrived) || (dest && dest.st != null) ? <button className="btn sm" onClick={destStop}><Ic n="fa-clock" s="regular" /> Odjezdy</button> : null}
  </div>
 </div>;
}

/* trasa od místa, kde je vozidlo teď: průmět polohy na začátek trasy (jen prvních maxAlong metrů – trasa
   může jet stejnou ulicí dvakrát) a od něj zbytek trasy */
function cutRoute(pts, lat, lon, maxAlong) {
 if (!pts || pts.length < 2 || !isFinite(lat)) return pts;
 const kx = Math.cos(lat * Math.PI / 180) * 111320, ky = 110540;
 let bi = -1, bd = 1e12, bq = null, along = 0;
 for (let i = 0; i < pts.length - 1; i++) {
  const a = pts[i], b = pts[i + 1], ax = (a[1] - lon) * kx, ay = (a[0] - lat) * ky, dx = (b[1] - a[1]) * kx, dy = (b[0] - a[0]) * ky, L2 = dx * dx + dy * dy;
  const t = L2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L2)) : 0, d = Math.hypot(ax + t * dx, ay + t * dy);
  if (d < bd) { bd = d; bi = i; bq = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; }
  along += Math.sqrt(L2); if (along > (maxAlong || 3000)) break;
 }
 if (bi < 0 || bd > 400) return pts;
 return [bq].concat(pts.slice(bi + 1));
}

/* ---------- okénko u vozidla (skleněné, jako v OpavaGO): linka s ikonou druhu, směr, zpoždění, nejbližší zastávky ---------- */
const etaRows = (it, n) => {
 const t = D.tripTimes(it), off = (it.day - C.clk().day) * 1440, d = it.x && it.x.d > 0 ? it.x.d : it.dl || 0, k0 = it.pos ? (it.pos.at ? it.pos.k : it.pos.k + 1) : 0, out = [];
 for (let k = Math.max(0, k0); k < it.p.s.length && out.length < n; k++) {
  const pl = D.pl.get(it.p.s[k]), pt = (k === 0 ? t.dep[k] : t.arr[k]) + off;
  out.push({k, name: shortName(pl ? D.stName(pl.st) : '?', it.L.city), plan: pt, exp: pt + d, late: d >= 1});
 }
 return out;
};
/* kam vede tlačítko Zpět na mapě – na obrazovku, ze které se na mapu přišlo */
const backLabel = b => { const t = b.pages.length ? b.pages[b.pages.length - 1].type : b.tab;
 return ({conn: 'Zpět na spojení', stop: 'Zpět na odjezdy', board: 'Zpět na přehled', search: 'Zpět do hledání', favs: 'Zpět na oblíbené', home: 'Zpět', ai: 'Zpět k panu Linkovi'})[t] || 'Zpět'; };
function VehPop({it, pt, onClose, onFull, onRide}) {
 const head = it.head || (it.p ? D.headsign(it.p, it.j) : '');
 const rows = it.extra || !it.p ? [] : etaRows(it, 2), src = it.live && (it.live.src || '');
 const stop = e => e.stopPropagation();
 return <div className={'vpop glass' + (pt.below ? ' below' : '')} style={{left: pt.x, top: pt.y, '--tx': pt.tx + 'px'}} data-lenis-prevent onPointerDown={stop} onClick={stop} onWheel={stop}>
  <div className="vp-h">
   <LineBadge L={it.L} p={it.p} j={it.j} big icon />
   <div className="vp-t">{head ? <><small>směr</small><b>{head}</b></> : <b>Linka {it.L.n}</b>}</div>
   <DelayPill x={it.x} plan />
   <button className="ib sm" onClick={onClose} aria-label="Zavřít"><Ic n="fa-xmark" /></button>
  </div>
  {rows.length ? <div className="vp-st">{rows.map((r, i) => <div key={r.k} className={i ? '' : 'nx'}><span className="vp-d" /><span className="vp-n">{r.name}</span>{r.late ? <s>{hm(r.plan)}</s> : null}<b>{hm(r.exp)}</b></div>)}</div> : null}
  {it.extra ? <div className="vp-src">{it.live && it.live.next ? 'Další zastávka ' + it.live.next + '. ' : ''}Jen živá poloha, jízdní řád spoje chybí.</div> : null}
  {src && !it.extra ? <div className="vp-src"><i className="vp-live" /> Živě · {src}</div> : null}
  {!it.extra && it.p ? <div className="vp-acts"><button className="btn pink sm vp-full" onClick={onFull}><Ic n="fa-list-ul" /> Celý spoj</button>
   {onRide && hasModel(it.L) ? <button className="btn sm vp-full" onClick={onRide} title="Jízda vozidlem ve 3D mapě"><Ic n="fa-video" /> Jízda 3D</button> : null}</div> : null}
 </div>;
}
/* ---------- celý spoj vybraného vozidla: na tabletu vlevo, na mobilu dole, s časy jako ve vyhledávání ---------- */
function VehTrip({it, onClose, nav}) {
 const listRef = useRef(null);
 const p = it.p, L_ = it.L, t = D.tripTimes(it), off = (it.day - C.clk().day) * 1440, d = it.x && it.x.d > 0 ? it.x.d : it.dl || 0;
 const pos = it.pos || {k: -1}, at = pos.k, moving = !pos.at && !pos.end && at >= 0;
 useEffect(() => { const e = listRef.current && listRef.current.querySelector('.ta.veh, .ta.next'); if (e) e.scrollIntoView({block: 'center'}); }, [it.key]);
 const stop = e => e.stopPropagation();
 return <div className="vtrip glass" onPointerDown={stop} onClick={stop} onWheel={stop}>
  <div className="vt-h"><LineBadge L={L_} p={p} j={it.j} big icon /><div className="vp-t"><small>celý spoj</small><b>→ {D.headsign(p, it.j)}</b></div><DelayPill x={it.x} plan /><button className="ib sm" onClick={onClose} aria-label="Zavřít"><Ic n="fa-xmark" /></button></div>
  <div className="vt-list trip-all" ref={listRef} data-lenis-prevent>{p.s.map((pg, k) => {
   const pl = D.pl.get(pg), pt = (k === 0 ? t.dep[k] : t.arr[k]) + off, past = pos.end ? true : k < at || (k === at && moving), nx = !pos.end && (moving ? k === at + 1 : k === at);
   return <React.Fragment key={k}>
    <button className={'ta ride' + (past ? ' past' : '') + (k === 0 ? ' on' : '') + (k === p.s.length - 1 ? ' off' : '') + (nx ? ' next' : '')} style={{'--lc': L_.c}} onClick={() => pl && nav.openStop(pl.st)}>
     <span className="ta-dot" /><span className="ta-n">{pl ? D.stName(pl.st) : '?'}{k > 0 && k < p.s.length - 1 && D.isRequest(p, k) ? <Ic n="fa-hand" className="req" title="na znamení" /> : null}<Plat p={p} j={it.j} day={it.day} k={k} /></span>
     <b className="num">{d >= 1 && !past ? <><s>{hm(pt)}</s> {hm(pt + d)}</> : hm(pt)}</b>
    </button>
    {moving && k === at ? <div className="ta ride veh" style={{'--lc': L_.c}}><span className="ta-dot" /><span className="ta-n">vozidlo je teď tady</span></div> : null}
   </React.Fragment>;
  })}</div>
 </div>;
}

/* ---------- 3D: joystick (doleva/doprava = otáčení dokola, nahoru/dolů = náklon) a přiblížení ---------- */
function Joystick({get, ctl}) {
 const ref = useRef(null), knob = useRef(null), v = useRef([0, 0]), raf = useRef(0);
 const loop = () => { const m = get(); const [x, y] = v.current; if (m && (x || y) && !(ctl && ctl.current && ctl.current.turn(x, y))) m.jumpTo({bearing: m.getBearing() + x * 2.6, pitch: Math.max(0, Math.min(85, m.getPitch() - y * 1.6))}); raf.current = requestAnimationFrame(loop); };
 const move = e => { const r = ref.current.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2; let dx = e.clientX - cx, dy = e.clientY - cy; const R = r.width / 2 - 21, d = Math.hypot(dx, dy); if (d > R) { dx *= R / d; dy *= R / d; } knob.current.style.transform = 'translate(' + dx + 'px,' + dy + 'px)'; v.current = [dx / R, dy / R]; };
 const end = () => { v.current = [0, 0]; if (knob.current) knob.current.style.transform = ''; cancelAnimationFrame(raf.current); };
 useEffect(() => () => cancelAnimationFrame(raf.current), []);
 return <div className="joy glass" ref={ref} aria-label="Otáčení a náklon mapy" onPointerDown={e => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); move(e); cancelAnimationFrame(raf.current); raf.current = requestAnimationFrame(loop); }} onPointerMove={e => { if (e.buttons || e.pointerType === 'touch') move(e); }} onPointerUp={end} onPointerCancel={end}>
  <i className="fa-solid fa-caret-up n" /><i className="fa-solid fa-caret-down s" /><i className="fa-solid fa-rotate-left w" /><i className="fa-solid fa-rotate-right e" />
  <span className="joy-k" ref={knob} />
 </div>;
}

export default function MapScreen({overlay}) {
 const offline = useOffline();
 const nav = useNav(), el = useRef(null), map = useRef(null), m3 = useRef(null), layers = useRef({}), base = useRef(null), drawn = useRef({v: 0, lines: [], stops: [], pins: [], fit: []}), moved = useRef(false);
 const [info, setInfo] = useState(null), [veh, setVeh] = useState(null), [showVeh, setShowVeh] = useState(true), [loading, setLoading] = useState(false);
 const [ov, setOv] = useState(overlay), [layer, setLayer] = useStored('v2-map-layer', 'map'), [lpick, setLpick] = useState(false);
 const [is3d, setIs3d] = useState(false), [err3d, setErr3d] = useState(''), [dv, setDv] = useState(0), view = useRef({c: [49.8, 15.5], z: 7});
 const is3dR = useRef(false), mvRef = useRef(null); is3dR.current = is3d;
 const [light3d, setLight3d] = useStored('v2-3d-light', '');
 const [pop, setPop] = useState(null), [min, setMin] = useState(false), [note, setNote] = useState(false);
 /* vybrané vozidlo: okénko přímo u něj (2D i 3D) a panel Celý spoj */
 const itsRef = useRef(new Map()), trim = useRef(null), ovR = useRef(ov), [full, setFull] = useState(false), [, setVt] = useState(0);
 ovR.current = ov;
 /* jízda vozidlem ve 3D */
 const [ride, setRide] = useState(null), rideRef = useRef(null), rideCtl = useRef(null);
 rideRef.current = ride;
 /* průlet trasou (panáček → vozidlo → panáček) */
 const [fly, setFly] = useState(null), [flyOk, setFlyOk] = useState(false), flySegs = useRef(null);
 const startFly = () => { if (!flySegs.current) return; setPop(null); setVeh(null); setFull(false); setLpick(false); if (rideRef.current) endRide(); if (mbToken() && !is3dR.current && !offline) { setErr3d(''); setIs3d(true); } setFly({at: Date.now()}); };
 const flyReady = (segs, auto) => { flySegs.current = segs && segs.length ? segs : null; setFlyOk(!!flySegs.current); if (auto && flySegs.current) startFly(); };
 useEffect(() => { setOv(overlay); setMin(false); }, [overlay && overlay.at]);
 /* při zobrazené trase jen vozidla jejích linek */
 const routeLines = useRef(null);
 routeLines.current = (() => {
  if (ov && ov.conn) { const S = nav.search, c = S.res && S.res.results[S.sel || 0]; return c ? new Set(c.legs.filter(l => !l.walk).map(l => l.p.l)) : null; }
  if (ov && ov.trip && !ov.auto) { const p = D.pt.get(ov.trip.pi); return p ? new Set([p.l]) : null; }
  return null;
 })();
 useMGEvent('me'); const thv = useMGEvent(['theme', 'mapbox']);
 /* podklad mapy podle volby, vzhledu a tokenu */
 useEffect(() => {
  const m = map.current; if (!m) return;
  if (base.current) m.removeLayer(base.current);
  base.current = baseLayer(layer, isDark()); if (base.current) { base.current.addTo(m); base.current.bringToBack(); }
  drawStops();
 }, [layer, thv]);
 /* mapa: na městě uživatele (zářící tečka), bez polohy celá ČR */
 useEffect(() => {
  const m = map.current = L.map(el.current, {zoomControl: false, preferCanvas: false, minZoom: 6, maxZoom: 19, zoomSnap: .5, attributionControl: true});
  base.current = baseLayer(MG.store.get('v2-map-layer', 'map'), isDark()); if (base.current) base.current.addTo(m);
  if (geo.me) m.setView([geo.me.lat, geo.me.lon], 14); else m.fitBounds(CZ, {padding: [10, 10]});
  m.createPane('route').style.zIndex = 420; m.createPane('stops').style.zIndex = 450; m.createPane('veh').style.zIndex = 620;
  layers.current = {stops: L.layerGroup().addTo(m), route: L.layerGroup().addTo(m), veh: L.layerGroup().addTo(m), me: L.layerGroup().addTo(m), rsvg: L.svg({pane: 'route', padding: .5})};
  const upd = () => { const b = m.getBounds().pad(.2); ctx.mapBounds = [b.getSouth(), b.getWest(), b.getNorth(), b.getEast()]; const c = m.getCenter(); view.current = {c: [c.lat, c.lng], z: m.getZoom()}; drawStops(); };
  m.on('moveend', upd); upd();
  m.on('dragstart', () => { moved.current = true; }); m.on('click', () => { setPop(null); closeVeh(); });
  /* „běžící“ trasy se při posouvání mapy zastaví (plynulejší posun) */
  m.on('movestart', () => el.current && el.current.classList.add('moving')); m.on('moveend', () => el.current && el.current.classList.remove('moving'));
  setTimeout(() => m.invalidateSize(), 60);
  const ro = new ResizeObserver(() => m.invalidateSize({pan: false})); ro.observe(el.current);
  if (!geo.me && geo.perm !== 'denied') geo.locate();
  return () => { ro.disconnect(); ctx.mapBounds = null; m.remove(); map.current = null; };
 }, []);
 /* moje poloha: zářící pulzující tečka; když přijde až po otevření mapy, mapa se na ni přesune */
 useEffect(() => {
  const m = map.current; if (!m || !geo.me) return; const g = layers.current.me; g.clearLayers();
  if ((geo.me.acc || 0) > 25) L.circle([geo.me.lat, geo.me.lon], {radius: geo.me.acc, color: '#3f7fd6', weight: 1, opacity: .4, fillOpacity: .08, interactive: false}).addTo(g);
  L.marker([geo.me.lat, geo.me.lon], {icon: L.divIcon({className: '', html: '<div class="me-dot"></div>', iconSize: [0, 0]}), interactive: false, pane: 'veh'}).addTo(g);
  if (!moved.current && !ov && m.getZoom() < 10) { moved.current = true; m.flyTo([geo.me.lat, geo.me.lon], 14, {duration: 1}); }
 }, [geo.me && geo.me.lat, geo.me && geo.me.lon]);
 function drawStops() {
  const m = map.current; if (!m) return; const g = layers.current.stops; if (!g) return; g.clearLayers();
  const z = m.getZoom(); if (z < 14) return; const b = m.getBounds().pad(.1);
  for (const s of stopsIn(b.getSouth(), b.getWest(), b.getNorth(), b.getEast())) {
   const c = L.circleMarker([s.lat, s.lon], {radius: z < 15 ? 4.5 : 5.5, color: stopCol(), weight: z < 15 ? 2 : 2.5, fillColor: '#fff', fillOpacity: 1, pane: 'stops'});
   c.bindTooltip(MG.h(s.name), {direction: 'top', offset: [0, -6], className: 'mtip'});
   c.on('click', e => { L.DomEvent.stop(e); closeVeh(); setPop({g: s.g}); }); c.addTo(g);
  }
 }
 /* vozidla ve výřezu: všechna živá + spoje podle jízdního řádu */
 useEffect(() => {
  if (!showVeh) { layers.current.veh && layers.current.veh.clearLayers(); return; }
  /* vozidla jedou plynule po trase (motion.js): obnova dat po 2,5 s, poloha značek každý snímek */
  const mk = new Map(), MO = Motion(); let cur = [], raf = 0, lastF = 0; mvRef.current = MO.MV;
  const tick = () => {
   const m = map.current; if (!m || document.hidden) return; const z = m.getZoom(), g = layers.current.veh;
   if (z < 9 && !(ov && ov.trip)) { g.clearLayers(); mk.clear(); cur = []; return; }
   const b = m.getBounds().pad(.1), bb = [b.getSouth(), b.getWest(), b.getNorth(), b.getEast()];
   const c = m.getCenter(), rl = routeLines.current, its = vehiclesIn(bb, [c.lat, c.lng], z < 12 ? 260 : 220, {trainsOnly: z < 11 && !rl, lines: rl});
   if (z >= 13) for (const it of its) if (it.p && it.p.s && !it.p.g) D.wantShape(it.p);
   const keep = new Set();
   cur = MO.sync(its, performance.now(), bb);
   for (const o of cur) {
    const it = o.it; keep.add(it.key); const h = vehHtml(it); let x = mk.get(it.key);
    if (!x) { x = L.marker([o.lat, o.lon], {icon: L.divIcon({className: 'mveh-ic', html: h, iconSize: [0, 0]}), pane: 'veh'}); x._h = h; x._it = it; x.on('click', e => { L.DomEvent.stop(e); pickVeh(x._it); }); x.addTo(g); mk.set(it.key, x); }
    else { x._it = it; if (x._h !== h) { x._h = h; const e = x.getElement(); if (e) e.innerHTML = h; } }
   }
   for (const [k, x] of mk) if (!keep.has(k)) { g.removeLayer(x); mk.delete(k); }
   const M2 = new Map(); for (const o of cur) M2.set(o.it.key, o.it); itsRef.current = M2;
   /* ve 3D zkracuje trasu za vozidlem plynule sama 3D mapa (každý snímek) */
   if (trim.current && !is3dR.current) { const o = MO.MV.get(trim.current.key); trim.current.upd(o && isFinite(o.lat) ? {lat: o.lat, lon: o.lon} : M2.get(trim.current.key)); }
  };
  const frame = (t) => {
   raf = requestAnimationFrame(frame);
   const m = map.current; if (!m || document.hidden || !cur.length || is3dR.current) { lastF = t; return; }
   if (t - lastF < 45) return; const dt = Math.min(.25, (t - lastF) / 1000); lastF = t;
   if (m._animatingZoom) return;
   for (const o of cur) { MO.step(o, t, dt); const x = mk.get(o.it.key); if (x && isFinite(o.lat)) x.setLatLng([o.lat, o.lon]); }
  };
  raf = requestAnimationFrame(frame);
  tick(); const t = setInterval(tick, 2500); const onLive = () => tick(); MG.on('live', onLive); map.current && map.current.on('moveend', tick);
  return () => { clearInterval(t); cancelAnimationFrame(raf); MG.off('live', onLive); map.current && map.current.off('moveend', tick); layers.current.veh && layers.current.veh.clearLayers(); };
 }, [showVeh, ov ? (ov.auto ? 'auto' : ov.at) : 0]);
 /* překryv: spojení, spoj, zastávka, pěší cesta */
 useEffect(() => {
  const m = map.current; if (!m) return; const g = layers.current.route, R = layers.current.rsvg; g.clearLayers(); setInfo(null);
  const dr = drawn.current = {v: Date.now(), lines: [], stops: [], pins: [], fit: []}; setDv(dr.v);
  flySegs.current = null; setFlyOk(false); setFly(null);
  if (!ov) return;
  if (!ov.auto) moved.current = true;
  let alive = true; setLoading(true);
  const offL = [];
  const reoff = () => { for (const x of offL) { const ll = offsetLL(m, x.pts, x.off); x.a.setLatLngs(ll); x.b.setLatLngs(ll); if (x.f) x.f.setLatLngs(ll); } };
  m.on('zoomend', reoff);
  const line = (pts0, color, opt) => {
   if (opt && opt.off) runsOf(pts0, opt.raw).forEach(r => dr.lines.push({pts: r.pts, color, w: opt.w, o: -r.o})); else dr.lines.push({pts: pts0, color, walk: !!(opt && opt.walk), w: opt && opt.w});
   setDv(dr.v = Date.now());
   const pts = opt && opt.off ? offsetLL(m, pts0, opt.off) : pts0;
   const walk = !!(opt && opt.walk);
   const a = L.polyline(pts, {renderer: R, color: '#fff', weight: (opt && opt.w || 6) + 4, opacity: .95, lineCap: 'round', lineJoin: 'round', interactive: false, dashArray: walk ? '1 10' : null}).addTo(g); const b = L.polyline(pts, {renderer: R, color, weight: opt && opt.w || 6, opacity: 1, lineCap: 'round', lineJoin: 'round', interactive: false, dashArray: walk ? '1 10' : null, className: walk ? 'flow walk' : ''}).addTo(g);
   /* „běžící“ trasa jako v OpavaGO: bílé čárky plynou ve směru jízdy (až po dokreslení čáry) */
   let f = null;
   if (!walk) { drawIn(a, opt && opt.dur); drawIn(b, opt && opt.dur); f = L.polyline(pts, {renderer: R, color: '#fff', weight: 3, opacity: 0, dashArray: '10 14', lineCap: 'butt', lineJoin: 'round', interactive: false, className: 'flow'}).addTo(g); setTimeout(() => { try { f.setStyle({opacity: .95}); } catch (_) {} }, ((opt && opt.dur) || 1.1) * 1000); }
   if (opt && opt.off) offL.push({a, b, f, pts: pts0, off: opt.off}); b._flow = f; b._case = a; return b; };
  const stopDot = (s, color, big) => { dr.stops.push({lat: s.lat, lon: s.lon, name: s.name, t: s.t, st: s.st, color, big}); const c = L.circleMarker([s.lat, s.lon], {renderer: R, radius: big ? 7 : 4.5, color, weight: 3, fillColor: big ? color : '#fff', fillOpacity: 1}).addTo(g); c.bindTooltip(MG.h(s.name) + (s.t ? ' · ' + s.t : ''), {direction: 'top', offset: [0, -6], className: 'mtip', permanent: !!big}); if (s.st != null) c.on('click', e => { L.DomEvent.stop(e); closeVeh(); setPop({g: s.st}); }); return c; };
  const pin = (p, t) => (dr.pins.push({lat: p.lat, lon: p.lon, t}), L.marker([p.lat, p.lon], {icon: L.divIcon({className: '', html: '<span class="mpin' + (t === 'B' ? ' b' : '') + '">' + t + '</span>', iconSize: [0, 0]}), pane: 'veh', interactive: false}).addTo(g));
  const fit = (pts) => { dr.fit = pts.slice(); if (pts.length) m.flyToBounds(L.latLngBounds(pts), {paddingTopLeft: [30, 90], paddingBottomRight: [30, 260], maxZoom: 17, duration: .8}); };
  (async () => {
   const all = [];
   if (ov.conn) {
    const S = nav.search, res = S.res, c = res && res.results[S.sel || 0]; if (!c) { setLoading(false); return; }
    const rides = c.legs.filter(l => !l.walk), steps = [];
    const pl0 = D.pl.get(rides[0].p.s[rides[0].bi]), lr0 = rides[rides.length - 1], plE = D.pl.get(lr0.p.s[lr0.ai]);
    /* obec zadaná jen názvem: začátek (konec) je nástupní (výstupní) zastávka, ne střed obce – bez pěšího úseku */
    const town = p => p && (p.kind === 'town' || p.kind === 'part');
    const A = town(S.from) ? {lat: pl0.lat, lon: pl0.lon, name: S.from.name} : S.from, B = town(S.to) ? {lat: plE.lat, lon: plE.lon, name: S.to.name} : S.to;
    pin(A, 'A'); pin(B, 'B'); all.push([A.lat, A.lon], [B.lat, B.lon]);
    for (let k = 0; k < rides.length; k++) { const l = rides[k], q = D.pl.get(l.p.s[l.bi]), r = D.pl.get(l.p.s[l.ai]); all.push([q.lat, q.lon], [r.lat, r.lon]); }
    fit(all);
    const walks = [[A, {lat: pl0.lat, lon: pl0.lon}]];
    for (let k = 1; k < rides.length; k++) { const a = D.pl.get(rides[k - 1].p.s[rides[k - 1].ai]), b = D.pl.get(rides[k].p.s[rides[k].bi]); walks.push([{lat: a.lat, lon: a.lon}, {lat: b.lat, lon: b.lon}]); }
    walks.push([{lat: plE.lat, lon: plE.lon}, B]);
    const geoms = await Promise.all(rides.map(l => rideGeometry(l.p, l.bi, l.ai)));
    if (!alive) return;
    const dl = geoms.map(gm => densify(gm.pts, 15)), ofs = rides.length > 1 ? overlapOffsets(dl, 5) : null;
    geoms.forEach((gm, k) => {
     const l = rides[k], Ln = D.ln.get(l.p.l), t = C.legTimes(res, l);
     if (ofs && ofs.raw[k].some(Boolean)) line(dl[k], Ln.c, {dur: 1 + k * .2, off: ofs.smooth[k], raw: ofs.raw[k]}); else line(gm.pts, Ln.c, {dur: 1 + k * .2});
     gm.stops.forEach((s, i) => stopDot({...s, t: i === 0 ? hm(t.dep) : i === gm.stops.length - 1 ? hm(t.arr) : ''}, Ln.c, i === 0 || i === gm.stops.length - 1));
     steps.push({L: Ln, p: l.p, j: l.j, from: gm.stops[0] && gm.stops[0].name, to: gm.stops[gm.stops.length - 1] && gm.stops[gm.stops.length - 1].name, dep: t.dep, arr: t.arr, src: gm.src});
    });
    setInfo({kind: 'conn', title: S.from.name + ' → ' + S.to.name, steps});
    const wg = await Promise.all(walks.map(([a, b]) => walkGeometry(a, b)));
    if (!alive) return; wg.forEach(w => { if (w.pts.length > 1 && (w.len || 0) > 15) line(w.pts, '#2e8b57', {walk: true, w: 5}); });
    setInfo(x => x && x.kind === 'conn' ? {...x, walks: wg.map(w => w.len ? {len: w.len, time: w.time} : null)} : x);
    /* průlet: panáček z adresy na zastávku, jízdy (přestupy pěšky / čekání), panáček do cíle */
    const fs = [], fm = x => hm(Math.round(x)), endNm = gm => (gm.stops[gm.stops.length - 1] || {}).name || '';
    const wmin = (w, d) => w && w.time ? Math.max(1, Math.round(w.time)) : Math.max(1, Math.round(d || 1));
    const walkOk = w => w && w.len > 15 && w.pts.length > 1;
    const tt0 = C.legTimes(res, rides[0]), m0 = wmin(wg[0], (c.acc && c.acc[1]) || (c.legs[0].walk ? c.legs[0].dur : 1));
    if (walkOk(wg[0])) fs.push({k: 'walk', pts: wg[0].pts, a: tt0.dep - m0, b: tt0.dep, fmt: fm, min: m0, cap: MG.tf('Pěšky na zastávku {0}', geoms[0].stops[0] ? geoms[0].stops[0].name : ''), sub: MG.tf('{0} min', m0) + ' · ' + fmtDist(wg[0].len)});
    geoms.forEach((gm, k) => {
     const l = rides[k], Ln = D.ln.get(l.p.l), t = C.legTimes(res, l), s0 = gm.stops[0] ? gm.stops[0].name : '';
     if (k > 0) {
      const pa = C.legTimes(res, rides[k - 1]).arr, w = wg[k]; let t1 = pa;
      if (walkOk(w)) { const mm = wmin(w, 1); fs.push({k: 'walk', pts: w.pts, a: pa, b: pa + mm, fmt: fm, min: mm, cap: MG.tf('Přestup pěšky na zastávku {0}', s0), sub: MG.tf('{0} min', mm) + ' · ' + fmtDist(w.len)}); t1 = pa + mm; }
      if (t.dep - t1 >= 1 && gm.pts.length) fs.push({k: 'wait', pts: [gm.pts[0]], a: t1, b: t.dep, fmt: fm, min: t.dep - t1, cap: MG.tf('Čekání na přestup'), sub: MG.tf('{0} min', Math.round(t.dep - t1)) + ' · ' + s0});
     }
     fs.push({k: 'ride', pts: gm.pts, a: t.dep, b: t.arr, fmt: fm, min: t.arr - t.dep, L: Ln, p: l.p, j: l.j, lab: lineLabel(Ln, l.p, l.j), cap: '→ ' + D.headsign(l.p, l.j), sub: hm(t.dep) + ' ' + s0 + ' → ' + hm(t.arr) + ' ' + endNm(gm)});
    });
    const wN = wg[wg.length - 1], tl = C.legTimes(res, lr0), mN = wmin(wN, c.egress);
    if (walkOk(wN)) fs.push({k: 'walk', pts: wN.pts, a: tl.arr, b: tl.arr + mN, fmt: fm, min: mN, cap: MG.tf('Pěšky do cíle'), sub: MG.tf('{0} min', mN) + ' · ' + fmtDist(wN.len)});
    if (fs.length) fs[fs.length - 1].dest = S.to.name;
    flyReady(prepFly(fs), ov.fly);
   } else if (ov.eu) {
    /* spojení mimo ČR (Transitous): úseky hned přes zastávky, skutečný tvar tratí se dotáhne a překreslí */
    const {it, from, to} = ov.eu, base = it.legs.map(legStops);
    if (from && isFinite(from.lat)) { pin(from, 'A'); all.push([from.lat, from.lon]); }
    if (to && isFinite(to.lat)) { pin(to, 'B'); all.push([to.lat, to.lon]); }
    base.forEach(pp => all.push(...pp)); fit(all);
    const gm0 = await euGeom(it, from, to).catch(() => null);
    if (!alive) return;
    /* pěší úseky bez tvaru (národní zdroje dávají jen začátek a konec, odhad cesty k nádraží) se dopočítají po chodnících */
    const gm = it.legs.map((l, k) => gm0 && gm0[k] && gm0[k].length > 1 ? gm0[k] : base[k]);
    for (let k = 0; k < it.legs.length; k++) {
     const l = it.legs[k], a = l.from, b = l.to;
     if (!l.walk || gm[k].length > 2 || !a || !b || !isFinite(a.lat) || !isFinite(b.lat) || MG.dist(a.lat, a.lon, b.lat, b.lon) < 40) continue;
     const w = await walkGeometry(a, b); if (!alive) return;
     if (!w.straight) gm[k] = w.pts;
    }
    it.legs.forEach((l, k) => {
     const pts = gm && gm[k] && gm[k].length > 1 ? gm[k] : base[k]; if (pts.length < 2) return;
     if (l.walk) { if (l.dur > 0) line(pts, '#2e8b57', {walk: true, w: 5}); return; }
     line(pts, l.L.c, {dur: 1 + k * .2});
     l.stops.forEach(st => { if (isFinite(st.lat)) stopDot({lat: st.lat, lon: st.lon, name: st.name, t: hmTz(st.t, st.tz)}, l.L.c, false); });
     stopDot({lat: l.from.lat, lon: l.from.lon, name: l.from.name, t: hmTz(l.dep, l.from.tz)}, l.L.c, true);
     stopDot({lat: l.to.lat, lon: l.to.lon, name: l.to.name, t: hmTz(l.arr, l.to.tz)}, l.L.c, true);
    });
    setInfo({kind: 'eu', src: it.src, title: ((from && from.name) || '') + ' → ' + ((to && to.name) || ''), steps: it.rides.map(l => ({L: l.L, from: hmTz(l.dep, l.from.tz) + ' ' + l.from.name, to: hmTz(l.arr, l.to.tz) + ' ' + l.to.name}))});
    /* průlet i mimo ČR: časy v místním čase zastávek */
    const fs = [], isR = it.legs.map(l => !l.walk), r0 = isR.indexOf(true), rN = isR.lastIndexOf(true); let prevEnd = null;
    it.legs.forEach((l, k) => {
     const pts = gm && gm[k] && gm[k].length > 1 ? gm[k] : base[k], a = Date.parse(l.dep), b = Date.parse(l.arr), tz = (l.from && l.from.tz) || (l.to && l.to.tz), fm = x => hmTz(new Date(x).toISOString(), tz);
     if (!pts.length || !isFinite(a) || !isFinite(b)) return;
     if (prevEnd != null && !l.walk && a - prevEnd >= 60000) fs.push({k: 'wait', pts: [pts[0]], a: prevEnd, b: a, fmt: fm, min: (a - prevEnd) / 60000, cap: MG.tf('Čekání na přestup'), sub: MG.tf('{0} min', Math.round((a - prevEnd) / 60000)) + ' · ' + l.from.name});
     prevEnd = b;
     if (l.walk) {
      if (!(l.dur > 0) || pts.length < 2) return;
      fs.push({k: 'walk', pts, a, b, fmt: fm, min: l.dur, cap: k < r0 || r0 < 0 ? MG.tf('Pěšky na zastávku {0}', l.to.name || '') : k > rN ? MG.tf('Pěšky do cíle') : MG.tf('Přestup pěšky na zastávku {0}', l.to.name || ''), sub: MG.tf('{0} min', l.dur) + (l.dist ? ' · ' + fmtDist(l.dist) : '')});
      return;
     }
     fs.push({k: 'ride', pts, a, b, fmt: fm, min: l.dur, L: l.L, lab: l.L.n, cap: '→ ' + (l.head || l.to.name), sub: hmTz(l.dep, l.from.tz) + ' ' + l.from.name + ' → ' + hmTz(l.arr, l.to.tz) + ' ' + l.to.name});
    });
    if (fs.length) fs[fs.length - 1].dest = (to && to.name) || '';
    flyReady(prepFly(fs), ov.fly);
   } else if (ov.trip) {
    const p = D.pt.get(ov.trip.pi); if (!p) { setLoading(false); return; }
    const Ln = D.ln.get(p.l), from = ov.trip.from || 0, gm = await rideGeometry(p, from, p.s.length - 1);
    if (!alive) return;
    /* vybrané vozidlo: trasa začíná tam, kde vozidlo právě je, a s jízdou se zkracuje */
    const vk = ov.trip.vkey, v0 = vk && (itsRef.current.get(vk) || ov.trip.v);
    const pts0 = v0 ? cutRoute(gm.pts, v0.lat, v0.lon, 3000) : gm.pts;
    const ln = line(pts0, Ln.c, {dur: vk ? .7 : 1.1}), lnIdx = dr.lines.length - 1;
    gm.stops.forEach((s, i) => { if (!vk || i > 0) stopDot(s, Ln.c, i === gm.stops.length - 1 || (!vk && i === 0)); });
    if (vk) trim.current = {key: vk, pts: pts0, upd(it) {
     if (!it || !isFinite(it.lat)) return; const np = cutRoute(this.pts, it.lat, it.lon, 1500); if (np === this.pts || np.length < 2) return;
     this.pts = np; try { ln.setLatLngs(np); ln._case && ln._case.setLatLngs(np); ln._flow && ln._flow.setLatLngs(np); } catch (_) {}
     if (dr.lines[lnIdx]) { dr.lines[lnIdx].pts = np; setDv(dr.v = Date.now()); }
    }};
    if (ov.auto) { setLoading(false); return; }
    all.push(...gm.pts); fit(all);
    setInfo({kind: 'trip', title: lineLabel(Ln, p, ov.trip.j) + ' → ' + D.headsign(p, ov.trip.j), steps: [{L: Ln, p, j: ov.trip.j, from: gm.stops[0] && gm.stops[0].name, to: gm.stops[gm.stops.length - 1] && gm.stops[gm.stops.length - 1].name, src: gm.src}]});
   } else if (ov.stop != null) {
    const s = D.st.get(ov.stop); if (!s) { setLoading(false); return; }
    for (const pg of s.pls) { const pl = D.pl.get(pg); if (pl) stopDot({lat: pl.lat, lon: pl.lon, name: s.name, st: s.g}, stopCol(), true); }
    dr.fit = [[s.lat - .002, s.lon - .003], [s.lat + .002, s.lon + .003]];
    m.flyTo([s.lat, s.lon], 17, {duration: .8});
    setInfo(null); setPop({g: s.g});
   } else if (ov.walk) {
    const a = ov.walk.from && ov.walk.from.lat != null ? ov.walk.from : geo.me, b = ov.walk.to; if (!a || !b) { setLoading(false); return; }
    const w = await walkGeometry(a, b); if (!alive) return;
    line(w.pts, '#2e8b57', {w: 6}); pin(a, 'A'); pin(b, 'B'); fit(w.pts);
    setInfo({kind: 'walk', title: 'Pěšky na ' + (b.name || 'cíl'), pts: w.pts, len: w.len, time: w.time, man: w.man || [], dest: b});
   }
   if (alive) setLoading(false);
  })();
  return () => { alive = false; m.off('zoomend', reoff); trim.current = null; };
 }, [ov && ov.at]);
 /* klepnutí na vozidlo: okénko u vozidla a jeho trasa od místa, kde právě je (když není zobrazené hledané spojení) */
 function pickVeh(it) {
  if (rideRef.current) return;
  setPop(null); setFull(false); setVeh({key: it.key, it});
  const o = ovR.current;
  if (!it.extra && it.p && (!o || o.auto)) setOv({trip: {pi: it.p.i, j: it.j, day: it.day, from: Math.max(0, (it.pos && it.pos.k) || 0), vkey: it.key, v: {lat: it.lat, lon: it.lon}}, auto: true, at: Date.now()});
  else if (o && o.auto) setOv(null);
 }
 function closeVeh() { if (rideRef.current) return; setVeh(null); setFull(false); if (ovR.current && ovR.current.auto) setOv(null); }
 function startRide(it) {
  if (!it || !it.p || it.extra || !mbToken()) return;
  setVeh(null); setFull(false); setPop(null); setLpick(false); setErr3d('');
  if (!is3d) setIs3d(true);
  setRide({it, at: Date.now()});
 }
 function endRide() {
  setRide(null); rideCtl.current = null; if (ovR.current && ovR.current.auto) setOv(null);
  const m = m3.current; if (m) try { m.easeTo({pitch: 60, zoom: Math.min(m.getZoom(), 17), duration: 900}); } catch (_) {}
 }
 /* jiné / náhodné vozidlo v okolí, které má trasu a 3D model */
 function otherRide() {
  const m = m3.current; const c = m ? m.getCenter() : {lat: view.current.c[0], lng: view.current.c[1]};
  const cand = vehiclesIn([c.lat - .06, c.lng - .09, c.lat + .06, c.lng + .09], [c.lat, c.lng], 200, {}).filter(x => x.p && !x.extra && hasModel(x.L) && !(x.pos && x.pos.end) && (!ride || x.key !== ride.it.key) && x.p.s.length >= 4);
  if (!cand.length) { MG.toast && MG.toast('V okolí teď nejede žádné vozidlo'); return; }
  startRide(cand[Math.floor(Math.random() * cand.length)]);
 }
 useEffect(() => { if (!is3d) { if (rideRef.current) endRide(); m3.current = null; } }, [is3d]);
 /* okénko jede s mapou i s vozidlem */
 useEffect(() => {
  if (!veh) return; let raf = 0, m2 = null, mm3 = null, t = 0; const bump = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => setVt(x => x + 1)); };
  const attach = () => { if (is3d) { if (m3.current) { mm3 = m3.current; mm3.on('move', bump); } else t = setTimeout(attach, 300); } else if (map.current) { m2 = map.current; m2.on('move zoom', bump); } };
  attach(); const iv = setInterval(bump, 150);
  return () => { cancelAnimationFrame(raf); clearTimeout(t); clearInterval(iv); if (m2) m2.off('move zoom', bump); if (mm3) mm3.off('move', bump); };
 }, [veh && veh.key, is3d]);
 /* po otevření celého spoje posunout mapu tak, aby vozidlo zůstalo vidět vedle panelu / nad ním */
 useEffect(() => {
  if (!full || !veh) return;
  const t = setTimeout(() => {
   const pn = document.querySelector('.vtrip'), it = curRef.current; if (!pn || !it || !el.current) return;
   const r = pn.getBoundingClientRect(), W = el.current.clientWidth, wide = W >= 760;
   const q = is3d ? m3.current && m3.current.project([it.lon, it.lat]) : map.current && map.current.latLngToContainerPoint([it.lat, it.lon]); if (!q) return;
   const tx = wide ? r.right + (W - r.right) / 2 : W / 2, ty = wide ? el.current.clientHeight * .45 : Math.max(90, r.top / 2 + 20);
   const dx = q.x - tx, dy = q.y - ty; if (Math.abs(dx) < 30 && Math.abs(dy) < 30) return;
   if (is3d && m3.current) m3.current.panBy([dx, dy], {duration: 500}); else if (map.current) map.current.panBy([dx, dy], {duration: .5});
  }, 80);
  return () => clearTimeout(t);
 }, [full]);
 const curRef = useRef(null);
 const curVeh = veh ? (((is3d ? m3.current && m3.current._its : itsRef.current) || new Map()).get(veh.key) || veh.it) : null;
 curRef.current = curVeh;
 let vpt = null;
 if (curVeh && !full) {
  try {
   const box = el.current && el.current.getBoundingClientRect(), W = box && box.width || 400;
   /* okénko u plynule jedoucího vozidla (ne u surové polohy z dat) */
   const sm = is3d ? m3.current && m3.current._mv : mvRef.current, so = sm && sm.get(veh.key), at = so && isFinite(so.lat) ? so : curVeh;
   const q = is3d ? (m3.current ? m3.current.project([at.lon, at.lat]) : null) : map.current ? map.current.latLngToContainerPoint([at.lat, at.lon]) : null;
   if (q && isFinite(q.x)) { const w = Math.min(300, W - 24), x = Math.max(w / 2 + 12, Math.min(W - w / 2 - 12, q.x)); vpt = {x, y: q.y, tx: Math.max(-w / 2 + 22, Math.min(w / 2 - 22, q.x - x)), below: q.y < 260}; }
  } catch (_) {}
 }
 const ps = pop && D.st.get(pop.g);
 const card = info && !(ov && ov.auto) ? <div className={'map-card glass has-h' + (min ? ' min' : '')}>
   <button className="mc-handle" onClick={() => setMin(v => !v)} aria-label={min ? 'Vysunout panel' : 'Zasunout panel'} aria-expanded={!min}><Ic n="fa-chevron-down" /></button>
   <div className="mc-scroll" data-lenis-prevent>
   <div className="mc-h"><b>{info.title}</b>{flyOk && (info.kind === 'conn' || info.kind === 'eu') ? <button className="mc-fly" onClick={startFly} title="Průlet trasou: pěšky na zastávku, jízda a pěšky do cíle" aria-label="Průlet trasou"><Ic n="fa-play" /> Průlet</button> : null}{info.kind !== 'walk' ? <button className={'mc-i' + (note ? ' on' : '')} onClick={() => setNote(v => !v)} aria-label="Odkud je trasa" title="Odkud je trasa"><Ic n="fa-info" /></button> : null}<button className="ib sm" onClick={() => { setOv(null); setInfo(null); setPop(null); nav.clearMap(); }} aria-label="Zavřít trasu" title="Zavřít trasu"><Ic n="fa-xmark" /></button></div>
   {note && info.kind === 'eu' ? <div className="mc-note">{info.src && NAT_SRC[info.src] ? <>Spojení: <a href={NAT_SRC[info.src].url} target="_blank" rel="noopener">{NAT_SRC[info.src].name}</a></> : <>Spojení a trasy mimo ČR: <a href="https://transitous.org/sources/" target="_blank" rel="noopener">Transitous a jeho zdroje dat</a></>} · © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a></div>
    : note && info.kind !== 'walk' ? <div className="mc-note">Trasy jsou ze skutečných tras linek v OpenStreetMap (jinak dopočítané po silnicích a kolejích), zastávky na svých místech. Trasy byly vytvořeny s pomocí AI.</div> : null}
   {info.steps ? info.steps.map((s, i) => <div key={i} className="mc-step"><LineBadge L={s.L} p={s.p} j={s.j} /><span>{s.dep != null ? hm(s.dep) + ' ' : ''}{s.from} → {s.arr != null ? hm(s.arr) + ' ' : ''}{s.to}</span></div>) : null}
   {info.kind === 'walk' ? <WalkNav info={info} nav={nav} map={map} dest={info.dest} /> : null}
   </div>
  </div> : null;
 const riding = !!(ride && is3d), flying = !!(fly && flySegs.current);
 return <div className={'mapscr' + (ps || card || flying ? ' has-card' : '') + (is3d ? ' is3d' : '') + (full && curVeh ? ' has-trip' : '') + (riding ? ' riding' : '') + (flying ? ' flying' : '')}>
  {offline ? <div className="map-off"><Empty icon="fa-map" title="Mapa teď není dostupná">Mapa bude dostupná, až budete zase online. Odjezdy a hledání spojení fungují i bez internetu.</Empty></div> : null}
  <div className="map" ref={el} data-lenis-prevent />
  {!mbToken() ? <div className="map-nob"><Ic n="fa-map" /> Mapový podklad Mapbox není k dispozici</div> : null}
  <div className="map-top">
   {ov && ov.back && (ov.back.pages.length || ov.back.tab !== 'map') && !riding ? <button className="map-back glass" onClick={() => nav.mapBack(ov.back)}><Ic n="fa-arrow-left" /> {backLabel(ov.back)}</button> : null}
   {ov && !ov.auto && !info && !loading ? <button className="ib glass" onClick={() => { setOv(null); setInfo(null); setPop(null); nav.clearMap(); }} aria-label="Zrušit trasu" title="Zrušit trasu"><Ic n="fa-xmark" /></button> : null}
   <span className="sp" />
   {is3d && !riding && !flying ? <button className="ib glass" onClick={otherRide} title="Jízda vozidlem – náhodné vozidlo v okolí" aria-label="Jízda vozidlem"><Ic n="fa-video" /></button> : null}
   <button className={'ib glass' + (showVeh ? ' on' : '')} onClick={() => setShowVeh(v => !v)} title="Vozidla" aria-label="Vozidla"><Ic n="fa-bus" /></button>
   <button className="ib glass" onClick={async () => { const me = geo.me || await geo.locate(); if (!me) { MG.toast && MG.toast('Poloha není dostupná'); return; } if (is3d && m3.current) m3.current.flyTo({center: [me.lon, me.lat], zoom: Math.max(16, m3.current.getZoom()), duration: 900}); else if (map.current) map.current.flyTo([me.lat, me.lon], 16, {duration: .8}); }} title="Vycentrovat na moji polohu" aria-label="Moje poloha"><Ic n="fa-location-crosshairs" /></button>
   <button className={'ib glass' + (lpick ? ' on' : '')} onClick={() => setLpick(v => !v)} title="Podklad mapy" aria-label="Podklad mapy"><Ic n="fa-layer-group" /></button>
   {mbToken() ? <button className={'ib glass txt' + (is3d ? ' on' : '')} onClick={() => { setErr3d(''); setLpick(false); setIs3d(v => !v); }} title={is3d ? 'Zpět na 2D mapu' : '3D mapa'} aria-label="3D mapa">{is3d ? '2D' : '3D'}</button> : null}
  </div>
  {lpick && !is3d ? (() => { const c = view.current.c, z = Math.max(8, Math.min(15, Math.round(view.current.z) - 1)), dk = isDark();
   return <LayerPick value={layer} onPick={k => { setLayer(k); setLpick(false); }} opts={[['basic', 'Základní', thumbUrl('basic', dk, c, z)], ['map', dk ? 'Tmavá' : 'Světlá', thumbUrl('map', dk, c, z)], ['sat', 'Letecká', thumbUrl('sat', dk, c, z)]]} />; })() : null}
  {lpick && is3d ? <LayerPick value={light3d || lightPreset()} onPick={k => { setLight3d(k); setLpick(false); }} opts={LIGHTS}
   foot={<button className={'lp-auto' + (!light3d ? ' on' : '')} onClick={() => { setLight3d(''); setLpick(false); }}><Ic n="fa-sun" /> Podle slunce</button>} /> : null}
  {is3d ? <Map3D center={view.current.c} zoom={view.current.z} data={drawn.current} showVeh={showVeh} lines={routeLines.current} vehRender={vehHtml} onVeh={v => pickVeh(v)} onStop={g => { if (rideRef.current) return; closeVeh(); setPop({g}); }} onMapClick={() => { setPop(null); closeVeh(); }} trimKey={() => trim.current && trim.current.key} onReady={m => { m3.current = m; }} light={light3d} me={geo.me}
   onError={e => { setErr3d(e); setIs3d(false); }} onMove={(bb) => { ctx.mapBounds = bb; }} /> : null}
  {is3d ? <Joystick get={() => m3.current} ctl={rideCtl} /> : null}
  <div className="zoom3d glass"><button aria-label="Přiblížit" title="Přiblížit" onClick={() => { if (is3d && rideCtl.current && rideCtl.current.zoom(1)) return; const m = is3d ? m3.current : map.current; m && m.zoomIn(); }}><Ic n="fa-plus" /></button><button aria-label="Oddálit" title="Oddálit" onClick={() => { if (is3d && rideCtl.current && rideCtl.current.zoom(-1)) return; const m = is3d ? m3.current : map.current; m && m.zoomOut(); }}><Ic n="fa-minus" /></button></div>
  {riding ? <Ride3D key={ride.at} it={ride.it} getMap={() => m3.current} ctl={rideCtl} trim={trim} onEnd={endRide} onOther={otherRide}
   setRoute={(from, lat, lon) => { const x = ride.it; setOv({trip: {pi: x.p.i, j: x.j, day: x.day, from, vkey: '__ride', v: {lat, lon}}, auto: true, at: Date.now()}); }} /> : null}
  {err3d ? <div className="map-load glass"><Ic n="fa-triangle-exclamation" /> {err3d}</div> : null}
  {loading ? <div className="map-load glass"><span className="spin" /> Načítám trasu</div> : null}
  {flying ? <Fly key={fly.at} segs={flySegs.current} is3d={is3d} get2d={() => map.current} get3d={() => m3.current} fit={drawn.current.fit} onClose={() => setFly(null)} /> : null}
  {curVeh && vpt && !ps && !riding && !flying ? <VehPop it={curVeh} pt={vpt} onClose={closeVeh} onFull={() => setFull(true)} onRide={mbToken() ? () => startRide(curVeh) : null} /> : null}
  {curVeh && full && curVeh.p && !curVeh.extra && !riding && !flying ? <VehTrip it={curVeh} onClose={() => setFull(false)} nav={nav} /> : null}
  {ps && !riding && !flying ? <div className="map-pop glass" data-lenis-prevent>
   <span className="scard-ic"><Ic n="fa-location-dot" /></span>
   <div className="mp-tx"><b>{ps.name}</b><span className="mp-ln">{D.stLines(ps.g).slice(0, 8).map(Ln => <LineBadge key={Ln.i} L={Ln} />)}</span>{geo.me ? <small className="mut">{walkMin(MG.dist(geo.me.lat, geo.me.lon, ps.lat, ps.lon))} min pěšky</small> : null}</div>
   <button className="btn dep65" onClick={() => nav.openStop(ps.g)}>Odjezdy</button>
   <button className="ib sm" onClick={() => setPop(null)} aria-label="Zavřít"><Ic n="fa-xmark" /></button>
  </div> : riding || flying ? null : card}
 </div>;
}
