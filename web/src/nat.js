/* Oficiální otevřené národní zdroje spojení (bez klíčů) vedle Transitous – stejně jako u nás bereme data
   přímo od dopravců / organizátorů:
   Švýcarsko – transport.opendata.ch (jízdní řády search.ch / opendata.swiss),
   Norsko – Entur (licence NLOD), Belgie – iRail (vlaky SNCB/NMBS), Londýn – TfL Unified API (Powered by TfL Open Data).
   Německo a Linec – vyhledávače dopravních svazů a zemí (EFA, obdoba IDOLu nebo IREDO u nás); adresy podle
   veřejného seznamu https://github.com/public-transport/transport-apis (CC0). Volají se přes worker pana Linky (/efa),
   protože samy neposílají hlavičky CORS.
   Transitous se ptá, jen když pro trasu žádný takový zdroj není nebo nic nenajde (viz natFirst).
   Výsledky mají stejný tvar jako spojení z Transitous (eu.js normIt), takže fungují karty, detail, mapa i průlet. */
import {MG} from './core.js';
import {lineOf, decodePoly, pragueISO, euPlan, reIt} from './eu.js';

export const NAT_SRC = {
 ch: {name: 'transport.opendata.ch', url: 'https://transport.opendata.ch/', area: 'Švýcarsko'},
 no: {name: 'Entur (NLOD)', url: 'https://developer.entur.org/', area: 'Norsko'},
 be: {name: 'iRail', url: 'https://docs.irail.be/', area: 'Belgie'},
 lon: {name: 'Powered by TfL Open Data', url: 'https://tfl.gov.uk/info-for/open-data-users/', area: 'Londýn'},
 mvv: {name: 'MVV', url: 'https://www.mvv-muenchen.de/', area: 'München', efa: 1},
 vgn: {name: 'VGN', url: 'https://www.vgn.de/', area: 'Nürnberg', efa: 1},
 vrr: {name: 'VRR', url: 'https://www.vrr.de/', area: 'Nordrhein-Westfalen', efa: 1},
 bw: {name: 'bwegt', url: 'https://www.bwegt.de/', area: 'Baden-Württemberg', efa: 1},
 gvh: {name: 'GVH / EFA', url: 'https://www.gvh.de/', area: 'Niedersachsen', efa: 1},
 rlp: {name: 'rolph', url: 'https://www.rolph.de/', area: 'Rheinland-Pfalz', efa: 1},
 vmv: {name: 'VMV', url: 'https://www.fahrplanauskunft-mv.de/', area: 'Mecklenburg-Vorpommern', efa: 1},
 linz: {name: 'Linz AG', url: 'https://www.linzag.at/', area: 'Linz', efa: 1},
};
/* hrubé obrysy území (lat, lon) – stačí na rozhodnutí, kterého národního zdroje se zeptat */
const POLY = {
 ch: [[47.81, 8.57], [47.70, 9.55], [47.53, 9.67], [47.05, 9.60], [47.06, 10.47], [46.55, 10.49], [46.23, 10.15], [46.48, 9.30], [45.82, 9.03], [46.00, 8.40], [45.92, 7.02], [46.15, 6.78], [46.21, 5.96], [46.60, 6.13], [47.00, 6.70], [47.45, 6.98], [47.60, 7.55], [47.58, 8.25]],
 be: [[51.50, 3.36], [51.48, 4.25], [51.46, 5.03], [51.25, 5.85], [50.76, 5.69], [50.75, 6.03], [50.40, 6.40], [49.85, 5.87], [49.50, 5.80], [49.55, 5.45], [49.95, 4.90], [50.05, 4.15], [50.33, 4.03], [50.50, 3.67], [50.75, 3.20], [50.82, 2.55], [51.09, 2.54]],
 no: [[58.0, 6.5], [57.95, 7.5], [58.9, 9.8], [59.1, 11.0], [59.0, 11.45], [59.8, 11.8], [61.0, 12.4], [62.6, 12.05], [63.6, 12.2], [64.9, 13.9], [65.5, 14.5], [66.0, 14.5], [66.8, 15.5], [67.7, 16.4], [68.4, 17.9], [68.6, 18.1], [68.6, 20.2], [69.0, 21.0], [69.3, 21.6], [69.0, 22.5], [68.6, 23.5], [68.9, 25.0], [69.6, 25.8], [70.0, 27.5], [69.7, 29.0], [69.3, 29.3], [69.0, 28.8], [69.7, 31.2], [70.6, 31.2], [71.3, 27.0], [71.2, 23.0], [70.4, 18.0], [69.2, 14.5], [67.5, 11.5], [65.0, 9.8], [63.0, 6.2], [61.5, 4.6], [59.5, 4.8], [58.0, 5.5]],
 /* svazy a země s vlastním vyhledávačem EFA */
 mvv: [[48.45, 11.15], [48.52, 11.75], [48.35, 12.10], [48.00, 12.15], [47.72, 11.75], [47.75, 11.25], [48.10, 10.95]],
 vgn: [[49.95, 10.55], [50.05, 11.10], [49.85, 11.75], [49.45, 11.80], [49.05, 11.45], [48.95, 10.80], [49.20, 10.25], [49.60, 10.20]],
 vrr: [[51.85, 5.98], [52.25, 6.75], [52.10, 7.10], [52.45, 7.60], [52.45, 8.60], [52.45, 9.05], [51.85, 9.40], [51.40, 9.20], [50.95, 8.45], [50.75, 7.95], [50.60, 7.20], [50.40, 6.75], [50.35, 6.30], [50.75, 6.05], [51.20, 6.10], [51.50, 6.10]],
 bw: [[47.60, 7.60], [48.05, 7.60], [48.60, 7.85], [49.00, 8.30], [49.55, 8.45], [49.58, 8.90], [49.75, 9.60], [49.45, 9.95], [49.10, 10.20], [48.70, 10.40], [48.35, 10.00], [47.95, 10.08], [47.62, 9.80], [47.68, 9.10], [47.72, 8.60], [47.62, 8.20], [47.56, 7.80]],
 gvh: [[52.35, 7.10], [52.80, 7.10], [53.60, 7.10], [53.70, 8.40], [53.80, 8.90], [53.40, 9.95], [53.30, 10.90], [52.90, 11.50], [52.80, 10.80], [52.35, 11.00], [51.85, 10.60], [51.60, 10.50], [51.35, 9.75], [51.65, 9.40], [52.20, 9.15], [52.50, 8.95], [52.50, 7.70]],
 rlp: [[50.90, 7.75], [50.60, 7.15], [50.35, 6.55], [50.10, 6.15], [49.80, 6.55], [49.65, 6.45], [49.45, 7.00], [49.25, 7.35], [49.10, 7.60], [49.00, 8.15], [49.30, 8.42], [49.80, 8.40], [49.98, 8.25], [50.00, 7.90], [50.25, 7.75], [50.40, 8.05], [50.75, 8.05]],
 vmv: [[53.90, 10.95], [54.45, 12.40], [54.68, 13.40], [53.95, 14.20], [53.35, 14.35], [53.25, 13.20], [53.20, 12.20], [53.15, 11.30], [53.40, 10.65]],
 linz: [[48.45, 14.10], [48.45, 14.50], [48.15, 14.50], [48.15, 14.10]],
 lon: [[51.69, -0.51], [51.69, 0.34], [51.28, 0.34], [51.28, -0.51]],
};
const inPoly = (P, lat, lon) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [yi, xi] = P[i], [yj, xj] = P[j]; if ((yi > lat) !== (yj > lat) && lon < (xj - xi) * (lat - yi) / (yj - yi) + xi) c = !c; } return c; };
export const natRegion = (a, b) => { for (const k of ['lon', 'ch', 'be', 'no', 'mvv', 'vgn', 'linz', 'vrr', 'bw', 'gvh', 'rlp', 'vmv']) if (inPoly(POLY[k], a.lat, a.lon) && inPoly(POLY[k], b.lat, b.lon)) return k; return null; };

