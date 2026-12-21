/* Evropa: spojení, zastávky a odjezdy mimo ČR přes Transitous (MOTIS 2) – komunitní službu pro
   open-source a nekomerční aplikace (https://transitous.org/api/).
   Podmínky použití: projekt musí mít otevřenou licenci, být nekomerční a šetrný (při mnoha uživatelích
   nebo víc než ~720 hledáních denně je třeba se s provozovateli domluvit v jejich kanálu na Matrixu),
   v aplikaci musí být vidět odkaz na https://transitous.org/sources/ a uvedení OpenStreetMap.
   Z prohlížeče se aplikace identifikuje hlavičkou Referer (mhdgo.vercel.app) – kontakt (GitHub) je
   v aplikaci v Nastavení → O aplikaci a na stránce soukromi.html. Kód je pod licencí MIT (LICENSE).
   Vypnout se dá adresou …#eu=0 (zapnout #eu=1). Uvnitř ČR se dál používají vlastní jízdní řády aplikace. */
import {MG, D} from './core.js';

const API = 'https://api.transitous.org/api/';
export const EU_SOURCES = 'https://transitous.org/sources/';
const EU_DEFAULT = true;

{ const m = typeof location !== 'undefined' && location.hash.match(/[#&]eu=([01])/);
  if (m) { const c = MG.store.get('config', {}) || {}; c.eu = m[1] === '1'; MG.store.set('config', c); try { history.replaceState(null, '', location.pathname + location.search); } catch (_) {} } }
export const euOn = () => { const c = MG.store.get('config', {}) || {}; return c.eu != null ? !!c.eu : EU_DEFAULT; };
MG.euOn = euOn;
/* bod v ČR (podle hranic okresů z dat aplikace); dokud data nejsou načtená, bereme ČR */
export const inCZ = p => !p || !isFinite(p.lat) || !D.okresAt ? true : D.okresAt(p.lat, p.lon) >= 0;
export const needsEU = (a, b) => euOn() && (!inCZ(a) || !inCZ(b));

const lang = () => (MG.lang && MG.lang !== 'cs' ? MG.lang : 'cs');
async function get(path, ms) {
 const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), ms || 20000);
 try {
  const r = await fetch(API + path, {signal: ctl.signal, referrerPolicy: 'strict-origin-when-cross-origin'});
  if (!r.ok) throw new Error('Transitous HTTP ' + r.status);
  return await r.json();
 } finally { clearTimeout(to); }
}

/* čas: místní čas zastávky (Evropa má víc časových pásem) */
const FMT = new Map();
export function hmTz(iso, tz) {
 if (!iso) return '';
 const k = tz || 'Europe/Prague';
 if (!FMT.has(k)) { try { FMT.set(k, new Intl.DateTimeFormat('cs-CZ', {timeZone: k, hour: '2-digit', minute: '2-digit', hourCycle: 'h23'})); } catch (_) { FMT.set(k, new Intl.DateTimeFormat('cs-CZ', {hour: '2-digit', minute: '2-digit', hourCycle: 'h23'})); } }
 return FMT.get(k).format(new Date(iso));
}
/* zadaný den a minuta v pražském čase → ISO (UTC) */
export function pragueISO(ymd, m) {
 const [y, mo, d] = ymd.split('-').map(Number), guess = Date.UTC(y, mo - 1, d, Math.floor(m / 60), Math.round(m % 60));
 const p = MG.pragueParts(new Date(guess)), asUTC = Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi);
 return new Date(guess - (asUTC - guess)).toISOString();
}

/* druh dopravy MOTIS → druh v aplikaci (ikony, barvy) */
const KIND = {SUBWAY: 'metro', TRAM: 'tram', BUS: 'mhd', COACH: 'mezi', FERRY: 'lod', AERIAL_LIFT: 'lan', FUNICULAR: 'lan', CABLE_CAR: 'tram', AIRPLANE: 'mezi', ODM: 'regio'};
export const kindOf = (mode, rt) => rt === 11 || (rt >= 800 && rt < 900) ? 'trol' : KIND[mode] || (/RAIL|TRAIN|SUBURBAN|METRO_RAIL/.test(mode || '') ? 'vlak' : 'regio');
/* odznak linky ve stejném tvaru jako české linky (LineBadge) */
export function lineOf(x) {
 const k = kindOf(x.mode, x.routeType), lab = (x.routeShortName || x.displayName || x.tripShortName || x.routeLongName || '').trim() || '?';
 const c = x.routeColor && /^[0-9a-f]{6}$/i.test(x.routeColor) ? '#' + x.routeColor : null, tc = x.routeTextColor && /^[0-9a-f]{6}$/i.test(x.routeTextColor) ? '#' + x.routeTextColor : null;
 const L = {k, n: lab, lab: k === 'vlak' ? lab : undefined, eu: 1};
 if (c) { L.c = c; L.tc = tc || '#fff'; } else { L.c = k === 'vlak' ? '#1f5fa8' : k === 'metro' ? '#c8102e' : k === 'tram' ? '#d4261c' : '#3a3a40'; L.tc = '#fff'; }
 return L;
}
const delayMin = (t, s) => t && s ? Math.round((new Date(t) - new Date(s)) / 60000) : 0;

