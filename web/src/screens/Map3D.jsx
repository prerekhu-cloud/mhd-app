/* 3D mapa přes Mapbox GL (jako v OpavaGO): styl Mapbox Standard s 3D budovami a světlem podle denní doby.
   Kreslí stejnou trasu, zastávky a vozidla jako 2D mapa; ovládání joystickem a +/− (v MapScreen). */
import React, {useEffect, useRef} from 'react';
import {MG, D, mbToken} from '../core.js';
import {vehiclesIn} from '../vehicles.js';
import {Ic} from '../ui.jsx';
import {polesUp, loadWires, wiresReady} from '../trolej.js';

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
/* realistické 3D modely vozidel (Sketchfab, CC BY – autoři v Nastavení › O aplikaci › Zdroje); od přiblížení 15,
   při menším přiblížení trochu zvětšené, aby byly vidět; natočené po směru jízdy */
const MODEL_V = 2;
const kindOf = (L) => !L ? null : L.k === 'trol' ? 'trol' : L.k === 'tram' ? 'tram' : L.k === 'vlak' ? 'train' : L.k === 'regio' || L.k === 'mezi' ? 'bus-regio' : L.k === 'mhd' ? 'bus' : null;
/* nátěr podle dopravce, kde ho známe jistě (jinak neutrální bílo-šedý; tramvaj T3 červeno-krémová; vlak ČD modro-bílý) */
const LIV = {bus: {praha: 1, brno: 1, ostrava: 1}, trol: {brno: 1, ostrava: 1}, tram: {ostrava: 1}, train: {rj: 1, arriva: 1}};
const liveryOf = (L, p) => {
 const a = (p && p.a != null && L.a && L.a[p.a] ? [L.a[p.a]] : L.a || []).join(' | ');
 return /RegioJet/i.test(a) ? 'rj' : /arriva vlaky/i.test(a) ? 'arriva' : /hl\.\s?m\.\s?Prahy|^DPP\b/i.test(a) ? 'praha' : /města Brna/i.test(a) ? 'brno' : /Dopravní podnik Ostrava|^DPO$/i.test(a) ? 'ostrava' : '';
};
/* trolejbus pod trolejí má sběrače nahoře (model …-up), na úsecích bez trolejí dole */
export const modelOf = (L, p, at) => { const k = kindOf(L); if (!k) return null; const l = liveryOf(L, p); const id = l && LIV[k] && LIV[k][l] ? k + '-' + l : k;
 return k === 'trol' && at && polesUp(at.id, at.lat, at.lon) ? id + '-up' : id; };