/* ---------- čas: místní čas dané země ---------- */
const PF = new Map();
function partsIn(ms, tz) {
 if (!PF.has(tz)) PF.set(tz, new Intl.DateTimeFormat('en-CA', {timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'}));
 const o = {}; for (const p of PF.get(tz).formatToParts(new Date(ms))) o[p.type] = p.value;
 return {y: o.year, mo: o.month, d: o.day, h: o.hour, mi: o.minute, s: o.second};
}
/* místní čas bez pásma („2026-12-21T15:02:00“ v Londýně) → ISO v UTC */
function zonedISO(str, tz) {
 const m = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)(?::(\d\d))?/.exec(str || ''); if (!m) return null;
 const guess = Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)), p = partsIn(guess, tz);
 const asUTC = Date.UTC(+p.y, p.mo - 1, +p.d, +p.h, +p.mi, +p.s);
 return new Date(guess - (asUTC - guess)).toISOString();
}
const isoOf = sec => new Date(sec * 1000).toISOString();
const mins = (a, b) => Math.max(0, Math.round((new Date(b) - new Date(a)) / 60000));
const lang = () => (MG.lang && MG.lang !== 'cs' ? MG.lang : 'cs');

async function getJSON(url, opt, ms) {
 const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), ms || 20000);
 try { const r = await fetch(url, {...(opt || {}), signal: ctl.signal, referrerPolicy: 'strict-origin-when-cross-origin'}); if (!r.ok) throw new Error(url.split('/')[2] + ' HTTP ' + r.status); return await r.json(); }
 finally { clearTimeout(to); }
}

