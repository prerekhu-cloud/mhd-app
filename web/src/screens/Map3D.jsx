/* 3D mapa přes Mapbox GL (jako v OpavaGO): styl Mapbox Standard s 3D budovami a světlem podle denní doby.
   Kreslí stejnou trasu, zastávky a vozidla jako 2D mapa; ovládání joystickem a +/− (v MapScreen). */
import React, {useEffect, useRef} from 'react';
import {MG, D, mbToken} from '../core.js';
import {vehiclesIn} from '../vehicles.js';
import {Ic} from '../ui.jsx';
import {polesUp, loadWires, wiresReady, segUnderWire} from '../trolej.js';
import {vehicleSpec, modelId, modelUrl as genModelUrl} from '../models3d.js';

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
export const specOf = (it) => it && it.L ? vehicleSpec(it.L, it.p, it.j, it.live) : null;
const R2D = 180 / Math.PI, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const backOff = (lat, lon, hd, m) => { const a = hd / R2D; return [lat - Math.cos(a) * m / 110540, lon - Math.sin(a) * m / (111320 * Math.cos(lat / R2D))]; };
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
  const flip = i === secs.length - 1 && i > 0 && c.v === 'head';
  const id = modelId(spec, c, spec.poles && opt.up && (c.v === 'solo' || c.v === 'a1'));
  out.push({type: 'Feature', properties: {m: id, k: opt.key || '', u: spec.kind === 'metro' && !opt.ride ? 1 : 0, rot: [0, 0, ((flip ? q[2] + 180 : q[2]) + ROT0) % 360]}, geometry: {type: 'Point', coordinates: [q[1], q[0]]}});
 });
 return out;
}
/* průmět polohy na trasu (vzdálenost od začátku a odchylka v metrech), hledá se kolem předchozí polohy */
function project(g, lat, lon, near) {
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
const stopD = (g, k) => g.cd[g.x[clamp(k, 0, g.x.length - 1)]];
const stopIdx = (g, s) => { let k = 0; while (k < g.x.length - 1 && stopD(g, k + 1) <= s + 15) k++; return k; };
const turn = (a, b, dt) => { const d = ((b - a + 540) % 360) - 180; return (a + d * Math.min(1, dt * 4) + 360) % 360; };
const vehEl = (it) => { const e = document.createElement('div'); e.className = 'mveh-ic'; e.innerHTML = vehHtml(it); return e; };
let vehHtml = () => '';

export default function Map3D({center, zoom, data, showVeh, lines, onVeh, onStop, onError, onMove, vehRender, onReady, light, me, onMapClick, onTick}) {
 const el = useRef(null), map = useRef(null), mb = useRef(null), mk = useRef(new Map()), pins = useRef([]), show = useRef(showVeh), fitKey = useRef(''), lns = useRef(lines), cb = useRef({});
 vehHtml = vehRender; show.current = showVeh; lns.current = lines; cb.current = {onVeh, onStop, onMapClick, onTick};
 /* trasa, zastávky a body A/B – při změně se jen přepíšou zdroje, mapa zůstává */
 const apply = () => {
  const m = map.current, M = mb.current; if (!m || !M || !m.getSource('rt')) return;
  const g = overlayGeo(data); m.getSource('rt').setData(g.lines); m.getSource('rtc').setData(g.casing); m.getSource('rs').setData(g.stops);
  pins.current.forEach(p => p.remove()); pins.current = [];
  for (const p of (data && data.pins) || []) { const e = document.createElement('div'); e.innerHTML = '<span class="mpin' + (p.t === 'B' ? ' b' : '') + '">' + p.t + '</span>'; pins.current.push(new M.Marker({element: e}).setLngLat([p.lon, p.lat]).addTo(m)); }
  const fk = data && data.fit && data.fit.length > 1 ? JSON.stringify([data.fit[0], data.fit[data.fit.length - 1], data.fit.length]) : '';
  if (fk && fk !== fitKey.current) { fitKey.current = fk; const b = new M.LngLatBounds(); data.fit.forEach(p => b.extend([p[1], p[0]])); m.fitBounds(b, {padding: {top: 90, bottom: 260, left: 40, right: 40}, pitch: 58, maxZoom: 16.5, duration: 1200}); }
 };
 useEffect(() => {
  let alive = true, timer = 0, flow = 0, moving = false, anim = 0, lastF = 0, cur = []; const models = new Set(), MV = new Map();
  loadMapbox().then(M => {
   if (!alive || !el.current) return;
   mb.current = M; M.accessToken = mbToken();
   const m = map.current = new M.Map({container: el.current, style: 'mapbox://styles/mapbox/standard', config: {basemap: {show3dObjects: true, lightPreset: light || lightPreset()}},
    center: [center[1], center[0]], zoom: Math.max(zoom || 15, 14.6), pitch: 62, bearing: -18, antialias: true, maxPitch: 85, projection: 'mercator', attributionControl: true, customAttribution: 'Modely vozidel jsou ilustrační'});
   onReady && onReady(m);
   m.on('error', e => { const msg = String(e && e.error && (e.error.message || e.error.status) || ''); if (/401|403|token|unauthori|forbidden/i.test(msg)) onError && onError('Mapbox token neplatí pro tuto adresu.'); });
   m.on('style.load', () => {
    const empty = fc([]);
    m.addSource('rt', {type: 'geojson', data: empty}); m.addSource('rtc', {type: 'geojson', data: empty}); m.addSource('rs', {type: 'geojson', data: empty});
    m.addLayer({id: 'rtc', type: 'line', source: 'rtc', slot: 'top', layout: {'line-cap': 'round', 'line-join': 'round'}, paint: {'line-color': '#ffffff', 'line-width': ['+', ['get', 'w'], 4], 'line-offset': ['get', 'o'], 'line-emissive-strength': 1}});
    m.addLayer({id: 'rt', type: 'line', source: 'rt', slot: 'top', filter: ['==', ['get', 'walk'], 0], layout: {'line-cap': 'round', 'line-join': 'round'}, paint: {'line-color': ['get', 'c'], 'line-width': ['get', 'w'], 'line-offset': ['get', 'o'], 'line-emissive-strength': 1}});
    /* pěší úseky tečkovaně jako ve 2D */
    m.addLayer({id: 'rtw', type: 'line', source: 'rt', slot: 'top', filter: ['==', ['get', 'walk'], 1], layout: {'line-cap': 'round', 'line-join': 'round'}, paint: {'line-color': ['get', 'c'], 'line-width': ['get', 'w'], 'line-dasharray': [0, 2], 'line-emissive-strength': 1}});
    m.addLayer({id: 'rtf', type: 'line', source: 'rt', slot: 'top', filter: ['==', ['get', 'walk'], 0], layout: {'line-cap': 'butt', 'line-join': 'round'}, paint: {'line-color': '#ffffff', 'line-width': 3, 'line-opacity': .95, 'line-offset': ['get', 'o'], 'line-dasharray': DASH_SEQ[0], 'line-emissive-strength': 1}});
    if (!RM) { let k = 0; flow = setInterval(() => { if (document.hidden || !map.current || moving) return; k = (k + 1) % DASH_SEQ.length; try { m.setPaintProperty('rtf', 'line-dasharray', DASH_SEQ[k]); } catch (_) {} }, 70); }
    m.addLayer({id: 'rs', type: 'circle', source: 'rs', slot: 'top', paint: {'circle-radius': ['case', ['==', ['get', 'big'], 1], 7, 4.5], 'circle-color': ['case', ['==', ['get', 'big'], 1], ['get', 'c'], '#ffffff'], 'circle-stroke-color': ['get', 'c'], 'circle-stroke-width': 3, 'circle-emissive-strength': 1, 'circle-pitch-alignment': 'map'}});
    m.on('click', 'rs', e => { const f = e.features && e.features[0]; if (!f) return; e.originalEvent && (e.originalEvent._mg = 1); if (f.properties.st >= 0 && cb.current.onStop) cb.current.onStop(f.properties.st); });
    /* zastávky v okolí (od přiblížení 15): klepnutí → název a tlačítko Odjezdy */
    m.addSource('st', {type: 'geojson', data: empty});
    m.addLayer({id: 'st', type: 'circle', source: 'st', slot: 'top', minzoom: 14.5, paint: {'circle-radius': 5.5, 'circle-color': '#ffffff', 'circle-stroke-color': document.documentElement.dataset.theme === 'dark' ? '#f2a15c' : '#c86a24', 'circle-stroke-width': 2.5, 'circle-emissive-strength': 1, 'circle-pitch-alignment': 'map'}});
    m.on('click', 'st', e => { const f = e.features && e.features[0]; e.originalEvent && (e.originalEvent._mg = 1); if (f && cb.current.onStop) cb.current.onStop(f.properties.g); });
    /* klepnutí jinam do mapy zavře okénko vozidla / zastávky */
    m.on('click', e => { if (e.originalEvent && e.originalEvent._mg) return; cb.current.onMapClick && cb.current.onMapClick(); });
    m.on('movestart', () => { moving = true; }); m.on('moveend', () => { moving = false; });
    /* 3D modely vozidel */
    m.addSource('vm', {type: 'geojson', data: empty});
    try {
     const vmPaint = {'model-rotation': ['get', 'rot'], 'model-scale': ['interpolate', ['linear'], ['zoom'], MZ, ['literal', [2.4, 2.4, 2.4]], 16, ['literal', [1.5, 1.5, 1.5]], 17.5, ['literal', [1, 1, 1]]], 'model-cast-shadows': true, 'model-emissive-strength': ['interpolate', ['linear'], ['measure-light', 'brightness'], .1, .5, .3, 0]};
     m.addLayer({id: 'vm', type: 'model', source: 'vm', slot: 'middle', minzoom: MZ, filter: ['!=', ['get', 'u'], 1], layout: {'model-id': ['get', 'm']}, paint: vmPaint});
     /* metro jede pod zemí: soupravy jen poloprůhledně, bez stínu */
     m.addLayer({id: 'vmu', type: 'model', source: 'vm', slot: 'middle', minzoom: MZ, filter: ['==', ['get', 'u'], 1], layout: {'model-id': ['get', 'm']}, paint: {...vmPaint, 'model-opacity': .5, 'model-cast-shadows': false}});
     for (const ly of ['vm', 'vmu']) m.on('click', ly, e => { const f = e.features && e.features[0]; if (!f) return; e.originalEvent && (e.originalEvent._mg = 1); const it = m._its && m._its.get(f.properties.k); if (it && cb.current.onVeh) cb.current.onVeh(it); });
     /* jízda vozidlem: vlastní zdroj, který se posouvá každý snímek */
     m.addSource('vr', {type: 'geojson', data: empty});
     m.addLayer({id: 'vr', type: 'model', source: 'vr', slot: 'middle', layout: {'model-id': ['get', 'm']},
      paint: {'model-rotation': ['get', 'rot'], 'model-scale': ['interpolate', ['linear'], ['zoom'], MZ, ['literal', [2.4, 2.4, 2.4]], 16, ['literal', [1.5, 1.5, 1.5]], 17.5, ['literal', [1, 1, 1]]], 'model-cast-shadows': true, 'model-emissive-strength': ['interpolate', ['linear'], ['measure-light', 'brightness'], .1, .5, .3, 0]}});
    } catch (e) { console.warn('3D modely nejdou', e); }
    m.on('mouseenter', 'st', () => { m.getCanvas().style.cursor = 'pointer'; }); m.on('mouseleave', 'st', () => { m.getCanvas().style.cursor = ''; });
    apply();
   });
   /* vozidla (HTML značky jako ve 2D) */
   const clear = () => { for (const x of mk.current.values()) x.remove(); mk.current.clear(); };
   const ensure = (k) => { if (!k || models.has(k) || typeof m.addModel !== 'function') return; models.add(k); try { m.addModel(k, genModelUrl(k)); } catch (e) { console.warn('model', k, e); } };
   m._ensureModel = ensure;
   let rideLast = '';
   /* jízda vozidlem: vlastní zdroj s vozy, posouvá se každý snímek */
   m._rideSet = (f) => { const s = m.getSource('vr'); if (!s) return false; const feats = (f && f.feats) || [];
    const sig = feats.map(x => x.properties.m + x.geometry.coordinates[0].toFixed(7) + x.geometry.coordinates[1].toFixed(7) + x.properties.rot[2].toFixed(1)).join('|'); if (sig === rideLast) return true; rideLast = sig;
    feats.forEach(x => ensure(x.properties.m)); s.setData(fc(feats)); return true; };
   /* plynulý pohyb: vozidlo se drží trasy spoje (je na silnici / kolejích), mezi polohami jede plynule
      (odhad podle jízdního řádu od poslední živé polohy), směr je směr trasy – i když stojí */
   const track = (it, now) => {
    const g = it.p && it.p.s && it.p.s.length > 1 ? D.geo3(it.p) : null; let o = MV.get(it.key);
    if (!o || o.g !== g) {
     const prev = o; o = {g, s: null, sT: null, v: 0, tT: now, lat: it.lat, lon: it.lon, hd: null, fix: '', fixS: null, fixD: 0, up: null, dLast: null};
     /* dorazila přesná trasa (místo přímek): vozidlo zůstane, kde je, jen se přichytí na novou trasu – bez skoku */
     if (prev && g && isFinite(prev.lat)) { const pr = project(g, prev.lat, prev.lon, null); if (pr && pr.dist < 80) { o.s = pr.s; o.cont = true; o.lat = prev.lat; o.lon = prev.lon; o.hd = prev.hd; o.up = prev.up; o.upK = prev.upK; } }
     MV.set(it.key, o);
    }
    o.it = it; o.seen = now; o.spec = specOf(it);
    let sT = null; const d = it.pos && isFinite(it.pos.d) ? it.pos.d : null;
    if (g && g.cd.length > 1) {
     if (it.live && isFinite(it.lat)) {
      const fk = it.lat.toFixed(6) + ',' + it.lon.toFixed(6);
      if (fk !== o.fix) { o.fix = fk; const pr = project(g, it.lat, it.lon, o.s); o.fixS = pr && pr.dist < 70 ? pr.s : null; o.fixD = d != null ? d : 0; }
      if (o.fixS != null) sT = o.fixS + (d != null ? clamp(d - o.fixD, 0, 600) : 0);
     } else if (d != null) sT = d;
    }
    if (sT != null) {
     /* rychlost pro plynulý pohyb mezi obnovami: podle jízdního řádu (v zastávce 0), ne podle skoků živé polohy –
        nová živá poloha se jen plynule dožene, vozidlo nepřestřelí a necouvá */
     const dt = (now - o.tT) / 1000;
     if (d != null && o.dLast != null && dt > .5 && dt < 20) o.v = clamp((d - o.dLast) / dt, 0, 30);
     else if (d == null && o.sT != null && dt > .5 && dt < 20) o.v = o.v * .6 + clamp((sT - o.sT) / dt, 0, 25) * .4;
     o.dLast = d; o.sT = sT; o.tT = now; o.raw = false; if (o.s == null || (o.cont && Math.abs(o.s - sT) > 150)) o.s = sT; o.cont = false;
    } else { o.raw = true; o.tlat = it.lat; o.tlon = it.lon; if (o.lat == null || !isFinite(o.lat)) { o.lat = it.lat; o.lon = it.lon; } }
    /* trolejbus: sběrače se zvednou / stáhnou jen v zastávce podle úseku, který následuje */
    if (o.spec && o.spec.poles) {
     if (!o.raw && g) {
      const k = stopIdx(g, o.s), atStop = (it.pos && it.pos.at) || (Math.abs(o.s - stopD(g, k)) < 30 && o.v < 1);
      if (o.up == null || (atStop && o.upK !== k)) { const u = k < g.x.length - 1 ? segUnderWire(x => D.pointAt(g, x), stopD(g, k), stopD(g, k + 1)) : null; if (u != null) { o.up = u; o.upK = k; } else if (o.up == null) o.up = true; }
     } else o.up = polesUp(it.key, it.lat, it.lon);
    }
    return o;
   };
   const step = (o, now, dt) => {
    if (!o.raw && o.s != null) {
     const tgt = o.sT + o.v * Math.min(3.5, (now - o.tT) / 1000), diff = tgt - o.s, cap = Math.max(14, o.v * 1.8);
     if (diff < -150 || diff > 350) o.s = tgt; else if (diff > 0) o.s += Math.min(diff * (1 - Math.exp(-dt / .9)), cap * dt + .05);
     const q = routeAt(o.g, o.s); o.lat = q[0]; o.lon = q[1]; o.hd = o.hd == null ? q[2] : turn(o.hd, q[2], dt);
    } else {
     const f = 1 - Math.exp(-dt / 1.1); if (MG.dist(o.lat, o.lon, o.tlat, o.tlon) > 4) o.rawHd = MG.bearing(o.lat, o.lon, o.tlat, o.tlon);
     o.lat += (o.tlat - o.lat) * f; o.lon += (o.tlon - o.lon) * f;
     const th = o.rawHd != null ? o.rawHd : (o.it.pos && isFinite(o.it.pos.hd) ? o.it.pos.hd : 0); o.hd = o.hd == null ? th : turn(o.hd, th, dt);
    }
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
    if (t - lastF < 38) return;
    const dt = Math.min(.25, (t - lastF) / 1000); lastF = t;
    for (const o of cur) { step(o, t, dt); const x = mk.current.get(o.it.key); if (x && isFinite(o.lat)) x.setLngLat([o.lon, o.lat]); }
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
    cur = its.filter(it => it.key !== hide && isFinite(it.lat)).map(it => track(it, now));
    for (const [k, o] of MV) if (now - o.seen > 60000) MV.delete(k);
    for (const o of cur) {
     const it = o.it;
     keep.add(it.key); let x = mk.current.get(it.key);
     if (!x) { const e = vehEl(it); x = new M.Marker({element: e}).setLngLat([o.lon, o.lat]).addTo(m); x._it = it; e.addEventListener('click', ev => { ev.stopPropagation(); cb.current.onVeh && cb.current.onVeh(x._it); }); mk.current.set(it.key, x); }
     else { x._it = it; const h = vehHtml(it); if (x._h !== h) { x._h = h; x.getElement().innerHTML = h; } }
    }
    for (const [k, x] of mk.current) if (!keep.has(k)) { x.remove(); mk.current.delete(k); }
    const M2 = new Map(); for (const it of its) M2.set(it.key, it); m._its = M2; m._mv = MV; cb.current.onTick && cb.current.onTick(M2);
    /* 3D modely: jen při přiblížení, kde jsou vidět; štítek s linkou se posune nad model */
    const vs = m.getSource('vm'), on3 = z >= MZ && vs && m.getLayer('vm') && typeof m.addModel === 'function';
    el.current && el.current.classList.toggle('mdl', !!on3);
    if (on3 && !wiresReady() && its.some(it => it.L && it.L.k === 'trol')) loadWires().then(() => map.current && map.current._tick && map.current._tick()).catch(() => {});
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
