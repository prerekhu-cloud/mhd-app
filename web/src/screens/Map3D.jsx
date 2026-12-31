/* 3D mapa přes Mapbox GL (jako v OpavaGO): styl Mapbox Standard s 3D budovami a světlem podle denní doby.
   Kreslí stejnou trasu, zastávky a vozidla jako 2D mapa; ovládání joystickem a +/− (v MapScreen). */
import React, {useEffect, useRef} from 'react';
import {MG, D, mbToken} from '../core.js';
import {vehiclesIn} from '../vehicles.js';
import {Ic} from '../ui.jsx';
import {polesUp, loadWires, wiresReady, segUnderWire} from '../trolej.js';
import {vehicleSpec, modelId, cabFront, modelUrl as genModelUrl} from '../models3d.js';
import {loadTrakce, trakceReady} from '../trakce.js';
import {Motion, routeAt, project, backOff} from '../motion.js';
export {routeAt};

const MB = 'https://api.mapbox.com/mapbox-gl-js/v3.15.0/';
let mbP = null;
export const loadMapbox = () => mbP || (mbP = new Promise((ok, ko) => {
 if (window.mapboxgl) return ok(window.mapboxgl);
 const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = MB + 'mapbox-gl.css'; document.head.appendChild(l);
 const s = document.createElement('script'); s.src = MB + 'mapbox-gl.js'; s.async = true;
 s.onload = () => window.mapboxgl ? ok(window.mapboxgl) : ko(Error('Mapbox se nepodařilo načíst'));
 s.onerror = () => { mbP = null; ko(Error('Mapbox se nepodařilo načíst')); };
 document.head.appendChild(s);
}));

/* světlo podle skutečného slunce (východ a západ z předpovědi počasí, jinak odhad) */
export function lightPreset() {
 const now = MG.nowMin(), wx = MG.app.wxData, toMin = t => { const m = String(t || '').match(/T(\d\d):(\d\d)/); return m ? +m[1] * 60 + +m[2] : null; };
 const sr = (wx && wx.daily && toMin(wx.daily.sunrise && wx.daily.sunrise[0])) ?? 420, ss = (wx && wx.daily && toMin(wx.daily.sunset && wx.daily.sunset[0])) ?? 1020;
 if (Math.abs(now - sr) <= 35) return 'dawn';
 if (Math.abs(now - ss) <= 35) return 'dusk';
 return now > sr && now < ss ? 'day' : 'night';
}
const fc = (features) => ({type: 'FeatureCollection', features});
function overlayGeo(data) {
 const lines = [], casing = [], stops = [];
 for (const ln of (data && data.lines) || []) {
  const f = {type: 'Feature', properties: {c: ln.color, w: ln.w || 6, walk: ln.walk ? 1 : 0, o: ln.o || 0}, geometry: {type: 'LineString', coordinates: ln.pts.map(p => [p[1], p[0]])}};
  lines.push(f); if (!ln.walk) casing.push(f);
 }
 for (const s of (data && data.stops) || []) stops.push({type: 'Feature', properties: {c: s.color, big: s.big ? 1 : 0, name: s.name + (s.t ? ' · ' + s.t : ''), st: s.st != null ? s.st : -1}, geometry: {type: 'Point', coordinates: [s.lon, s.lat]}});
 return {lines: fc(lines), casing: fc(casing), stops: fc(stops)};
}
/* „běžící“ trasa jako v OpavaGO: čárkovaná bílá čára, jejíž vzor se každých 70 ms posune o kousek */
const DASH_SEQ = [[0, 4, 3], [.5, 4, 2.5], [1, 4, 2], [1.5, 4, 1.5], [2, 4, 1], [2.5, 4, .5], [3, 4, 0], [0, .5, 3, 3.5], [0, 1, 3, 3], [0, 1.5, 3, 2.5], [0, 2, 3, 2], [0, 2.5, 3, 1.5], [0, 3, 3, 1], [0, 3.5, 3, .5]];
const RM = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
/* 3D modely vozidel: vlastní ilustrační modely (models3d.js) podle druhu vozidla, dopravce a města – bez čísel;
   od přiblížení 14,5, při menším přiblížení trochu zvětšené; stojí na trase spoje a jsou natočené podle ní */