/* ---------- spojení ---------- */
const PLAN = new Map();
export async function euPlan(from, to, ymd, t, cursor) {
 const key = [from.lat, from.lon, to.lat, to.lon].map(v => (+v).toFixed(4)).join(',') + '|' + ymd + '|' + Math.round(t) + '|' + (cursor || '') + lang();
 if (PLAN.has(key) && Date.now() - PLAN.get(key).at < 60000) return PLAN.get(key).r;
 const q = 'v6/plan?fromPlace=' + (+from.lat).toFixed(6) + ',' + (+from.lon).toFixed(6) + '&toPlace=' + (+to.lat).toFixed(6) + ',' + (+to.lon).toFixed(6) +
  (cursor ? '' : '&time=' + encodeURIComponent(pragueISO(ymd, t))) + '&numItineraries=6&detailedLegs=false&detailedTransfers=false&language=' + lang() + (cursor ? '&pageCursor=' + encodeURIComponent(cursor) : '');
 const j = await get(q, 30000);
 const r = {its: (j.itineraries || []).map(normIt), next: j.nextPageCursor || null, prev: j.previousPageCursor || null, direct: (j.direct || [])[0] ? normIt(j.direct[0]) : null};
 PLAN.set(key, {at: Date.now(), r}); if (PLAN.size > 30) PLAN.delete(PLAN.keys().next().value);
 return r;
}
function normPl(p) { return {name: p.name === 'START' || p.name === 'END' ? '' : p.name, lat: p.lat, lon: p.lon, tz: p.tz, track: p.track || p.scheduledTrack || ''}; }
function normIt(it) {
 const legs = (it.legs || []).map(l => {
  const walk = l.mode === 'WALK' || l.mode === 'BIKE' || l.mode === 'CAR';
  return {walk, mode: l.mode, L: walk ? null : lineOf(l), head: l.headsign || (l.tripTo && l.tripTo.name) || '', agency: l.agencyName || '', url: l.agencyUrl || '',
   from: normPl(l.from), to: normPl(l.to), dep: l.startTime, arr: l.endTime, sdep: l.scheduledStartTime, sarr: l.scheduledEndTime,
   rt: !!l.realTime, dDep: delayMin(l.startTime, l.scheduledStartTime), dArr: delayMin(l.endTime, l.scheduledEndTime), dur: Math.round((l.duration || 0) / 60), dist: l.distance || 0,
   cancelled: !!(l.cancelled), stops: (l.intermediateStops || []).map(s => ({name: s.name, t: s.departure || s.arrival, tz: s.tz, lat: s.lat, lon: s.lon})),
   pts: l.legGeometry && l.legGeometry.points ? decodePoly(l.legGeometry.points, l.legGeometry.precision || 6) : null};
 });
 const rides = legs.filter(l => !l.walk);
 return {dep: it.startTime, arr: it.endTime, dur: Math.round((it.duration || 0) / 60), xfers: Math.max(0, rides.length - 1), legs, rides,
  walk: legs.filter(l => l.walk).reduce((s, l) => s + l.dur, 0), key: rides.map(l => l.L.n + '@' + l.sdep).join('|') || it.startTime};
}

/* zakódovaná lomená čára (Google polyline s přesností z odpovědi, MOTIS: 6) → [[lat, lon], …] */
export function decodePoly(str, prec) {
 const f = Math.pow(10, prec || 6), out = []; let i = 0, lat = 0, lon = 0;
 while (i < str.length) {
  for (const k of [0, 1]) { let r = 0, sh = 0, b; do { b = str.charCodeAt(i++) - 63; r |= (b & 31) << sh; sh += 5; } while (b >= 32 && i < str.length); const d = r & 1 ? ~(r >> 1) : r >> 1; if (k) lon += d; else lat += d; }
  out.push([lat / f, lon / f]);
 }
 return out;
}
/* trasa vybraného spojení na mapu: hledání vrací jen zastávky (šetrné k Transitous), tvar úseků se dotáhne
   jedním dotazem až při otevření mapy; když nevyjde, trasa vede přes zastávky */