/* ---------- společné skládání itineráře (stejný tvar jako eu.js normIt) ---------- */
const place = (name, lat, lon, tz, track) => ({name: name || '', lat: +lat, lon: +lon, tz, track: track || ''});
function walkLeg(a, b, dep, arr, dist, pts) {
 return {walk: true, mode: 'WALK', L: null, head: '', agency: '', url: '', from: a, to: b, dep, arr, sdep: dep, sarr: arr, rt: false, dDep: 0, dArr: 0,
  dur: mins(dep, arr), dist: dist || MG.dist(a.lat, a.lon, b.lat, b.lon), cancelled: false, stops: [], pts: pts || [[a.lat, a.lon], [b.lat, b.lon]]};
}
/* pěšky z adresy na první zastávku / z poslední zastávky do cíle, když je národní zdroj plánuje jen mezi stanicemi */
const WALK_MS = 1.2, walkMinOf = (a, b) => Math.max(1, Math.ceil(MG.dist(a.lat, a.lon, b.lat, b.lon) * 1.3 / WALK_MS / 60));
function withAccess(legs, from, to) {
 const out = legs.slice(), f = out[0], z = out[out.length - 1];
 if (f && from && MG.dist(from.lat, from.lon, f.from.lat, f.from.lon) > 60) { const w = walkMinOf(from, f.from), dep = new Date(new Date(f.dep) - w * 60000).toISOString(); out.unshift(walkLeg(place('', from.lat, from.lon, f.from.tz), f.from, dep, f.dep)); }
 if (z && to && MG.dist(to.lat, to.lon, z.to.lat, z.to.lon) > 60) { const w = walkMinOf(z.to, to), arr = new Date(new Date(z.arr).getTime() + w * 60000).toISOString(); out.push(walkLeg(z.to, place('', to.lat, to.lon, z.to.tz), z.arr, arr)); }
 return out;
}
function itOf(legs, src) {
 const rides = legs.filter(l => !l.walk); if (!rides.length) return null;
 const dep = legs[0].dep, arr = legs[legs.length - 1].arr;
 return {dep, arr, dur: mins(dep, arr), xfers: Math.max(0, rides.length - 1), legs, rides, src, srcName: NAT_SRC[src].name,
  walk: legs.filter(l => l.walk).reduce((s, l) => s + l.dur, 0), key: src + ':' + rides.map(l => l.L.n + '@' + l.sdep).join('|')};
}