export const MZ = 14.5, ROT0 = 180;   /* model má předek na +Z = na jih; natočení roste po směru hodin */
export const hasModel = (L) => !!vehicleSpec(L);
export const specOf = (it, pos, el) => it && it.L ? vehicleSpec(it.L, it.p, it.j, it.live, pos, el) : null;
const R2D = 180 / Math.PI, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/* články a vozy jako samostatné prvky vrstvy modelů: každý stojí na trase ve své vzdálenosti a je natočený
   podle trasy v tom místě – kloubová vozidla, tramvaje a vlaky se tak v zatáčkách lomí jako skutečné.
   at(s) → [lat, lon, směr] ve vzdálenosti s, čelo vozidla je v s0 */
export function carFeats(spec, at, s0, opt) {
 opt = opt || {}; const out = [], secs = spec.secs || []; let off = 0;
 secs.forEach((c, i) => {
  const cc = s0 + 1 - off - c.len / 2; off += c.len + (c.gap || 0);
  /* článek / vůz stojí na dvou podvozcích (nápravách) na trase: poloha = střed mezi nimi, směr = spojnice –
     v oblouku se tak souprava plynule lomí a natočení se nemění skokem na lomech trasy */
  const k = c.len * .34, a = at(cc - k), b = at(cc + k); let q;
  if (a && b && MG.dist(a[0], a[1], b[0], b[1]) > .5) q = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, MG.bearing(a[0], a[1], b[0], b[1])];
  else q = at(cc);
  if (!q) return;
  const flip = i === secs.length - 1 && i > 0 && cabFront(c.v);
  const id = modelId(spec, c, spec.poles && opt.up && (c.v === 'solo' || c.v === 'a1'));
  out.push({type: 'Feature', properties: {m: id, k: opt.key || '', u: spec.kind === 'metro' && !opt.ride ? 1 : 0, rot: [0, 0, ((flip ? q[2] + 180 : q[2]) + ROT0) % 360]}, geometry: {type: 'Point', coordinates: [q[1], q[0]]}});
 });
 return out;
}
const stopD = (g, k) => g.cd[g.x[clamp(k, 0, g.x.length - 1)]];
const stopIdx = (g, s) => { let k = 0; while (k < g.x.length - 1 && stopD(g, k + 1) <= s + 15) k++; return k; };
const vehEl = (it) => { const e = document.createElement('div'); e.className = 'mveh-ic'; e.innerHTML = vehHtml(it); return e; };
let vehHtml = () => '';

