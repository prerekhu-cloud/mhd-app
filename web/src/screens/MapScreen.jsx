/* Mapa – jen na vyžádání: trasa spojení / spoje / pěší cesty, zastávky na skutečných místech a vozidla ve výřezu */
import React, {useEffect, useRef, useState} from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {gsap} from 'gsap';
import {MG, D, C, geo, ctx, fmtDist, hm, lineLabel, shortName, mbToken} from '../core.js';
import {Ic, LineBadge, DelayPill, Spinner} from '../ui.jsx';
import {useNav} from '../App.jsx';
import {useMGEvent, useStored} from '../hooks.js';
import Map3D from './Map3D.jsx';
import {rideGeometry, walkGeometry, SRC_TXT} from '../routes.js';
import {activeIn, placeAll} from '../vehicles.js';

let grid = null, gridN = 0;
const GC = .02;
function stopsIn(S, W, N, E) {
 if (!grid || gridN !== D.st.size) { grid = new Map(); gridN = D.st.size; for (const s of D.st.values()) { if (!s.lines.size) continue; const k = Math.floor(s.lat / GC) + ':' + Math.floor(s.lon / GC); (grid.get(k) || grid.set(k, []).get(k)).push(s); } }
 const out = []; for (let a = Math.floor(S / GC); a <= Math.floor(N / GC); a++) for (let b = Math.floor(W / GC); b <= Math.floor(E / GC); b++) { const c = grid.get(a + ':' + b); if (c) for (const s of c) if (s.lat >= S && s.lat <= N && s.lon >= W && s.lon <= E) out.push(s); }
 return out;
}
const vehHtml = (it) => { const Ln = it.L, x = it.x, d = x && x.d != null ? (x.d <= .5 ? '✓' : '+' + Math.round(x.d)) : ''; const cls = x ? (x.d == null ? 'on' : x.d <= .5 ? 'ok' : x.d <= 3 ? 'mid' : 'bad') : ''; return '<div class="mveh' + (Ln.k === 'vlak' ? ' train' : '') + '" style="--lc:' + Ln.c + ';--lt:' + Ln.tc + '"><b>' + MG.h(lineLabel(Ln, it.p, it.j)) + '</b>' + (x ? '<i class="' + cls + '">' + (d || '•') + '</i>' : '') + '</div>'; };

/* podklad mapy: Mapbox jako v OpavaGO (světlý / tmavý podle vzhledu, základní, satelit);
   bez tokenu Esri (světlé / tmavé plátno s popisky, uliční mapa, letecké snímky) – funguje bez klíče */
const ATTR_MB = '© <a href="https://www.mapbox.com/about/maps/">Mapbox</a> © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
const ESRI = n => 'https://server.arcgisonline.com/ArcGIS/rest/services/' + n + '/MapServer/tile/{z}/{y}/{x}';
function baseLayer(kind, dark) {
 const tok = mbToken();
 if (tok) {
  const st = kind === 'sat' ? 'satellite-streets-v12' : kind === 'basic' ? 'streets-v12' : dark ? 'dark-v11' : 'light-v11';
  return L.tileLayer('https://api.mapbox.com/styles/v1/mapbox/' + st + '/tiles/512/{z}/{x}/{y}@2x?access_token=' + tok, {tileSize: 512, zoomOffset: -1, maxZoom: 20, crossOrigin: true, attribution: ATTR_MB + ' · CIS JŘ'});
 }
 if (kind === 'sat') return L.tileLayer(ESRI('World_Imagery'), {maxZoom: 20, maxNativeZoom: 19, attribution: 'Powered by Esri · Maxar, Earthstar Geographics · CIS JŘ'});
 if (kind === 'basic') return L.tileLayer(ESRI('World_Street_Map'), {maxZoom: 20, maxNativeZoom: 19, attribution: 'Powered by Esri · HERE, Garmin, © OpenStreetMap · CIS JŘ'});
 const c = dark ? 'Dark' : 'Light', o = {maxZoom: 20, maxNativeZoom: 16};
 return L.layerGroup([L.tileLayer(ESRI('Canvas/World_' + c + '_Gray_Base'), {...o, attribution: 'Powered by Esri · HERE, Garmin, © OpenStreetMap · CIS JŘ'}), L.tileLayer(ESRI('Canvas/World_' + c + '_Gray_Reference'), o)]);
}
const LAYERS = [['map', 'Mapa', 'fa-map'], ['basic', 'Základní', 'fa-road'], ['sat', 'Satelit', 'fa-satellite']];
const isDark = () => document.documentElement.dataset.theme === 'dark';