/* ---------- Švýcarsko: transport.opendata.ch ---------- */
const CH = 'https://transport.opendata.ch/v1/', TZ_CH = 'Europe/Zurich', STN = new Map();
async function chStation(p) {
 const k = p.lat.toFixed(4) + ',' + p.lon.toFixed(4); if (STN.has(k)) return STN.get(k);
 const j = await getJSON(CH + 'locations?x=' + p.lat.toFixed(6) + '&y=' + p.lon.toFixed(6) + '&type=station');
 const s = (j.stations || []).find(x => x.id && x.coordinate && x.coordinate.x != null) || null; STN.set(k, s); return s;
}
const chKind = c => { c = (c || '').toUpperCase(); return /^(T|TRAM|NFT)$/.test(c) ? 'TRAM' : /^(B|BUS|NFB|KB|EXB|BN|BP|EV|NB)$/.test(c) ? 'BUS' : /^(BAT|FAE|SHIP|BAV)$/.test(c) ? 'FERRY' : /^M$/.test(c) ? 'SUBWAY' : /^(FUN|PB|GB|SL|LB|CC|ASC)$/.test(c) ? 'AERIAL_LIFT' : 'RAIL'; };
function chLeg(s) {
 const d = s.departure, a = s.arrival, pl = c => place(c.station && c.station.name, c.station.coordinate.x, c.station.coordinate.y, TZ_CH, c.platform);
 const wd = ((s.walk && s.walk.duration) || 0) * 1000;
 const dep = d.departureTimestamp ? isoOf(d.departureTimestamp) : a.arrivalTimestamp ? new Date(a.arrivalTimestamp * 1000 - wd).toISOString() : null, arr = a.arrivalTimestamp ? isoOf(a.arrivalTimestamp) : dep ? new Date(new Date(dep).getTime() + wd).toISOString() : null;
 if (!dep || !arr) throw new Error('t');
 if (!s.journey) return walkLeg(pl(d), pl(a), dep, new Date(new Date(dep).getTime() + wd).toISOString());
 const j = s.journey, mode = chKind(j.category), num = (j.number || '').trim(), cat = (j.category || '').trim();
 const lab = mode === 'RAIL' ? (/^S/.test(cat) && num ? cat + num : (cat + ' ' + num).trim()) : num || cat;
 const ps = (j.passList || []).filter(x => x.station && x.station.coordinate && x.station.coordinate.x != null);
 const pd = d.prognosis && d.prognosis.departure, pa = a.prognosis && a.prognosis.arrival;
 return {walk: false, mode, L: lineOf({mode, routeShortName: lab}), head: j.to || '', agency: j.operator || '', url: '',
  from: pl(d), to: pl(a), dep: pd ? new Date(Date.parse(pd.replace(/([+-]\d\d)(\d\d)$/, '$1:$2'))).toISOString() : dep, arr: pa ? new Date(Date.parse(pa.replace(/([+-]\d\d)(\d\d)$/, '$1:$2'))).toISOString() : arr, sdep: dep, sarr: arr,
  rt: d.delay != null || !!pd, dDep: d.delay || 0, dArr: a.delay || 0, dur: mins(dep, arr), dist: 0, cancelled: false,
  stops: ps.slice(1, -1).map(x => ({name: x.station.name, lat: x.station.coordinate.x, lon: x.station.coordinate.y, tz: TZ_CH, t: isoOf(x.departureTimestamp || x.arrivalTimestamp)})).filter(x => x.t && !x.t.startsWith('1970')),
  pts: ps.map(x => [x.station.coordinate.x, x.station.coordinate.y])};
}
async function chPlan(from, to, iso) {
 const [a, b] = await Promise.all([chStation(from), chStation(to)]); if (!a || !b || a.id === b.id) return [];
 const p = partsIn(Date.parse(iso), TZ_CH);
 const j = await getJSON(CH + 'connections?from=' + encodeURIComponent(a.id) + '&to=' + encodeURIComponent(b.id) + '&date=' + p.y + '-' + p.mo + '-' + p.d + '&time=' + p.h + ':' + p.mi + '&limit=6', null, 25000);
 return (j.connections || []).map(c => { try { const legs = (c.sections || []).map(chLeg).filter(l => l.walk ? l.dur > 0 : true); return itOf(withAccess(legs, from, to), 'ch'); } catch (_) { return null; } }).filter(Boolean);
}

/* ---------- Norsko: Entur JourneyPlanner v3 ---------- */
const ENTUR = 'https://api.entur.io/journey-planner/v3/graphql', TZ_NO = 'Europe/Oslo';
const ENTUR_Q = 'query($f:Location!,$t:Location!,$d:DateTime){trip(from:$f,to:$t,dateTime:$d,numTripPatterns:6){tripPatterns{expectedStartTime expectedEndTime legs{mode distance expectedStartTime expectedEndTime aimedStartTime aimedEndTime realtime ' +
 'fromPlace{name latitude longitude quay{publicCode}} toPlace{name latitude longitude quay{publicCode}} line{publicCode name transportMode presentation{colour textColour} authority{name url}} ' +
 'fromEstimatedCall{destinationDisplay{frontText} cancellation} intermediateEstimatedCalls{quay{name latitude longitude} expectedDepartureTime aimedDepartureTime} pointsOnLink{points}}}}}';