const GEO = new Map();
/* úsek z národního zdroje jen přes zastávky (dálkový vlak bez zastavení = přímka): méně než bod na 4 km */
const sparse = l => { if (l.walk || !l.pts) return !l.walk; const d = MG.dist(l.from.lat, l.from.lon, l.to.lat, l.to.lon); return d > 3000 && l.pts.length - 1 < d / 4000; };
async function legShape(l) {
 /* stejná trať (nástup i výstup do 600 m) – nejlépe tentýž spoj, jinak nejbližší spoj po stejné trati */
 const t = new Date(l.sdep || l.dep).getTime(), q = 'v6/plan?fromPlace=' + (+l.from.lat).toFixed(6) + ',' + (+l.from.lon).toFixed(6) + '&toPlace=' + (+l.to.lat).toFixed(6) + ',' + (+l.to.lon).toFixed(6) +
  '&time=' + encodeURIComponent(new Date(t - 15 * 60000).toISOString()) + '&numItineraries=5&detailedLegs=true&detailedTransfers=false&language=' + lang();
 const j = await get(q, 30000); let best = null, bd = 3 * 3600000;
 for (const x of (j.itineraries || []).map(normIt)) for (const r of x.rides) {
  if (!r.pts || r.pts.length < 2 || MG.dist(r.from.lat, r.from.lon, l.from.lat, l.from.lon) > 600 || MG.dist(r.to.lat, r.to.lon, l.to.lat, l.to.lon) > 600) continue;
  const d = Math.abs(new Date(r.sdep || r.dep).getTime() - t); if (d < bd) { bd = d; best = r.pts; }
 }
 return best;
}
export async function euGeom(it, from, to) {
 /* spojení z národního zdroje: tvar tratě jen tam, kde zdroj dal jen zastávky (nejvýš 2 úseky, šetrně k Transitous) */
 if (it.src) {
  if (GEO.has(it.key)) return GEO.get(it.key);
  const out = it.legs.map(l => l.pts); let n = 0;
  for (let k = 0; k < it.legs.length && n < 2; k++) { if (!sparse(it.legs[k])) continue; n++; try { const p = await legShape(it.legs[k]); if (p) out[k] = p; } catch (_) {} }
  GEO.set(it.key, out); if (GEO.size > 20) GEO.delete(GEO.keys().next().value);
  return out;
 }
 if (it.legs.every(l => l.pts && l.pts.length > 1)) return it.legs.map(l => l.pts);
 if (GEO.has(it.key)) return GEO.get(it.key);
 const q = 'v6/plan?fromPlace=' + (+from.lat).toFixed(6) + ',' + (+from.lon).toFixed(6) + '&toPlace=' + (+to.lat).toFixed(6) + ',' + (+to.lon).toFixed(6) +
  '&time=' + encodeURIComponent(it.dep) + '&numItineraries=3&detailedLegs=true&detailedTransfers=false&language=' + lang();
 const j = await get(q, 30000), m = (j.itineraries || []).map(normIt).find(x => x.key === it.key);
 const r = m && m.legs.length === it.legs.length ? m.legs.map(l => l.pts) : null;
 GEO.set(it.key, r); if (GEO.size > 20) GEO.delete(GEO.keys().next().value);
 return r;
}
/* body úseku bez tvaru: nástup, mezizastávky, výstup */
export const legStops = l => [[l.from.lat, l.from.lon], ...l.stops.filter(s => isFinite(s.lat)).map(s => [s.lat, s.lon]), [l.to.lat, l.to.lon]].filter(p => isFinite(p[0]) && isFinite(p[1]));

/* ---------- odjezdy kolem bodu (jeden dotaz pro všechny zastávky v okolí) ---------- */
const NEAR = new Map();
export async function euNearby(lat, lon, radius) {
 const key = lat.toFixed(3) + ',' + lon.toFixed(3) + lang();
 if (NEAR.has(key) && Date.now() - NEAR.get(key).at < 45000) return NEAR.get(key).r;
 const j = await get('v6/stoptimes?center=' + lat.toFixed(5) + ',' + lon.toFixed(5) + '&radius=' + (radius || 700) + '&n=60&language=' + lang());
 const by = new Map();
 for (const s of (j.stopTimes || [])) {
  const p = s.place || {}, k = p.parentId || p.name; if (!k) continue;
  if (!by.has(k)) by.set(k, {id: k, name: p.name, lat: p.lat, lon: p.lon, tz: p.tz, dist: MG.dist(lat, lon, p.lat, p.lon), deps: []});
  const g = by.get(k); if (p.lat && MG.dist(lat, lon, p.lat, p.lon) < g.dist) { g.dist = MG.dist(lat, lon, p.lat, p.lon); }
  if (s.cancelled || s.tripCancelled) continue;
  g.deps.push({L: lineOf(s), head: s.headsign || (s.tripTo && s.tripTo.name) || '', t: p.departure || p.arrival, st: p.scheduledDeparture || p.scheduledArrival, tz: p.tz, track: p.track || p.scheduledTrack || '', rt: !!s.realTime, d: delayMin(p.departure, p.scheduledDeparture)});
 }
 const r = [...by.values()].filter(g => g.deps.length).sort((a, b) => a.dist - b.dist).slice(0, 8);
 for (const g of r) g.deps.sort((a, b) => new Date(a.t) - new Date(b.t));
 NEAR.set(key, {at: Date.now(), r}); if (NEAR.size > 20) NEAR.delete(NEAR.keys().next().value);
 return r;
}
export const minsTo = iso => Math.round((new Date(iso) - Date.now()) / 60000);
