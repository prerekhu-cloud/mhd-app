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
export const kindOf = (mode, rt) => rt === 11 || (rt >= 800 && rt < 900) ? 'trol' : KIND[mode] || (/RAIL|TRAIN|SUBURBAN|LONG_DISTANCE/.test(mode || '') || rt === 2 || (rt >= 100 && rt < 200) ? 'vlak' : 'regio');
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
function normPl(p) { return {name: p.name === 'START' || p.name === 'END' ? '' : p.name, lat: p.lat, lon: p.lon, tz: p.tz, track: p.track || p.scheduledTrack || '', id: p.stopId || '', pid: p.parentId || ''}; }
/* původ jízdního řádu: Transitous jen skládá oficiální data jednotlivých států (GTFS dopravců a organizátorů);
   pole source u jízdy je „at_Railway-Current-Reference-Data-2027.gtfs.zip/…“ → země „at“ a název datové sady */
export const dsOf = s => { const m = /^([a-z]{2})[_-]([^/]*?)(?:\.gtfs)?(?:\.zip)?(?:\/|$)/i.exec(s || ''); return m ? {c: m[1].toLowerCase(), n: m[2].replace(/[-_]+/g, ' ').replace(/\s*\b(19|20)\d\d\b\s*/g, ' ').trim()} : null; };
const DN = new Map();
export function countryName(c) {
 if (!c) return '';
 if (c === 'eu') return MG.tf ? MG.tf('mezinárodní') : 'mezinárodní';
 const l = MG.lang || 'cs';
 if (!DN.has(l)) { try { DN.set(l, new Intl.DisplayNames([l], {type: 'region'})); } catch (_) { DN.set(l, null); } }
 const d = DN.get(l); try { return d ? d.of(c.toUpperCase()) : c.toUpperCase(); } catch (_) { return c.toUpperCase(); }
}
/* vlajka podle kódu země (regionální indikátory) */
export const flagOf = c => c && /^[a-z]{2}$/.test(c) && c !== 'eu' ? String.fromCodePoint(...[...c.toUpperCase()].map(x => 0x1F1A5 + x.charCodeAt(0))) : '🇪🇺';
function normIt(it) {
 const legs = (it.legs || []).map(l => {
  const walk = l.mode === 'WALK' || l.mode === 'BIKE' || l.mode === 'CAR';
  return {walk, mode: l.mode, L: walk ? null : lineOf(l), head: l.headsign || (l.tripTo && l.tripTo.name) || '', agency: l.agencyName || '', url: l.agencyUrl || '',
   from: normPl(l.from), to: normPl(l.to), dep: l.startTime, arr: l.endTime, sdep: l.scheduledStartTime, sarr: l.scheduledEndTime,
   rt: !!l.realTime, dDep: delayMin(l.startTime, l.scheduledStartTime), dArr: delayMin(l.endTime, l.scheduledEndTime), dur: Math.round((l.duration || 0) / 60), dist: l.distance || 0,
   cancelled: !!(l.cancelled), stops: (l.intermediateStops || []).map(s => ({name: s.name, t: s.departure || s.arrival, st: s.scheduledDeparture || s.scheduledArrival, tz: s.tz, lat: s.lat, lon: s.lon, id: s.stopId || '', pid: s.parentId || '', track: s.track || s.scheduledTrack || ''})),
   ds: walk ? null : dsOf(l.source), trip: l.tripId || '',
   alerts: (l.alerts || []).map(a => ({h: a.headerText || '', d: (a.descriptionText || '').slice(0, 300), u: a.url || ''})).filter(a => a.h || a.d),
   pts: l.legGeometry && l.legGeometry.points ? decodePoly(l.legGeometry.points, l.legGeometry.precision || 6) : null};
 });
 const rides = legs.filter(l => !l.walk);
 return {dep: it.startTime, arr: it.endTime, dur: Math.round((it.duration || 0) / 60), xfers: Math.max(0, rides.length - 1), legs, rides,
  walk: legs.filter(l => l.walk).reduce((s, l) => s + l.dur, 0), key: rides.map(l => l.L.n + '@' + l.sdep).join('|') || it.startTime,
  ds: dsList(rides)};
}
/* země a datové sady jízd spojení (bez opakování) */
export const dsList = rides => { const o = []; for (const r of rides) if (r.ds && !o.some(x => x.c === r.ds.c && x.n === r.ds.n)) o.push(r.ds); return o; };