const NO_MODE = {bus: 'BUS', coach: 'COACH', tram: 'TRAM', metro: 'SUBWAY', rail: 'RAIL', water: 'FERRY', air: 'AIRPLANE', lift: 'AERIAL_LIFT', funicular: 'FUNICULAR', cableway: 'AERIAL_LIFT', trolleybus: 'BUS'};
async function noPlan(from, to, iso) {
 const loc = p => ({coordinates: {latitude: +(+p.lat).toFixed(6), longitude: +(+p.lon).toFixed(6)}});
 const j = await getJSON(ENTUR, {method: 'POST', headers: {'Content-Type': 'application/json', 'ET-Client-Name': 'mhdgo-webapp'}, body: JSON.stringify({query: ENTUR_Q, variables: {f: loc(from), t: loc(to), d: iso}})}, 25000);
 const tps = (j.data && j.data.trip && j.data.trip.tripPatterns) || [];
 return tps.map(tp => {
  const legs = (tp.legs || []).map((l, i, all) => {
   const fp = l.fromPlace || {}, tp2 = l.toPlace || {}, pts = l.pointsOnLink && l.pointsOnLink.points ? decodePoly(l.pointsOnLink.points, 5) : null;
   const f = place(i === 0 && l.mode === 'foot' ? '' : fp.name, fp.latitude, fp.longitude, TZ_NO, fp.quay && fp.quay.publicCode), t = place(i === all.length - 1 && l.mode === 'foot' ? '' : tp2.name, tp2.latitude, tp2.longitude, TZ_NO, tp2.quay && tp2.quay.publicCode);
   if (l.mode === 'foot' || l.mode === 'bicycle') return walkLeg(f, t, l.expectedStartTime, l.expectedEndTime, l.distance, pts && pts.length > 1 ? pts : null);
   const ln = l.line || {}, pr = ln.presentation || {}, mode = NO_MODE[l.mode] || 'RAIL';
   return {walk: false, mode, L: lineOf({mode, routeShortName: ln.publicCode || ln.name || '', routeColor: pr.colour, routeTextColor: pr.textColour}), head: (l.fromEstimatedCall && l.fromEstimatedCall.destinationDisplay && l.fromEstimatedCall.destinationDisplay.frontText) || '',
    agency: (ln.authority && ln.authority.name) || '', url: (ln.authority && ln.authority.url) || '', from: f, to: t, dep: l.expectedStartTime, arr: l.expectedEndTime, sdep: l.aimedStartTime, sarr: l.aimedEndTime,
    rt: !!l.realtime, dDep: mins(l.aimedStartTime, l.expectedStartTime), dArr: mins(l.aimedEndTime, l.expectedEndTime), dur: mins(l.expectedStartTime, l.expectedEndTime), dist: l.distance || 0,
    cancelled: !!(l.fromEstimatedCall && l.fromEstimatedCall.cancellation), stops: (l.intermediateEstimatedCalls || []).map(c => ({name: c.quay && c.quay.name, lat: c.quay && c.quay.latitude, lon: c.quay && c.quay.longitude, tz: TZ_NO, t: c.expectedDepartureTime || c.aimedDepartureTime})),
    pts: pts && pts.length > 1 ? pts : null};
  }).filter(l => !l.walk || l.dur > 0 || l.dist > 30);
  for (const l of legs) if (!l.pts) l.pts = [[l.from.lat, l.from.lon], ...l.stops.filter(s => isFinite(s.lat)).map(s => [s.lat, s.lon]), [l.to.lat, l.to.lon]];
  return itOf(legs, 'no');
 }).filter(Boolean);
}

/* ---------- Belgie: iRail (vlaky SNCB/NMBS) ---------- */
const IR = 'https://api.irail.be/v1/', TZ_BE = 'Europe/Brussels'; let irSt = null;
async function irStations() {
 if (irSt) return irSt;
 const j = await getJSON(IR + 'stations/?format=json&lang=en', null, 25000);
 irSt = (j.station || []).map(s => ({id: s.id, name: s.name, lat: +s.locationY, lon: +s.locationX})).filter(s => isFinite(s.lat) && isFinite(s.lon));
 return irSt;
}
const irNear = (S, p) => { let b = null, bd = 1e9; for (const s of S) { const d = MG.dist(p.lat, p.lon, s.lat, s.lon); if (d < bd) { bd = d; b = s; } } return bd < 12000 ? b : null; };
const irLang = () => ({nl: 'nl', fr: 'fr', de: 'de'})[lang()] || 'en';
function irPl(x) { const si = x.stationinfo || {}; return place(si.name || x.station, si.locationY, si.locationX, TZ_BE, x.platform); }
function irRide(d, a) {
 const vi = d.vehicleinfo || a.vehicleinfo || {}, lab = vi.shortname || (vi.type ? vi.type + ' ' + (vi.number || '') : (d.vehicle || '').replace(/^BE\.NMBS\./, ''));
 const dep0 = +d.time, arr0 = +a.time, dd = +(d.delay || 0), da = +(a.delay || 0);
 const st = ((d.stops && d.stops.stop) || []).map(s => { const si = s.stationinfo || {}; const t0 = +(s.scheduledDepartureTime || s.scheduledArrivalTime || s.time || 0), dl = +(s.departureDelay || s.arrivalDelay || s.delay || 0); return {name: si.name || s.station, lat: +si.locationY, lon: +si.locationX, tz: TZ_BE, t: t0 ? isoOf(t0 + dl) : ''}; });
 const f = irPl(d), t = irPl(a);
 return {walk: false, mode: 'RAIL', L: lineOf({mode: 'RAIL', routeShortName: lab.trim()}), head: (d.direction && d.direction.name) || '', agency: 'SNCB/NMBS', url: 'https://www.belgiantrain.be/',
  from: f, to: t, dep: isoOf(dep0 + dd), arr: isoOf(arr0 + da), sdep: isoOf(dep0), sarr: isoOf(arr0), rt: true, dDep: Math.round(dd / 60), dArr: Math.round(da / 60),
  dur: Math.round((arr0 - dep0) / 60), dist: 0, cancelled: d.canceled === '1' || d.canceled === 1, stops: st,
  pts: [[f.lat, f.lon], ...st.filter(s => isFinite(s.lat)).map(s => [s.lat, s.lon]), [t.lat, t.lon]]};
}
async function bePlan(from, to, iso) {
 const S = await irStations(), a = irNear(S, from), b = irNear(S, to); if (!a || !b || a.id === b.id) return [];
 const p = partsIn(Date.parse(iso), TZ_BE);
 const j = await getJSON(IR + 'connections/?from=' + encodeURIComponent(a.id) + '&to=' + encodeURIComponent(b.id) + '&date=' + p.d + p.mo + p.y.slice(2) + '&time=' + p.h + p.mi + '&timesel=departure&format=json&lang=' + irLang() + '&results=6', null, 25000);
 return (j.connection || []).map(c => {
  try {
   const vias = (c.vias && c.vias.via) || [], legs = []; let d = c.departure;
   for (const v of vias) { legs.push(irRide(d, v.arrival)); d = v.departure; }
   legs.push(irRide(d, c.arrival));
   return itOf(withAccess(legs, from, to), 'be');
  } catch (_) { return null; }
 }).filter(Boolean);
}