export default function Map3D({center, zoom, data, showVeh, lines, onVeh, onStop, onError, onMove, vehRender, onReady, light, me, onMapClick, onTick, trimKey}) {
 const el = useRef(null), map = useRef(null), mb = useRef(null), mk = useRef(new Map()), pins = useRef([]), show = useRef(showVeh), fitKey = useRef(''), lns = useRef(lines), cb = useRef({});
 vehHtml = vehRender; show.current = showVeh; lns.current = lines; cb.current = {onVeh, onStop, onMapClick, onTick, trimKey, data};
 /* trasa, zastávky a body A/B – při změně se jen přepíšou zdroje, mapa zůstává */
 const apply = () => {
  const m = map.current, M = mb.current; if (!m || !M || !m.getSource('rt')) return;
  const g = overlayGeo(data); m.getSource('rt').setData(g.lines); m.getSource('rtc').setData(g.casing); m.getSource('rs').setData(g.stops); m._trimReset && m._trimReset();
  pins.current.forEach(p => p.remove()); pins.current = [];
  for (const p of (data && data.pins) || []) { const e = document.createElement('div'); e.innerHTML = '<span class="mpin' + (p.t === 'B' ? ' b' : '') + '">' + p.t + '</span>'; pins.current.push(new M.Marker({element: e}).setLngLat([p.lon, p.lat]).addTo(m)); }
  const fk = data && data.fit && data.fit.length > 1 ? JSON.stringify([data.fit[0], data.fit[data.fit.length - 1], data.fit.length]) : '';
  if (fk && fk !== fitKey.current) { fitKey.current = fk; const b = new M.LngLatBounds(); data.fit.forEach(p => b.extend([p[1], p[0]])); m.fitBounds(b, {padding: {top: 90, bottom: 260, left: 40, right: 40}, pitch: 58, maxZoom: 16.5, duration: 1200}); }
 };
 useEffect(() => {
  let alive = true, timer = 0, flow = 0, moving = false, anim = 0, lastF = 0, cur = []; const models = new Set(), MO = Motion(), MV = MO.MV;
  loadMapbox().then(M => {
   if (!alive || !el.current) return;
   mb.current = M; M.accessToken = mbToken();
   const m = map.current = new M.Map({container: el.current, style: 'mapbox://styles/mapbox/standard', config: {basemap: {show3dObjects: true, lightPreset: light || lightPreset()}},
    center: [center[1], center[0]], zoom: Math.max(zoom || 15, 14.6), pitch: 62, bearing: -18, antialias: true, maxPitch: 85, projection: 'mercator', attributionControl: true, customAttribution: 'Modely vozidel jsou ilustrační'});
   onReady && onReady(m);
   m.on('error', e => { const msg = String(e && e.error && (e.error.message || e.error.status) || ''); if (/401|403|token|unauthori|forbidden/i.test(msg)) onError && onError('Mapbox token neplatí pro tuto adresu.'); });
   m.on('style.load', () => {
    const empty = fc([]);
    /* trasy leží na zemi pod 3D budovami a modely vozidel (vrstva „middle“): budovy i vozidla je zakryjí;
       lineMetrics kvůli plynulému zkracování trasy za jedoucím vozidlem (line-trim-offset) */
    m.addSource('rt', {type: 'geojson', data: empty, lineMetrics: true}); m.addSource('rtc', {type: 'geojson', data: empty, lineMetrics: true}); m.addSource('rs', {type: 'geojson', data: empty});
    m.addLayer({id: 'rtc', type: 'line', source: 'rtc', slot: 'middle', layout: {'line-cap': 'round', 'line-join': 'round'}, paint: {'line-color': '#ffffff', 'line-width': ['+', ['get', 'w'], 4], 'line-offset': ['get', 'o'], 'line-emissive-strength': 1}});
    m.addLayer({id: 'rt', type: 'line', source: 'rt', slot: 'middle', filter: ['==', ['get', 'walk'], 0], layout: {'line-cap': 'round', 'line-join': 'round'}, paint: {'line-color': ['get', 'c'], 'line-width': ['get', 'w'], 'line-offset': ['get', 'o'], 'line-emissive-strength': 1}});
    /* pěší úseky tečkovaně jako ve 2D */
    m.addLayer({id: 'rtw', type: 'line', source: 'rt', slot: 'middle', filter: ['==', ['get', 'walk'], 1], layout: {'line-cap': 'round', 'line-join': 'round'}, paint: {'line-color': ['get', 'c'], 'line-width': ['get', 'w'], 'line-dasharray': [0, 2], 'line-emissive-strength': 1}});
    m.addLayer({id: 'rtf', type: 'line', source: 'rt', slot: 'middle', filter: ['==', ['get', 'walk'], 0], layout: {'line-cap': 'butt', 'line-join': 'round'}, paint: {'line-color': '#ffffff', 'line-width': 3, 'line-opacity': .95, 'line-offset': ['get', 'o'], 'line-dasharray': DASH_SEQ[0], 'line-emissive-strength': 1}});
    if (!RM) { let k = 0; flow = setInterval(() => { if (document.hidden || !map.current || moving || m._riding) return; k = (k + 1) % DASH_SEQ.length; try { m.setPaintProperty('rtf', 'line-dasharray', DASH_SEQ[k]); } catch (_) {} }, 70); }
    m.addLayer({id: 'rs', type: 'circle', source: 'rs', slot: 'middle', paint: {'circle-radius': ['case', ['==', ['get', 'big'], 1], 7, 4.5], 'circle-color': ['case', ['==', ['get', 'big'], 1], ['get', 'c'], '#ffffff'], 'circle-stroke-color': ['get', 'c'], 'circle-stroke-width': 3, 'circle-emissive-strength': 1, 'circle-pitch-alignment': 'map'}});
    m.on('click', 'rs', e => { const f = e.features && e.features[0]; if (!f) return; e.originalEvent && (e.originalEvent._mg = 1); if (f.properties.st >= 0 && cb.current.onStop) cb.current.onStop(f.properties.st); });
    /* zastávky v okolí (od přiblížení 15): klepnutí → název a tlačítko Odjezdy */
    m.addSource('st', {type: 'geojson', data: empty});
    m.addLayer({id: 'st', type: 'circle', source: 'st', slot: 'middle', minzoom: 14.5, paint: {'circle-radius': 5.5, 'circle-color': '#ffffff', 'circle-stroke-color': document.documentElement.dataset.theme === 'dark' ? '#f2a15c' : '#c86a24', 'circle-stroke-width': 2.5, 'circle-emissive-strength': 1, 'circle-pitch-alignment': 'map'}});
    m.on('click', 'st', e => { const f = e.features && e.features[0]; e.originalEvent && (e.originalEvent._mg = 1); if (f && cb.current.onStop) cb.current.onStop(f.properties.g); });
    /* klepnutí jinam do mapy zavře okénko vozidla / zastávky */
    m.on('click', e => { if (e.originalEvent && e.originalEvent._mg) return; cb.current.onMapClick && cb.current.onMapClick(); });
    m.on('movestart', () => { moving = true; }); m.on('moveend', () => { moving = false; });
    /* trolejové vedení se ve 3D mapě nekreslí (sběrače a pantografy se dál zvedají / stahují podle něj) */
    /* 3D modely vozidel */
    m.addSource('vm', {type: 'geojson', data: empty});
    try {
     const vmPaint = {'model-rotation': ['get', 'rot'], 'model-scale': ['interpolate', ['linear'], ['zoom'], MZ, ['literal', [2.4, 2.4, 2.4]], 16, ['literal', [1.5, 1.5, 1.5]], 17, ['literal', [1, 1, 1]]], 'model-cast-shadows': true, 'model-emissive-strength': ['interpolate', ['linear'], ['measure-light', 'brightness'], .1, .5, .3, 0]};
     m.addLayer({id: 'vm', type: 'model', source: 'vm', slot: 'middle', minzoom: MZ, filter: ['!=', ['get', 'u'], 1], layout: {'model-id': ['get', 'm']}, paint: vmPaint});
     /* metro jede pod zemí: soupravy jen poloprůhledně, bez stínu */
     m.addLayer({id: 'vmu', type: 'model', source: 'vm', slot: 'middle', minzoom: MZ, filter: ['==', ['get', 'u'], 1], layout: {'model-id': ['get', 'm']}, paint: {...vmPaint, 'model-opacity': .5, 'model-cast-shadows': false}});
     for (const ly of ['vm', 'vmu']) m.on('click', ly, e => { const f = e.features && e.features[0]; if (!f) return; e.originalEvent && (e.originalEvent._mg = 1); const it = m._its && m._its.get(f.properties.k); if (it && cb.current.onVeh) cb.current.onVeh(it); });
     /* jízda vozidlem: vlastní zdroj, který se posouvá každý snímek */
     m.addSource('vr', {type: 'geojson', data: empty});
     m.addLayer({id: 'vr', type: 'model', source: 'vr', slot: 'middle', layout: {'model-id': ['get', 'm']},
      paint: {'model-rotation': ['get', 'rot'], 'model-scale': ['interpolate', ['linear'], ['zoom'], MZ, ['literal', [2.4, 2.4, 2.4]], 16, ['literal', [1.5, 1.5, 1.5]], 17, ['literal', [1, 1, 1]]], 'model-cast-shadows': true, 'model-emissive-strength': ['interpolate', ['linear'], ['measure-light', 'brightness'], .1, .5, .3, 0]}});
    } catch (e) { console.warn('3D modely nejdou', e); }
    m.on('mouseenter', 'st', () => { m.getCanvas().style.cursor = 'pointer'; }); m.on('mouseleave', 'st', () => { m.getCanvas().style.cursor = ''; });
    apply();
   });
   /* vozidla (HTML značky jako ve 2D) */
   const clear = () => { for (const x of mk.current.values()) x.remove(); mk.current.clear(); };
   const ensure = (k) => { if (!k || models.has(k) || typeof m.addModel !== 'function') return; models.add(k); try { m.addModel(k, genModelUrl(k)); } catch (e) { console.warn('model', k, e); } };
   m._ensureModel = ensure;
   let rideLast = '', rideBusy = 0, ridePend = null, rideInfl = null;
   /* jízda vozidlem: vlastní zdroj s vozy. Nová data se pošlou, až jsou předchozí zpracovaná a vykreslená
      (událost sourcedata); kamera pak sleduje právě vykreslenou polohu (m._rideCam) – vozidlo se vůči ní necuká,
      i když zpracování dat chvíli trvá */
   const rideSend = () => {
    const s = m.getSource('vr'); if (!s || !ridePend) return; const f = ridePend; ridePend = null;
    const feats = f.feats || [], sig = feats.map(x => x.properties.m + x.geometry.coordinates[0].toFixed(7) + x.geometry.coordinates[1].toFixed(7) + x.properties.rot[2].toFixed(1)).join('|');
    if (sig === rideLast) { m._rideCam = f.cam || null; return; }
    rideLast = sig; feats.forEach(x => ensure(x.properties.m)); rideBusy = performance.now(); rideInfl = f.cam || null; s.setData(fc(feats));
   };
   m.on('sourcedata', e => { if (e.sourceId === 'vr' && e.isSourceLoaded && rideBusy) { rideBusy = 0; m._rideCam = rideInfl; rideSend(); } });
   /* jízda vozidlem: každý vůz / článek je samostatný model zdroje typu „model“; jeho poloha a natočení se mění
      přímo každý snímek – bez přepočtu dat ve workeru, takže vozidlo i kamera jedou plynule a spolu.
      cars[i] = možné modely vozu i (např. sběrače nahoře / dole); nepoužitý model se odloží mimo záběr */
   let rideM = null, rideN = 0;
   const rideScale = ['interpolate', ['linear'], ['zoom'], MZ, ['literal', [2.4, 2.4, 2.4]], 16, ['literal', [1.5, 1.5, 1.5]], 17, ['literal', [1, 1, 1]]];
   const rideDrop = () => {
    if (!rideM) return; const sid = rideM.sid, src = m.getSource(sid); rideM = null;
    try { if (m.getLayer(sid)) m.removeLayer(sid); if (m.getSource(sid)) m.removeSource(sid); } catch (_) {}
    try { if (src && src.models) for (const x of src.models) x.destroy && x.destroy(); } catch (_) {}
   };
   m._rideModels = (cars) => {
    const sig = JSON.stringify(cars); if (rideM && rideM.sig === sig) return true;
    rideDrop(); if (m._noModelSrc) return false;
    const sid = 'vrm' + (++rideN), models = {}, ent = new Map();
    cars.forEach((ks, i) => ks.forEach(k => { const id = 'c' + i + '_' + ent.size; ent.set(id, {i, k}); models[id] = {uri: genModelUrl(k), position: [0, -85], orientation: [0, 0, 0]}; }));
    try {
     m.addSource(sid, {type: 'model', models});
     m.addLayer({id: sid, type: 'model', source: sid, slot: 'middle', paint: {'model-scale': rideScale, 'model-cast-shadows': true, 'model-emissive-strength': ['interpolate', ['linear'], ['measure-light', 'brightness'], .1, .5, .3, 0]}});
    } catch (e) { console.warn('model source', e); m._noModelSrc = true; try { m.getSource(sid) && m.removeSource(sid); } catch (_) {} return false; }
    rideM = {sig, sid, ent}; return true;
   };
   /* poses[i] = [lat, lon, natočení, model] */
   m._ridePose = (poses) => {
    const src = rideM && m.getSource(rideM.sid); if (!src || !src.models) return;
    for (const md of src.models) {
     const e = rideM.ent.get(md.id), q = e && poses[e.i];
     if (q && q[3] === e.k) { md.position.lng = q[1]; md.position.lat = q[0]; md.orientation = [0, 0, q[2]]; }
     else { md.position.lng = 0; md.position.lat = -85; }
    }
    m.triggerRepaint();
   };
   m._rideSet = (f) => {
    if (!f) rideDrop();
    if (!m.getSource('vr')) return false;
    if (!f) { ridePend = null; m._rideCam = null; rideLast = ''; rideBusy = performance.now(); rideInfl = null; m.getSource('vr').setData(fc([])); return true; }
    ridePend = f; if (!rideBusy || performance.now() - rideBusy > 300) rideSend(); return true; };
   /* trasa za vozidlem plynule mizí: každý snímek se čára zkrátí až k čelu vozidla (line-trim-offset podle
      vzdálenosti na čáře), bez přepisování dat; průmět jen kolem předchozího místa – trasa může jet ulicí dvakrát */
   let tg = null, trimV = -1;
   const trimSet = (f) => { if (Math.abs(f - trimV) < 1e-6) return; trimV = f; for (const id of ['rt', 'rtc', 'rtf']) try { m.getLayer(id) && m.setPaintProperty(id, 'line-trim-offset', [0, f]); } catch (_) {} };
   m._trimReset = () => { tg = null; trimV = -1; trimSet(0); };
   m._trimTo = (lat, lon) => {
    const d = cb.current.data, ln = d && d.lines && d.lines.length === 1 && !d.lines[0].walk ? d.lines[0] : null;
    if (!ln || ln.pts.length < 2 || !isFinite(lat)) { if (trimV > 0) trimSet(0); return; }
    if (!tg || tg.src !== ln.pts) {
     const la = [], lo = [], cd = [0]; ln.pts.forEach((q, i) => { la.push(q[0]); lo.push(q[1]); if (i) cd.push(cd[i - 1] + MG.dist(la[i - 1], lo[i - 1], q[0], q[1])); });
     tg = {src: ln.pts, lat: la, lon: lo, cd, s: null};
    }
    const total = tg.cd[tg.cd.length - 1]; if (total < 1) return;
    const pr = project(tg, lat, lon, tg.s); if (!pr || pr.dist > 60) return;
    /* necouvat: drobné zpětné posuny průmětu (zatáčky, zaokrouhlení) se ignorují */
    tg.s = tg.s == null || pr.s > tg.s || pr.s < tg.s - 25 ? pr.s : tg.s;
    trimSet(clamp(tg.s / total, 0, 1));
   };
   /* plynulý pohyb (motion.js); 3D navíc: model vozidla a u trolejbusu sběrače – zvednou / stáhnou se jen
      v zastávce podle úseku, který následuje */
   const poles = (o, now) => {
    const it = o.it, g = o.g; o.spec = specOf(it, o.lat != null ? [o.lat, o.lon] : null);
    if (!o.spec || !o.spec.poles) return;
    if (!o.raw && g && o.s != null) {
     const k = stopIdx(g, o.s), atStop = (it.pos && it.pos.at) || (Math.abs(o.s - stopD(g, k)) < 30 && (o.vd || 0) < 1);
     if (o.up == null || (atStop && o.upK !== k)) { const u = k < g.x.length - 1 ? segUnderWire(x => D.pointAt(g, x), stopD(g, k), stopD(g, k + 1)) : null; if (u != null) { o.up = u; o.upK = k; } else if (o.up == null) o.up = true; }
    } else o.up = polesUp(it.key, o.lat, o.lon);
   };
   const feats = () => {
    const out = [];
    for (const o of cur) {
     if (!o.spec) continue;
     const at = !o.raw && o.s != null ? (c => routeAt(o.g, c)) : (c => { const q = backOff(o.lat, o.lon, o.hd || 0, -c); return [q[0], q[1], o.hd || 0]; });
     const fs = carFeats(o.spec, at, !o.raw && o.s != null ? o.s : 0, {key: o.it.key, up: o.up});
     /* jedno těleso: směr vyhlazený (bez cukání) */
     if (o.spec.secs.length === 1 && fs[0]) fs[0].properties.rot = [0, 0, ((o.hd || 0) + ROT0) % 360];
     for (const f of fs) { ensure(f.properties.m); out.push(f); }
    }
    return out;
   };
   const frame = (t) => {
    anim = requestAnimationFrame(frame);
    if (!map.current || document.hidden || !cur.length) { lastF = t; return; }
    if (t - lastF < (m._riding ? 450 : 38)) return;
    const dt = Math.min(.25, (t - lastF) / 1000); lastF = t;
    for (const o of cur) { MO.step(o, t, dt); const x = mk.current.get(o.it.key); if (x && isFinite(o.lat)) x.setLngLat([o.lon, o.lat]); }
    /* vybrané vozidlo: jeho trasa mizí plynule za ním (čelo vozidla = o.lat/o.lon) */
    const tk = !m._riding && cb.current.trimKey ? cb.current.trimKey() : null;
    if (tk && tk !== '__ride') { const o = MV.get(tk); if (o && o.seen && isFinite(o.lat)) m._trimTo(o.lat, o.lon); }
    const vs = m.getSource('vm'); if (vs && el.current && el.current.classList.contains('mdl') && !m._vmTest) vs.setData(fc(feats()));
   };
   anim = requestAnimationFrame(frame);
   const stopsGeo = () => {
    const src = m.getSource && m.getSource('st'); if (!src) return;
    if (m.getZoom() < 14.5) { src.setData(fc([])); return; }
    const b = m.getBounds(), out = [];
    for (const s of D.st.values()) if (s.lines.size && s.lat >= b.getSouth() && s.lat <= b.getNorth() && s.lon >= b.getWest() && s.lon <= b.getEast()) out.push({type: 'Feature', properties: {g: s.g}, geometry: {type: 'Point', coordinates: [s.lon, s.lat]}});
    src.setData(fc(out.slice(0, 600)));
   };
   const tick = () => {
    if (!map.current || document.hidden) return;
    const b = m.getBounds(), bb = [b.getSouth(), b.getWest(), b.getNorth(), b.getEast()], z = m.getZoom();
    if (!show.current || z < 10) { cur = []; const s0 = m.getSource('vm'); if (s0 && !m._vmTest) s0.setData(fc([])); el.current && el.current.classList.remove('mdl'); return clear(); }
    const c = m.getCenter(), its = vehiclesIn(bb, [c.lat, c.lng], 160, {trainsOnly: z < 11 && !lns.current, lines: lns.current}), keep = new Set();
    if (z >= 13) for (const it of its) if (it.p && it.p.s && !it.p.g) D.wantShape(it.p);
    const hide = m._hide, now = performance.now();
    cur = MO.sync(its.filter(it => it.key !== hide), now, bb).filter(o => o.it.key !== hide);
    for (const o of cur) poles(o, now);
    for (const o of cur) {
     const it = o.it;
     keep.add(it.key); let x = mk.current.get(it.key);
     if (!x) { const e = vehEl(it); x = new M.Marker({element: e}).setLngLat([o.lon, o.lat]).addTo(m); x._it = it; e.addEventListener('click', ev => { ev.stopPropagation(); cb.current.onVeh && cb.current.onVeh(x._it); }); mk.current.set(it.key, x); }
     else { x._it = it; const h = vehHtml(it); if (x._h !== h) { x._h = h; x.getElement().innerHTML = h; } }
    }
    for (const [k, x] of mk.current) if (!keep.has(k)) { x.remove(); mk.current.delete(k); }
    const M2 = new Map(); for (const o of cur) M2.set(o.it.key, o.it); m._its = M2; m._mv = MV; cb.current.onTick && cb.current.onTick(M2);
    /* 3D modely: jen při přiblížení, kde jsou vidět; štítek s linkou se posune nad model */
    const vs = m.getSource('vm'), on3 = z >= MZ && vs && m.getLayer('vm') && typeof m.addModel === 'function';
    el.current && el.current.classList.toggle('mdl', !!on3);
    if (on3 && !wiresReady() && (z >= 15.5 || its.some(it => it.L && it.L.k === 'trol'))) loadWires().then(() => map.current && map.current._tick && map.current._tick()).catch(() => {});
    /* elektrizace tratí (motorové / elektrické vlaky) a dráty trolejového vedení */
    if (on3 && !trakceReady() && (z >= 15.5 || its.some(it => it.L && it.L.k === 'vlak'))) loadTrakce().then(() => map.current && map.current._tick && map.current._tick()).catch(() => {});
    if (on3 && !m._vmTest) vs.setData(fc(feats()));
   };
   map.current._tick = tick;
   /* obnova poloh hned, ne až po úplném načtení 3D podkladu (událost load může přijít i po desítkách sekund –
      do té doby by vozidla stála a pak skočila) */
   timer = setInterval(tick, 2500);
   m.on('style.load', () => { tick(); stopsGeo(); });
   m.on('load', () => { tick(); stopsGeo(); });
   /* při jízdě vozidlem se kamera hýbe každý snímek – vozidla a zastávky stačí obnovit jednou za chvíli */
   let lastMe = 0;
   m.on('moveend', () => { const now = performance.now(); if (m._riding && now - lastMe < 1500) return; lastMe = now; tick(); stopsGeo(); const b = m.getBounds(); onMove && onMove([b.getSouth(), b.getWest(), b.getNorth(), b.getEast()], [m.getCenter().lat, m.getCenter().lng], m.getZoom()); });
  }).catch(e => onError && onError(e.message || String(e)));
  return () => { alive = false; clearInterval(timer); clearInterval(flow); cancelAnimationFrame(anim); for (const x of mk.current.values()) x.remove(); mk.current.clear(); pins.current.forEach(p => p.remove()); pins.current = []; if (map.current) map.current.remove(); map.current = null; };
 }, []);
 useEffect(() => { apply(); }, [data && data.v, data && data.lines.length, data && data.stops.length]);
 useEffect(() => { if (map.current && map.current._tick) map.current._tick(); }, [showVeh]);
 /* světlo zvolené v nabídce podkladu (ráno, den, večer, noc), jinak podle slunce */
 useEffect(() => { const m = map.current; if (!m) return; try { m.setConfigProperty('basemap', 'lightPreset', light || lightPreset()); } catch (_) {} }, [light]);
 /* moje poloha i ve 3D */
 const meMk = useRef(null);
 useEffect(() => {
  const m = map.current, M = mb.current; if (!m || !M) return;
  if (!me) { if (meMk.current) { meMk.current.remove(); meMk.current = null; } return; }
  if (!meMk.current) { const e = document.createElement('div'); e.innerHTML = '<div class="me-dot"></div>'; meMk.current = new M.Marker({element: e}).setLngLat([me.lon, me.lat]).addTo(m); }
  else meMk.current.setLngLat([me.lon, me.lat]);
 });
 return <div className="map3d" ref={el} data-lenis-prevent />;
}