/* ---------- dřívější / pozdější spoj u jedné jízdy (jako « » u českých spojení) ----------
   hledá přímé spoje mezi stejnými zastávkami (bez přestupu) před nebo po dané jízdě; ostatní jízdy zůstávají */
const plPar = p => p.pid || p.id ? encodeURIComponent(p.pid || p.id) : (+p.lat).toFixed(6) + ',' + (+p.lon).toFixed(6);
export async function euShift(it, li, dir) {
 const l = it.legs[li]; if (!l || l.walk) return null;
 const t0 = new Date(l.dep).getTime(), a0 = new Date(l.arr).getTime();
 const q = 'v6/plan?fromPlace=' + plPar(l.from) + '&toPlace=' + plPar(l.to) + '&time=' + encodeURIComponent(new Date(dir > 0 ? t0 + 60000 : a0).toISOString()) +
  (dir > 0 ? '' : '&arriveBy=true') + '&maxTransfers=0&numItineraries=5&detailedLegs=false&detailedTransfers=false&language=' + lang();
 const j = await get(q, 30000);
 const near = (a, b) => !isFinite(a.lat) || !isFinite(b.lat) || MG.dist(a.lat, a.lon, b.lat, b.lon) < 450;
 const cand = (j.itineraries || []).map(normIt).map(x => x.rides.length === 1 ? x.rides[0] : null)
  .filter(r => r && near(r.from, l.from) && near(r.to, l.to) && (dir > 0 ? new Date(r.dep).getTime() > t0 + 30000 : new Date(r.dep).getTime() < t0 - 30000));
 cand.sort((a, b) => new Date(a.dep) - new Date(b.dep));
 const r = dir > 0 ? cand[0] : cand[cand.length - 1]; if (!r) return null;
 /* nástup a výstup na zastávkách původní jízdy (jméno a nástupiště z nové jízdy) */
 const legs = it.legs.map((x, i) => i === li ? {...r, from: {...l.from, ...r.from}, to: {...l.to, ...r.to}, pts: null} : x);
 return reIt(it, legs);
}
/* časy celého spojení po změně jízdy: pěší úseky se posunou k sousedním jízdám */
export function reIt(it, legs) {
 legs = legs.map(x => ({...x}));
 for (let k = 0; k < legs.length; k++) {
  const x = legs[k]; if (!x.walk) continue;
  const prev = legs.slice(0, k).reverse().find(y => !y.walk), next = legs.slice(k + 1).find(y => !y.walk), d = (x.dur || 0) * 60000;
  if (prev) { x.dep = prev.arr; x.arr = new Date(new Date(prev.arr).getTime() + d).toISOString(); }
  else if (next) { x.arr = next.dep; x.dep = new Date(new Date(next.dep).getTime() - d).toISOString(); }
 }
 const rides = legs.filter(x => !x.walk), dep = legs[0].dep, arr = legs[legs.length - 1].arr;
 /* přestup jde stihnout: příchod na další jízdu nejpozději v jejím odjezdu */
 let ok = true;
 for (let k = 1; k < rides.length; k++) { const i0 = legs.indexOf(rides[k - 1]), i1 = legs.indexOf(rides[k]); let t = new Date(rides[k - 1].arr).getTime(); for (let w = i0 + 1; w < i1; w++) t += (legs[w].dur || 0) * 60000; if (t > new Date(rides[k].dep).getTime() + 30000) ok = false; }
 return {...it, legs, rides, dep, arr, dur: Math.round((new Date(arr) - new Date(dep)) / 60000), xfers: Math.max(0, rides.length - 1),
  key: rides.map(x => x.L.n + '@' + x.sdep).join('|'), ds: dsList(rides), shifted: true, ok, src: undefined, natSrc: it.src || it.natSrc};
}