/* ---------- Londýn: TfL Unified API ---------- */
const TFL = 'https://api.tfl.gov.uk/Journey/JourneyResults/', TZ_UK = 'Europe/London';
const TFL_MODE = {tube: 'SUBWAY', bus: 'BUS', coach: 'COACH', dlr: 'SUBWAY', overground: 'RAIL', 'elizabeth-line': 'RAIL', 'national-rail': 'RAIL', 'international-rail': 'RAIL', tram: 'TRAM', 'river-bus': 'FERRY', 'river-tour': 'FERRY', 'cable-car': 'AERIAL_LIFT'};
/* barvy linek podle TfL */
const TFL_COL = {bakerloo: 'B36305', central: 'E32017', circle: 'FFD300', district: '00782A', 'hammersmith-city': 'F3A9BB', jubilee: 'A0A5A9', metropolitan: '9B0056', northern: '000000', piccadilly: '003688', victoria: '0098D4', 'waterloo-city': '95CDBA', elizabeth: '6950A1', dlr: '00A4A7', tram: '84B817'};
const TFL_DARK = {circle: 1, 'hammersmith-city': 1, 'waterloo-city': 1};
async function lonPlan(from, to, iso) {
 const p = partsIn(Date.parse(iso), TZ_UK), ll = q => (+q.lat).toFixed(6) + ',' + (+q.lon).toFixed(6);
 const j = await getJSON(TFL + ll(from) + '/to/' + ll(to) + '?date=' + p.y + p.mo + p.d + '&time=' + p.h + p.mi + '&timeIs=Departing', null, 25000);
 return (j.journeys || []).map(jr => {
  try {
   const legs = (jr.legs || []).map((l, i, all) => {
    const dp = l.departurePoint || {}, ap = l.arrivalPoint || {}, dep = zonedISO(l.departureTime, TZ_UK), arr = zonedISO(l.arrivalTime, TZ_UK);
    const sdep = zonedISO(l.scheduledDepartureTime || l.departureTime, TZ_UK), sarr = zonedISO(l.scheduledArrivalTime || l.arrivalTime, TZ_UK);
    let pts = null; try { pts = JSON.parse((l.path && l.path.lineString) || 'null'); } catch (_) {}
    const mid = (l.mode && l.mode.id) || '', f = place(i === 0 && mid === 'walking' ? '' : dp.commonName, dp.lat, dp.lon, TZ_UK, dp.platformName), t = place(i === all.length - 1 && mid === 'walking' ? '' : ap.commonName, ap.lat, ap.lon, TZ_UK, ap.platformName);
    if (mid === 'walking' || mid === 'cycle') return walkLeg(f, t, dep, arr, l.distance, pts && pts.length > 1 ? pts : null);
    const ro = (l.routeOptions || [])[0] || {}, lid = (ro.lineIdentifier && ro.lineIdentifier.id) || '', mode = TFL_MODE[mid] || 'RAIL';
    const col = TFL_COL[lid] || (mid === 'bus' ? 'DC241F' : mid === 'overground' ? 'EE7C0E' : null);
    const lab = mid === 'tube' || mid === 'elizabeth-line' || mid === 'dlr' || mid === 'overground' ? (ro.name || lid) : (ro.name || lid || mid);
    return {walk: false, mode, L: lineOf({mode, routeShortName: lab, routeColor: col, routeTextColor: col ? (TFL_DARK[lid] ? '000000' : 'FFFFFF') : null}), head: ((ro.directions || [])[0] || '').replace(/ (Underground|Rail|DLR) Station$/, ''),
     agency: 'Transport for London', url: 'https://tfl.gov.uk/', from: f, to: t, dep, arr, sdep, sarr, rt: true, dDep: mins(sdep, dep), dArr: mins(sarr, arr), dur: l.duration || mins(dep, arr), dist: l.distance || 0,
     cancelled: false, stops: ((l.path && l.path.stopPoints) || []).slice(0, -1).map(s => ({name: s.name, lat: s.lat, lon: s.lon, tz: TZ_UK, t: ''})), pts: pts && pts.length > 1 ? pts : [[f.lat, f.lon], [t.lat, t.lon]]};
   }).filter(l => !l.walk || l.dur > 0);
   return itOf(legs, 'lon');
  } catch (_) { return null; }
 }).filter(Boolean);
}