/* animované „nakreslení“ čáry (GSAP) */
function drawIn(layer, dur) {
 const path = layer && layer._path; if (!path || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
 const len = path.getTotalLength ? path.getTotalLength() : 0; if (!len) return;
 path.style.strokeDasharray = len; path.style.strokeDashoffset = len;
 gsap.to(path, {strokeDashoffset: 0, duration: dur || 1.1, ease: 'power2.inOut', onComplete: () => { path.style.strokeDasharray = ''; }});
}

export default function MapScreen({overlay}) {
 const nav = useNav(), el = useRef(null), map = useRef(null), layers = useRef({}), base = useRef(null), drawn = useRef({v: 0, lines: [], stops: [], pins: [], fit: []});
 const [info, setInfo] = useState(null), [veh, setVeh] = useState(null), [showVeh, setShowVeh] = useState(true), [loading, setLoading] = useState(false);
 const [ov, setOv] = useState(overlay), [layer, setLayer] = useStored('v2-map-layer', 'map'), [lpick, setLpick] = useState(false);
 const [is3d, setIs3d] = useState(false), [err3d, setErr3d] = useState(''), [dv, setDv] = useState(0), view = useRef({c: [49.8, 15.5], z: 7});
 useEffect(() => { setOv(overlay); }, [overlay && overlay.at]);
 useMGEvent('me'); const thv = useMGEvent(['theme', 'mapbox']);
 /* podklad mapy podle volby, vzhledu a tokenu */
 useEffect(() => {
  const m = map.current; if (!m) return;
  if (base.current) m.removeLayer(base.current);
  base.current = baseLayer(layer, isDark()).addTo(m); base.current.bringToBack && base.current.bringToBack();
 }, [layer, thv]);
 /* mapa */
 useEffect(() => {
  const m = map.current = L.map(el.current, {zoomControl: false, preferCanvas: false, minZoom: 6, maxZoom: 19, zoomSnap: .5, attributionControl: true});
  base.current = baseLayer(MG.store.get('v2-map-layer', 'map'), isDark()).addTo(m);
  const c = geo.me ? [geo.me.lat, geo.me.lon] : [49.8, 15.5];
  m.setView(c, geo.me ? 15 : 7);
  m.createPane('route').style.zIndex = 420; m.createPane('stops').style.zIndex = 450; m.createPane('veh').style.zIndex = 620;
  layers.current = {stops: L.layerGroup().addTo(m), route: L.layerGroup().addTo(m), veh: L.layerGroup().addTo(m), me: L.layerGroup().addTo(m), rsvg: L.svg({pane: 'route', padding: .5})};
  const upd = () => { const b = m.getBounds().pad(.2); ctx.mapBounds = [b.getSouth(), b.getWest(), b.getNorth(), b.getEast()]; const c = m.getCenter(); view.current = {c: [c.lat, c.lng], z: m.getZoom()}; drawStops(); };
  m.on('moveend', upd); upd();
  setTimeout(() => m.invalidateSize(), 60);
  const ro = new ResizeObserver(() => m.invalidateSize({pan: false})); ro.observe(el.current);
  return () => { ro.disconnect(); ctx.mapBounds = null; m.remove(); map.current = null; };
 }, []);
 /* moje poloha */
 useEffect(() => {
  const m = map.current; if (!m || !geo.me) return; const g = layers.current.me; g.clearLayers();
  L.circle([geo.me.lat, geo.me.lon], {radius: geo.me.acc || 30, color: '#9ec5ff', weight: 1, fillOpacity: .12, interactive: false}).addTo(g);
  L.marker([geo.me.lat, geo.me.lon], {icon: L.divIcon({className: '', html: '<div class="me-dot"></div>', iconSize: [0, 0]}), interactive: false}).addTo(g);
 }, [geo.me && geo.me.lat, geo.me && geo.me.lon]);
 function drawStops() {
  const m = map.current; if (!m) return; const g = layers.current.stops; g.clearLayers();
  if (m.getZoom() < 15) return; const b = m.getBounds().pad(.1);
  for (const s of stopsIn(b.getSouth(), b.getWest(), b.getNorth(), b.getEast())) {
   const c = L.circleMarker([s.lat, s.lon], {radius: 5, color: isDark() ? '#f2a15c' : '#f73b20', weight: 2.5, fillColor: '#fff', fillOpacity: 1, pane: 'stops'});
   c.bindTooltip(MG.h(s.name), {direction: 'top', offset: [0, -6], className: 'mtip'});
   c.on('click', () => nav.openStop(s.g)); c.addTo(g);
  }
 }
 /* vozidla ve výřezu */
 useEffect(() => {
  if (!showVeh) { layers.current.veh && layers.current.veh.clearLayers(); return; }
  const mk = new Map();
  const tick = () => {
   const m = map.current; if (!m || document.hidden) return; const z = m.getZoom(), g = layers.current.veh;
   if (z < 9.5 && !(ov && ov.trip)) { g.clearLayers(); mk.clear(); return; }
   const b = m.getBounds().pad(.1), bb = [b.getSouth(), b.getWest(), b.getNorth(), b.getEast()];
   const ins = activeIn(bb[0], bb[1], bb[2], bb[3], {trainsOnly: z < 12});
   if (z >= 13) for (const it of ins) if (!it.p.g) D.wantShape(it.p);
   const c = m.getCenter(), its = placeAll(ins, bb, [c.lat, c.lng], 220), keep = new Set();
   for (const it of its) {
    keep.add(it.key); const h = vehHtml(it); let x = mk.get(it.key);
    if (!x) { x = L.marker([it.lat, it.lon], {icon: L.divIcon({className: 'mveh-ic', html: h, iconSize: [0, 0]}), pane: 'veh'}); x._h = h; x._it = it; x.on('click', () => { setVeh(x._it); }); x.addTo(g); mk.set(it.key, x); }
    else { x.setLatLng([it.lat, it.lon]); x._it = it; if (x._h !== h) { x._h = h; const e = x.getElement(); if (e) e.innerHTML = h; } }
   }
   for (const [k, x] of mk) if (!keep.has(k)) { g.removeLayer(x); mk.delete(k); }
  };
  tick(); const t = setInterval(tick, 2500); const onLive = () => tick(); MG.on('live', onLive); map.current && map.current.on('moveend', tick);
  return () => { clearInterval(t); MG.off('live', onLive); map.current && map.current.off('moveend', tick); layers.current.veh && layers.current.veh.clearLayers(); };
 }, [showVeh, ov && ov.at]);
 /* překryv: spojení, spoj, zastávka, pěší cesta */
 useEffect(() => {
  const m = map.current; if (!m) return; const g = layers.current.route, R = layers.current.rsvg; g.clearLayers(); setInfo(null);
  const dr = drawn.current = {v: Date.now(), lines: [], stops: [], pins: [], fit: []}; setDv(dr.v);
  if (!ov) return;
  let alive = true; setLoading(true);
  const line = (pts, color, opt) => { dr.lines.push({pts, color, walk: !!(opt && opt.walk), w: opt && opt.w}); setDv(dr.v = Date.now()); const a = L.polyline(pts, {renderer: R, color: '#fff', weight: (opt && opt.w || 6) + 4, opacity: .95, lineCap: 'round', lineJoin: 'round', interactive: false, dashArray: opt && opt.walk ? '1 10' : null}).addTo(g); const b = L.polyline(pts, {renderer: R, color, weight: opt && opt.w || 6, opacity: 1, lineCap: 'round', lineJoin: 'round', interactive: false, dashArray: opt && opt.walk ? '1 10' : null}).addTo(g); if (!(opt && opt.walk)) { drawIn(a, opt && opt.dur); drawIn(b, opt && opt.dur); } return b; };
  const stopDot = (s, color, big) => { dr.stops.push({lat: s.lat, lon: s.lon, name: s.name, t: s.t, st: s.st, color, big}); const c = L.circleMarker([s.lat, s.lon], {renderer: R, radius: big ? 7 : 4.5, color, weight: 3, fillColor: big ? color : '#fff', fillOpacity: 1}).addTo(g); c.bindTooltip(MG.h(s.name) + (s.t ? ' · ' + s.t : ''), {direction: 'top', offset: [0, -6], className: 'mtip', permanent: !!big}); if (s.st != null) c.on('click', () => nav.openStop(s.st)); return c; };
  const pin = (p, t) => (dr.pins.push({lat: p.lat, lon: p.lon, t}), L.marker([p.lat, p.lon], {icon: L.divIcon({className: '', html: '<span class="mpin' + (t === 'B' ? ' b' : '') + '">' + t + '</span>', iconSize: [0, 0]}), pane: 'veh', interactive: false}).addTo(g));
  const fit = (pts) => { dr.fit = pts.slice(); if (pts.length) m.flyToBounds(L.latLngBounds(pts), {paddingTopLeft: [30, 90], paddingBottomRight: [30, 260], maxZoom: 17, duration: .8}); };
  (async () => {
   const all = [];
   if (ov.conn) {
    const S = nav.search, res = S.res, c = res && res.results[S.sel || 0]; if (!c) { setLoading(false); return; }
    const rides = c.legs.filter(l => !l.walk), steps = [];
    const pl0 = D.pl.get(rides[0].p.s[rides[0].bi]);
    pin(S.from, 'A'); pin(S.to, 'B'); all.push([S.from.lat, S.from.lon], [S.to.lat, S.to.lon]);
    for (let k = 0; k < rides.length; k++) { const l = rides[k], q = D.pl.get(l.p.s[l.bi]), r = D.pl.get(l.p.s[l.ai]); all.push([q.lat, q.lon], [r.lat, r.lon]); }
    fit(all);
    const walks = [[S.from, {lat: pl0.lat, lon: pl0.lon}]];
    for (let k = 1; k < rides.length; k++) { const a = D.pl.get(rides[k - 1].p.s[rides[k - 1].ai]), b = D.pl.get(rides[k].p.s[rides[k].bi]); walks.push([{lat: a.lat, lon: a.lon}, {lat: b.lat, lon: b.lon}]); }
    const lr = rides[rides.length - 1], plN = D.pl.get(lr.p.s[lr.ai]); walks.push([{lat: plN.lat, lon: plN.lon}, S.to]);
    const geoms = await Promise.all(rides.map(l => rideGeometry(l.p, l.bi, l.ai)));
    if (!alive) return;
    geoms.forEach((gm, k) => {
     const l = rides[k], Ln = D.ln.get(l.p.l), t = C.legTimes(res, l);
     line(gm.pts, Ln.c, {dur: 1 + k * .2});
     gm.stops.forEach((s, i) => stopDot({...s, t: i === 0 ? hm(t.dep) : i === gm.stops.length - 1 ? hm(t.arr) : ''}, Ln.c, i === 0 || i === gm.stops.length - 1));
     steps.push({L: Ln, p: l.p, j: l.j, from: gm.stops[0] && gm.stops[0].name, to: gm.stops[gm.stops.length - 1] && gm.stops[gm.stops.length - 1].name, dep: t.dep, arr: t.arr, src: gm.src});
    });
    setInfo({kind: 'conn', title: S.from.name + ' → ' + S.to.name, steps});
    const wg = await Promise.all(walks.map(([a, b]) => walkGeometry(a, b)));
    if (!alive) return; wg.forEach(w => { if (w.pts.length > 1 && (w.len || 0) > 15) line(w.pts, '#2e8b57', {walk: true, w: 5}); });
   } else if (ov.trip) {
    const p = D.pt.get(ov.trip.pi); if (!p) { setLoading(false); return; }
    const Ln = D.ln.get(p.l), from = ov.trip.from || 0, gm = await rideGeometry(p, from, p.s.length - 1);
    if (!alive) return;
    line(gm.pts, Ln.c); gm.stops.forEach((s, i) => stopDot(s, Ln.c, i === 0 || i === gm.stops.length - 1)); all.push(...gm.pts); fit(all);
    setInfo({kind: 'trip', title: lineLabel(Ln, p, ov.trip.j) + ' → ' + D.headsign(p, ov.trip.j), steps: [{L: Ln, p, j: ov.trip.j, from: gm.stops[0] && gm.stops[0].name, to: gm.stops[gm.stops.length - 1] && gm.stops[gm.stops.length - 1].name, src: gm.src}]});
   } else if (ov.stop != null) {
    const s = D.st.get(ov.stop); if (!s) { setLoading(false); return; }
    for (const pg of s.pls) { const pl = D.pl.get(pg); if (pl) stopDot({lat: pl.lat, lon: pl.lon, name: s.name, st: s.g}, '#f73b20', true); }
    dr.fit = [[s.lat - .002, s.lon - .003], [s.lat + .002, s.lon + .003]];
    m.flyTo([s.lat, s.lon], 17, {duration: .8});
    setInfo({kind: 'stop', title: s.name, st: s.g});
   } else if (ov.walk) {
    const a = ov.walk.from && ov.walk.from.lat != null ? ov.walk.from : geo.me, b = ov.walk.to; if (!a || !b) { setLoading(false); return; }
    const w = await walkGeometry(a, b); if (!alive) return;
    line(w.pts, '#2e8b57', {w: 6}); pin(a, 'A'); pin(b, 'B'); fit(w.pts);
    setInfo({kind: 'walk', title: 'Pěšky na ' + (b.name || 'cíl'), len: w.len, time: w.time, man: w.man || []});
   }
   setLoading(false);
  })();
  return () => { alive = false; };
 }, [ov && ov.at]);
 /* trasa vybraného vozidla */
 const vehRoute = () => { if (!veh) return; setOv({trip: {pi: veh.p.i, j: veh.j, day: veh.day, from: Math.max(0, veh.pos.k || 0)}, at: Date.now()}); setVeh(null); };
 return <div className="mapscr">
  <div className="map" ref={el} data-lenis-prevent />
  <div className="map-top">
   {ov ? <button className="ib glass" onClick={() => { setOv(null); setInfo(null); }} aria-label="Zrušit trasu" title="Zrušit trasu"><Ic n="fa-xmark" /></button> : null}
   <span className="sp" />
   <button className={'ib glass' + (showVeh ? ' on' : '')} onClick={() => setShowVeh(v => !v)} title="Vozidla" aria-label="Vozidla"><Ic n="fa-bus" /></button>
   <button className="ib glass" onClick={async () => { const me = geo.me || await geo.locate(); if (me && map.current) { setIs3d(false); map.current.flyTo([me.lat, me.lon], 16, {duration: .8}); } }} title="Moje poloha" aria-label="Moje poloha"><Ic n="fa-location-crosshairs" /></button>
   {!is3d ? <button className={'ib glass' + (lpick ? ' on' : '')} onClick={() => setLpick(v => !v)} title="Podklad mapy" aria-label="Podklad mapy"><Ic n="fa-layer-group" /></button> : null}
   {mbToken() ? <button className={'ib glass txt' + (is3d ? ' on' : '')} onClick={() => { setErr3d(''); setLpick(false); setIs3d(v => !v); }} title={is3d ? 'Zpět na 2D mapu' : '3D mapa (Mapbox)'} aria-label="3D mapa">{is3d ? '2D' : '3D'}</button> : null}
  </div>
  {lpick && !is3d ? <div className="layers glass">{LAYERS.map(([k, t, ic]) => <button key={k} className={layer === k ? 'on' : ''} onClick={() => { setLayer(k); setLpick(false); }}><Ic n={ic} />{t}</button>)}</div> : null}
  {is3d ? <Map3D center={view.current.c} zoom={view.current.z} data={drawn.current} showVeh={showVeh} vehRender={vehHtml} onVeh={setVeh} onStop={g => nav.openStop(g)}
   onError={e => { setErr3d(e); setIs3d(false); }} onMove={(bb) => { ctx.mapBounds = bb; }} /> : null}
  {err3d ? <div className="map-load glass"><Ic n="fa-triangle-exclamation" /> {err3d}</div> : null}
  {loading ? <div className="map-load glass"><span className="spin" /> Načítám trasu ze skutečných mapových dat…</div> : null}
  {veh ? <div className="map-card glass" data-lenis-prevent>
   <div className="mc-h"><LineBadge L={veh.L} p={veh.p} j={veh.j} big /><b>→ {veh.head}</b><DelayPill x={veh.x} plan /><button className="ib sm" onClick={() => setVeh(null)} aria-label="Zavřít"><Ic n="fa-xmark" /></button></div>
   <div className="mc-st">{(() => { const t = D.tripTimes(veh), k0 = (veh.pos.k || 0) + 1; const out = []; for (let k = k0; k < Math.min(veh.p.s.length, k0 + 4); k++) { const pl = D.pl.get(veh.p.s[k]); out.push(<div key={k}><span>{shortName(pl ? D.stName(pl.st) : '?', veh.L.city)}</span><b>{hm(t.arr[k] + (veh.day - C.clk().day) * 1440 + (veh.dl || 0))}</b></div>); } return out; })()}</div>
   <button className="btn pink wide" onClick={vehRoute}><Ic n="fa-route" /> Trasa do cíle</button>
  </div> : info ? <div className="map-card glass" data-lenis-prevent>
   <div className="mc-h"><b>{info.title}</b></div>
   {info.steps ? info.steps.map((s, i) => <div key={i} className="mc-step"><LineBadge L={s.L} p={s.p} j={s.j} /><span>{s.dep != null ? hm(s.dep) + ' ' : ''}{s.from} → {s.arr != null ? hm(s.arr) + ' ' : ''}{s.to}</span><small>{SRC_TXT[s.src]}</small></div>) : null}
   {info.kind === 'walk' ? <div className="mc-walk"><b>{fmtDist(info.len || 0)}</b> · asi {Math.round(info.time || 0)} min po chodnících{info.man.length ? <ol>{info.man.slice(0, 6).map((x, i) => <li key={i}>{x.t}</li>)}</ol> : null}</div> : null}
   {info.kind === 'stop' ? <button className="btn pink wide" onClick={() => nav.openStop(info.st)}><Ic n="fa-clock" s="regular" /> Odjezdy</button> : null}
   <div className="mc-note"><Ic n="fa-circle-info" /> Trasy jsou ze skutečných tras linek v OpenStreetMap (jinak dopočítané po silnicích a kolejích), zastávky na svých místech.</div>
  </div> : null}
 </div>;
}