/* ---------- odjezdy ze zastávky (celá stanice, všechny druhy dopravy) ---------- */
const ST = new Map();
export async function euStopTimes(id, opt) {
 opt = opt || {};
 const key = id + '|' + (opt.cursor || '') + '|' + (opt.time || '') + (opt.arr ? 'a' : '') + lang();
 if (ST.has(key) && Date.now() - ST.get(key).at < 30000) return ST.get(key).r;
 const j = await get('v6/stoptimes?stopId=' + encodeURIComponent(id) + '&n=' + (opt.n || 30) + (opt.arr ? '&arriveBy=true' : '') +
  (opt.cursor ? '&pageCursor=' + encodeURIComponent(opt.cursor) : opt.time ? '&time=' + encodeURIComponent(opt.time) : '') + '&language=' + lang());
 const p0 = j.place || {};
 const deps = (j.stopTimes || []).map(s => { const p = s.place || {};
  return {L: lineOf(s), head: s.headsign || (s.tripTo && s.tripTo.name) || '', t: opt.arr ? p.arrival || p.departure : p.departure || p.arrival, st: opt.arr ? p.scheduledArrival || p.scheduledDeparture : p.scheduledDeparture || p.scheduledArrival,
   tz: p.tz || p0.tz, track: p.track || p.scheduledTrack || '', rt: !!s.realTime, d: delayMin(opt.arr ? p.arrival : p.departure, opt.arr ? p.scheduledArrival : p.scheduledDeparture),
   cancelled: !!(s.cancelled || s.tripCancelled), trip: s.tripId || '', agency: s.agencyName || '', url: s.agencyUrl || '', ds: dsOf(s.source), from: s.tripFrom && s.tripFrom.name || '',
   stop: {name: p.name, lat: p.lat, lon: p.lon, tz: p.tz, id: p.stopId || '', pid: p.parentId || ''}};
 }).filter(d => d.t).sort((a, b) => new Date(a.t) - new Date(b.t));
 const r = {place: {name: p0.name || '', lat: p0.lat, lon: p0.lon, tz: p0.tz, id: p0.stopId || id}, deps, prev: j.previousPageCursor || null, next: j.nextPageCursor || null};
 ST.set(key, {at: Date.now(), r}); if (ST.size > 30) ST.delete(ST.keys().next().value);
 return r;
}
/* ---------- celý spoj (všechny zastávky jízdy) ---------- */
const TRIP = new Map();
export async function euTrip(tripId) {
 if (TRIP.has(tripId) && Date.now() - TRIP.get(tripId).at < 60000) return TRIP.get(tripId).r;
 const j = await get('v6/trip?tripId=' + encodeURIComponent(tripId) + '&language=' + lang(), 25000);
 const r = j && j.legs && j.legs.length ? normIt(j) : null;
 TRIP.set(tripId, {at: Date.now(), r}); if (TRIP.size > 20) TRIP.delete(TRIP.keys().next().value);
 return r;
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
 /* spojení z národního zdroje nebo s posunutou jízdou: tvar tratě jen tam, kde chybí (nejvýš 2 úseky, šetrně k Transitous) */
 if (it.src || it.shifted) {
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
  if (!by.has(k)) by.set(k, {id: k, sid: p.parentId || p.stopId || '', name: p.name, lat: p.lat, lon: p.lon, tz: p.tz, dist: MG.dist(lat, lon, p.lat, p.lon), deps: []});
  const g = by.get(k); if (p.lat && MG.dist(lat, lon, p.lat, p.lon) < g.dist) { g.dist = MG.dist(lat, lon, p.lat, p.lon); }
  if (s.cancelled || s.tripCancelled) continue;
  g.deps.push({L: lineOf(s), head: s.headsign || (s.tripTo && s.tripTo.name) || '', t: p.departure || p.arrival, st: p.scheduledDeparture || p.scheduledArrival, tz: p.tz, track: p.track || p.scheduledTrack || '', rt: !!s.realTime, d: delayMin(p.departure, p.scheduledDeparture), trip: s.tripId || ''});
 }
 const r = [...by.values()].filter(g => g.deps.length).sort((a, b) => a.dist - b.dist).slice(0, 8);
 for (const g of r) g.deps.sort((a, b) => new Date(a.t) - new Date(b.t));
 NEAR.set(key, {at: Date.now(), r}); if (NEAR.size > 20) NEAR.delete(NEAR.keys().next().value);
 return r;
}
export const minsTo = iso => Math.round((new Date(iso) - Date.now()) / 60000);