/* ---------- dopravní svazy a země: EFA, výstup rapidJSON (jeden adaptér pro všechny) ---------- */
const TZ_DE = 'Europe/Berlin', efaBase = () => { const u = (MG.cfg && MG.cfg.AI_WORKER) || ''; return u && !u.endsWith('/') ? u + '/' : u; };
/* třída dopravního prostředku EFA → druh */
const efaMode = p => { const c = p.class; return c === 1 ? 'SUBURBAN' : c === 2 ? 'SUBWAY' : c === 3 || c === 4 ? 'TRAM' : c === 5 || c === 6 || c === 7 || c === 10 || c === 17 ? 'BUS' : c === 8 ? 'AERIAL_LIFT' : c === 9 ? 'FERRY' : c === 11 ? 'BUS' : 'RAIL'; };
const efaPl = (x, tz) => place((x.parent && x.parent.name) || x.disassembledName || x.name, x.coord && x.coord[0], x.coord && x.coord[1], tz, (x.properties && (x.properties.platformName || x.properties.platform)) || '');
export function efaLeg(l) {
 const o = l.origin, d = l.destination, tr = l.transportation || {}, pr = tr.product || {};
 const sdep = o.departureTimePlanned, sarr = d.arrivalTimePlanned, dep = o.departureTimeEstimated || sdep, arr = d.arrivalTimeEstimated || sarr;
 const f = efaPl(o, TZ_DE), t = efaPl(d, TZ_DE), pts = (l.coords || []).filter(c => c && isFinite(c[0]) && isFinite(c[1])).map(c => [c[0], c[1]]);
 if (pr.class === 99 || pr.class === 100 || pr.class === 97 || pr.class === 98 || /footpath|fussweg/i.test(pr.name || '')) return walkLeg(f, t, dep || sdep, arr || sarr, l.distance, pts.length > 1 ? pts : null);
 const mode = efaMode(pr), lab = (tr.disassembledName || tr.number || tr.name || '').replace(/^(Bus|Straßenbahn|Tram|Stadtbahn|U-Bahn|S-Bahn)\s+/i, '').trim();
 const st = (l.stopSequence || []).slice(1, -1).map(s => { const p = efaPl(s, TZ_DE); return {name: p.name, lat: p.lat, lon: p.lon, tz: TZ_DE, track: p.track, t: s.departureTimeEstimated || s.departureTimePlanned || s.arrivalTimeEstimated || s.arrivalTimePlanned || ''}; }).filter(s => isFinite(s.lat));
 return {walk: false, mode, L: lineOf({mode, routeShortName: lab}), head: (tr.destination && tr.destination.name) || '', agency: (tr.operator && tr.operator.name) || '', url: '',
  from: f, to: t, dep, arr, sdep, sarr, rt: !!(o.departureTimeEstimated || l.isRealtimeControlled), dDep: Math.round((new Date(dep) - new Date(sdep)) / 60000), dArr: Math.round((new Date(arr) - new Date(sarr)) / 60000),
  dur: mins(dep, arr), dist: l.distance || 0, cancelled: (l.realtimeStatus || []).some(x => /CANCELLED/.test(x)), stops: st,
  pts: pts.length > 1 ? pts : [[f.lat, f.lon], ...st.map(s => [s.lat, s.lon]), [t.lat, t.lon]]};
}
const efaPlan = reg => async (from, to, iso) => {
 const p = partsIn(Date.parse(iso), TZ_DE), c = q => (+q.lon).toFixed(6) + ':' + (+q.lat).toFixed(6);
 const j = await getJSON(efaBase() + 'efa/' + reg + '?from=' + c(from) + '&to=' + c(to) + '&date=' + p.y + p.mo + p.d + '&time=' + p.h + p.mi, null, 15000);
 return (j.journeys || []).map(x => { try { const legs = (x.legs || []).map(efaLeg).filter(l => !l.walk || l.dur > 0), z = legs.length - 1; if (legs[0].walk) legs[0].from.name = ''; if (legs[z].walk) legs[z].to.name = ''; return itOf(withAccess(legs, from, to), reg); } catch (_) { return null; } }).filter(Boolean);
};