const modelUrl = (k) => new URL('models/' + k + '.glb?v=' + MODEL_V, MG.modelsBase || location.href).href;
export const MZ = 14.5, ROT0 = 180;   /* model má předek na +Z = na jih; natočení roste po směru hodin */
/* směr vozidla: z pohybu (živá poloha), jinak ze směru trasy v místě vozidla */
const lastPos = new Map();
export const hasModel = (L) => !!kindOf(L);
function headingOf(it) {
 const o = lastPos.get(it.key);
 let hd = o ? o.hd : it.pos && isFinite(it.pos.hd) ? it.pos.hd : 0;
 if (o) { const d = MG.dist(o.lat, o.lon, it.lat, it.lon); if (d >= 6) hd = MG.bearing(o.lat, o.lon, it.lat, it.lon); else if (!it.live && it.pos && isFinite(it.pos.hd)) hd = it.pos.hd; }
 if (!o || MG.dist(o.lat, o.lon, it.lat, it.lon) >= 6) lastPos.set(it.key, {lat: it.lat, lon: it.lon, hd}); else o.hd = hd;
 if (lastPos.size > 3000) lastPos.clear();
 return hd;
}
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
  let alive = true, timer = 0, flow = 0, moving = false; const models = new Set();
  loadMapbox().then(M => {
   if (!alive || !el.current) return;
   mb.current = M; M.accessToken = mbToken();
   const m = map.current = new M.Map({container: el.current, style: 'mapbox://styles/mapbox/standard', config: {basemap: {show3dObjects: true, lightPreset: light || lightPreset()}},
    center: [center[1], center[0]], zoom: Math.max(zoom || 15, 14.6), pitch: 62, bearing: -18, antialias: true, maxPitch: 85, projection: 'mercator', attributionControl: true, customAttribution: '3D vozidla: Sketchfab, CC BY 4.0'});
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
     m.addLayer({id: 'vm', type: 'model', source: 'vm', slot: 'middle', minzoom: MZ, layout: {'model-id': ['get', 'm']},
      paint: {'model-rotation': ['get', 'rot'], 'model-scale': ['interpolate', ['linear'], ['zoom'], MZ, ['literal', [2.4, 2.4, 2.4]], 16, ['literal', [1.5, 1.5, 1.5]], 17.5, ['literal', [1, 1, 1]]], 'model-cast-shadows': true, 'model-emissive-strength': ['interpolate', ['linear'], ['measure-light', 'brightness'], .1, .5, .3, 0]}});
     m.on('click', 'vm', e => { const f = e.features && e.features[0]; if (!f) return; e.originalEvent && (e.originalEvent._mg = 1); const it = m._its && m._its.get(f.properties.k); if (it && cb.current.onVeh) cb.current.onVeh(it); });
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
   const ensure = (k) => { if (!k || models.has(k) || typeof m.addModel !== 'function') return; models.add(k); try { m.addModel(k, modelUrl(k)); } catch (_) {} };
   m._ensureModel = ensure;
   let rideLast = '';
   m._rideSet = (f) => { const s = m.getSource('vr'); if (!s) return false; if (f) ensure(f.m);
    const sig = f ? f.m + '|' + f.lat.toFixed(7) + '|' + f.lon.toFixed(7) + '|' + f.hd.toFixed(1) : ''; if (sig === rideLast) return true; rideLast = sig;
    s.setData(fc(f ? [{type: 'Feature', properties: {m: f.m, rot: [0, 0, (f.hd + ROT0) % 360]}, geometry: {type: 'Point', coordinates: [f.lon, f.lat]}}] : [])); return true; };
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
    if (!show.current || z < 10) { const s0 = m.getSource('vm'); if (s0 && !m._vmTest) s0.setData(fc([])); el.current && el.current.classList.remove('mdl'); return clear(); }
    const c = m.getCenter(), its = vehiclesIn(bb, [c.lat, c.lng], 160, {trainsOnly: z < 11 && !lns.current, lines: lns.current}), keep = new Set();
    if (z >= 13) for (const it of its) if (it.p && it.p.s && !it.p.g) D.wantShape(it.p);
    const hide = m._hide;
    for (const it of its) {
     if (it.key === hide) continue;
     keep.add(it.key); let x = mk.current.get(it.key);
     if (!x) { const e = vehEl(it); x = new M.Marker({element: e}).setLngLat([it.lon, it.lat]).addTo(m); x._it = it; e.addEventListener('click', ev => { ev.stopPropagation(); cb.current.onVeh && cb.current.onVeh(x._it); }); mk.current.set(it.key, x); }
     else { x.setLngLat([it.lon, it.lat]); x._it = it; const h = vehHtml(it); if (x._h !== h) { x._h = h; x.getElement().innerHTML = h; } }
    }
    for (const [k, x] of mk.current) if (!keep.has(k)) { x.remove(); mk.current.delete(k); }
    const M2 = new Map(); for (const it of its) M2.set(it.key, it); m._its = M2; cb.current.onTick && cb.current.onTick(M2);
    /* 3D modely: jen při přiblížení, kde jsou vidět; štítek s linkou se posune nad model */
    const vs = m.getSource('vm'), on3 = z >= MZ && vs && m.getLayer('vm') && typeof m.addModel === 'function';
    el.current && el.current.classList.toggle('mdl', !!on3);
    if (on3 && !m._vmTest) {
     const feats = [];
     if (!wiresReady() && its.some(it => it.L && it.L.k === 'trol')) loadWires().then(() => map.current && map.current._tick && map.current._tick()).catch(() => {});
     for (const it of its) {
      if (it.key === hide) continue;
      const k = modelOf(it.L, it.p, {id: it.key, lat: it.lat, lon: it.lon}); if (!k) continue;
      ensure(k);
      feats.push({type: 'Feature', properties: {m: k, k: it.key, rot: [0, 0, (headingOf(it) + ROT0) % 360]}, geometry: {type: 'Point', coordinates: [it.lon, it.lat]}});
     }
     vs.setData(fc(feats));
    }
   };
   map.current._tick = tick;
   m.on('load', () => { tick(); stopsGeo(); timer = setInterval(tick, 2500); });
   /* při jízdě vozidlem se kamera hýbe každý snímek – vozidla a zastávky stačí obnovit jednou za chvíli */
   let lastMe = 0;
   m.on('moveend', () => { const now = performance.now(); if (m._riding && now - lastMe < 1500) return; lastMe = now; tick(); stopsGeo(); const b = m.getBounds(); onMove && onMove([b.getSouth(), b.getWest(), b.getNorth(), b.getEast()], [m.getCenter().lat, m.getCenter().lng], m.getZoom()); });
  }).catch(e => onError && onError(e.message || String(e)));
  return () => { alive = false; clearInterval(timer); clearInterval(flow); for (const x of mk.current.values()) x.remove(); mk.current.clear(); pins.current.forEach(p => p.remove()); pins.current = []; if (map.current) map.current.remove(); map.current = null; };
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