const PLAN = {ch: chPlan, no: noPlan, be: bePlan, lon: lonPlan};
for (const k in NAT_SRC) if (NAT_SRC[k].efa) PLAN[k] = efaPlan(k);
const CACHE = new Map();
/* spojení od národního zdroje (když oba body leží v jeho zemi); null = pro tuto trasu žádný není */
export const natPlan = (from, to, ymd, t) => natAt(from, to, pragueISO(ymd, t));
export async function natAt(from, to, iso) {
 const k = natRegion(from, to); if (!k) return null;
 const key = k + [from.lat, from.lon, to.lat, to.lon].map(v => (+v).toFixed(4)).join(',') + iso;
 if (CACHE.has(key) && Date.now() - CACHE.get(key).at < 60000) return CACHE.get(key).r;
 const its = (await PLAN[k](from, to, iso)).filter(it => it && it.legs.every(l => isFinite(l.from.lat) && isFinite(l.to.lat)));
 const r = {src: k, its}; CACHE.set(key, {at: Date.now(), r}); if (CACHE.size > 20) CACHE.delete(CACHE.keys().next().value);
 return r;
}
/* použitelné spojení: k nástupu a od výstupu se nejde déle než půl hodiny (vlakový zdroj neporadí s MHD) */
const usable = it => [0, it.legs.length - 1].every(k => { const l = it.legs[k]; return !l.walk || l.dur <= 30; });
const page = r => { const it = r.its, D0 = x => new Date(x.dep).getTime(); return {...r, nat: r.src, next: 'nat:' + (D0(it[it.length - 1]) + 60000), prev: 'nat:' + (D0(it[0]) - 75 * 60000)}; };
/* spojení mimo Česko: nejdřív oficiální zdroj země nebo dopravního svazu, Transitous jen když žádný není,
   nic nenašel nebo neodpovídá. cursor = pokračování (dřívější / další spoje) ze stejného zdroje. */
export async function natFirst(from, to, ymd, t, cursor) {
 const own = cursor ? /^nat:/.test(cursor) : !!natRegion(from, to);
 if (own) {
  const r = await natAt(from, to, cursor ? new Date(+cursor.slice(4)).toISOString() : pragueISO(ymd, t)).catch(() => null);
  const its = r ? r.its.filter(usable).sort((a, b) => new Date(a.dep) - new Date(b.dep)) : [];
  if (its.length) return page({src: r.src, its});
  if (cursor) return {its: [], next: null, prev: null};
 }
 return euPlan(from, to, ymd, t, cursor);
}
/* dřívější / pozdější spoj jedné jízdy ze stejného zdroje; null = tento zdroj ho nemá */
export async function natShift(it, li, dir) {
 const l = it.legs[li]; if (!it.src || !l || l.walk) return null;
 const t0 = new Date(l.dep).getTime(), r = await natAt(l.from, l.to, new Date(dir > 0 ? t0 + 60000 : t0 - 75 * 60000).toISOString()).catch(() => null);
 const c = (r ? r.its : []).filter(x => x.rides.length === 1).map(x => x.rides[0]).filter(x => MG.dist(x.from.lat, x.from.lon, l.from.lat, l.from.lon) < 450 && MG.dist(x.to.lat, x.to.lon, l.to.lat, l.to.lon) < 450)
  .filter(x => dir > 0 ? new Date(x.dep).getTime() > t0 + 30000 : new Date(x.dep).getTime() < t0 - 30000).sort((a, b) => new Date(a.dep) - new Date(b.dep));
 const n = dir > 0 ? c[0] : c[c.length - 1]; return n ? reIt(it, it.legs.map((x, i) => i === li ? n : x)) : null;
}
