/* Aplikace mhdGO pro Android (WebView s mostem window.MhdGoAndroid):
   - widgety na ploše: web jim předá odjezdy oblíbených linek, nejbližších zastávek a oblíbených tras
     na 30 hodin dopředu (podle jízdního řádu); widget si z nich sám vybírá ty, které ještě neodjely
   - upozornění na spojení: naplánují se jako oznámení systému (WebView neumí web push) */
import {MG, D, C, geo} from './core.js';
import {favLines, favConns, resolveLine, nearestOnLine, termDirs} from './screens/FavExtra.jsx';

const A = () => (typeof window !== 'undefined' && window.MhdGoAndroid) || null;
export const isApp = () => !!(A() && A().setWidgetData);

const nextYmd = y => { const d = new Date(y + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };
const col = c => /^#[0-9a-f]{6}$/i.test(c || '') ? c : '';

/* odjezdy ze zastávky g od teď na ~30 h (dnešek do půlnoci + zítřek), s absolutním časem (ms) */
function depsLong(g, keep, lim) {
 if (!D.st.has(g)) return [];
 const c = C.clk(), mid = MG.now().getTime() - c.m * 6e4, tom = nextYmd(c.ymd), out = [], seen = new Set();
 const parts = [[D.departures(g, {ymd: c.ymd, from: c.m, horizon: 1440 - c.m, limit: 600}), mid]];
 try { parts.push([D.departures(g, {ymd: tom, from: 0, horizon: Math.max(60, Math.min(1440, c.m + 360)), limit: 600}), mid + 864e5]); } catch (_) {}
 for (const [arr, base] of parts) for (const d of arr) {
  if (keep && !keep(d)) continue;
  const k = d.p.i + ':' + d.j + ':' + d.k + ':' + d.day; if (seen.has(k)) continue; seen.add(k);
  out.push({d, at: base + d.t * 6e4});
 }
 out.sort((a, b) => a.at - b.at);
 return out.slice(0, lim || 200);
}
const badge = L => ({n: D.lineText(L), bg: col(L.c), fg: col(L.tc), k: L.k || ''});

function linesData() {
 const ref = geo.me || C.refPt(), out = [];
 for (const f of favLines().slice(0, 8)) {
  const L = resolveLine(f); if (!L) continue;
  const nd = [nearestOnLine(L, 0, ref), nearestOnLine(L, 1, ref)], best = nd.filter(Boolean).sort((a, b) => a.d - b.d)[0];
  if (!best) continue;
  const sn = g => D.shortName(D.stName(g), L.city || ''), rows = [];
  for (const dir of termDirs(L, best.g, nd)) {
   const on = g => depsLong(g, d => d.L === L && (d.p.d ? 1 : 0) === dir, 80);
   let g = best.g, items = on(g);
   if (!items.length && nd[dir] && nd[dir].g !== best.g) { g = nd[dir].g; items = on(g); }
   if (!items.length) continue;
   rows.push({stop: sn(g), deps: items.map(x => ({t: x.at, h: D.shortName(D.headsign(x.d.p, x.d.j), L.city || '')}))});
  }
  if (rows.length) out.push({...badge(L), title: (L.k === 'vlak' ? 'Vlak ' : 'Linka ') + D.lineText(L), stop: sn(best.g), rows});
 }
 return out;
}

async function stopsData() {
 const me = geo.me; if (!me) return [];
 /* víc zastávek (widget se posouvá; hodinky si z nich vyberou ty nejbližší ke své poloze) */
 const near = await C.nearestStops(me.lat, me.lon, 12, 2000), out = [];
 for (const [dist, s] of near) {
  const items = depsLong(s.g, null, 120);
  /* živé zpoždění nejbližších odjezdů (v okamžiku synchronizace) – pro hodinky */
  const live = new Map(); try { for (const y of C.depItems(s.g, {limit: 25})) if (y.x && y.x.d != null) live.set(y.d.p.i + ':' + y.d.j + ':' + y.d.day, Math.round(y.x.d)); } catch (_) {}
  out.push({name: s.name, dist: Math.round(dist), lat: +s.lat.toFixed(5), lon: +s.lon.toFixed(5), deps: items.map(x => { const k = x.d.p.i + ':' + x.d.j + ':' + x.d.day, o = {...badge(x.d.L), h: D.shortName(D.headsign(x.d.p, x.d.j), x.d.L.city || ''), t: x.at}; if (live.has(k)) o.dl = live.get(k); return o; })});
 }
 return out;
}

async function tripsData() {
 const me = geo.me ? {kind: 'me', name: 'Moje poloha', lat: geo.me.lat, lon: geo.me.lon} : null, list = [];
 for (const f of C.favs()) if (f.label === 'Domů' || f.label === 'Práce') list.push({go: f.label === 'Domů' ? 'domu' : 'prace', id: '', name: f.label, from: me, to: {kind: 'fav', name: f.label, lat: f.lat, lon: f.lon, st: f.st}});
 for (const f of favConns()) if (f.to) list.push({go: 'trasa', id: f.id, name: f.to.name, sub: (f.from ? (f.from.kind === 'me' ? 'Odsud' : f.from.name) : 'Odsud') + ' → ' + f.to.name, from: f.from && f.from.kind !== 'me' ? f.from : me, to: f.to});
 const out = [], c = C.clk(), mid = MG.now().getTime() - c.m * 6e4;
 for (const x of list.slice(0, 6)) {
  const e = {go: x.go, id: x.id, name: x.name, sub: x.sub || ('Odsud → ' + x.to.name), conns: []};
  if (x.from && MG.dist(x.from.lat, x.from.lon, x.to.lat, x.to.lon) > 150) {
   try {
    const r = await C.planTrip(x.from, x.to, c.ymd, Math.ceil(c.m), 8, {budget: 3000});
    for (const cn of (r && !r.err && r.results) || []) {
     const {dep, arr, rides} = C.connTimes(r, cn), l0 = rides[0];
     const L0 = D.ln.get(l0.p.l) || {};
     e.conns.push({dep: mid + dep * 6e4, arr: mid + arr * 6e4, board: mid + C.legTimes(r, l0).dep * 6e4, from: D.shortName(D.stName(D.pl.get(l0.p.s[l0.bi]).st), L0.city || ''), lines: rides.map(l => badge(D.ln.get(l.p.l)))});
    }
    e.conns.sort((a, b) => a.board - b.board);
   } catch (err) { MG.err && MG.err('widget-trip', err); }
  }
  out.push(e);
 }
 return out;
}

let busy = false, last = 0, lastMe = null;
export async function syncWidgets(why) {
 if (!isApp() || busy) return; busy = true;
 try {
  const [stops, trips] = await Promise.all([stopsData(), tripsData()]);
  const data = {v: 1, at: Date.now(), lines: linesData(), stops, trips};
  A().setWidgetData(JSON.stringify(data)); last = Date.now(); lastMe = geo.me ? {lat: geo.me.lat, lon: geo.me.lon} : null;
 } catch (e) { MG.err && MG.err('widget-sync ' + (why || ''), e); }
 busy = false;
}

let started = false;
export function startWidgetSync() {
 if (started || !isApp()) return; started = true;
 let tm = null; const soon = (why, ms) => { clearTimeout(tm); tm = setTimeout(() => syncWidgets(why), ms || 1500); };
 soon('start', 3500);
 MG.on('favs', () => soon('favs'));
 MG.on('pack', () => { if (Date.now() - last > 60000) soon('pack', 4000); });
 MG.on('me', () => { const m = geo.me; if (m && (!lastMe || MG.dist(m.lat, m.lon, lastMe.lat, lastMe.lon) > 250)) soon('me', 2500); });
 setInterval(() => { if (!document.hidden) syncWidgets('tick'); }, 10 * 60000);
 addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - last > 3 * 60000) soon('resume', 800); });
 window.mhdgoWidgetSync = () => syncWidgets('native');
}

/* upozornění na spojení v aplikaci pro Android: časy oznámení se naplánují v systému (přesné budíky).
   Každé oznámení má čas události (systém ukazuje odpočet „za 4:32“ místo strnulého „za 5 min“)
   a čas, kdy samo zmizí – po odjezdu / výstupu už nezůstane viset. Se živým zpožděním se plán posune. */
export const nativeAlerts = () => !!(A() && A().alertSet);
const hmP = ms => new Intl.DateTimeFormat('cs-CZ', {timeZone: 'Europe/Prague', hour: 'numeric', minute: '2-digit'}).format(new Date(ms));
/* novější aplikace (od 2026.12.29) dostane celé spojení a text, budíky i zpoždění řeší sama; starší dostane hotové texty s časy */
export const nativeTrips = () => !!(A() && A().alertTrip);
export function nativeTripSet(a, delays, tx, srv) {
 A().alertTrip(a.id, JSON.stringify({lead: a.lead || 0, exit: !!a.exit, legs: a.legs, dl: delays, tx, srv}));
}
export const nativeDropped = () => { try { return A() && A().alertDropped ? JSON.parse(A().alertDropped()) : []; } catch (_) { return []; } };
export const nativeNotifOk = () => { try { return !A() || !A().notifOk || A().notifOk() !== 'no'; } catch (_) { return true; } };
export const nativeNotifAsk = () => { try { A() && A().notifAsk && A().notifAsk(); } catch (_) {} };
export function nativeAlertSet(a, alertText, delays) {
 const dl = delays || a.legs.map(() => null), out = [], now = Date.now(), sh = i => Math.max(0, Math.round(dl[i] || 0)) * 6e4;
 const add = (at, when, until, loud, leg, kind) => {
  if (!(at > now + 5000) || until < now || out.some(o => Math.abs(o.at - at) < 30000)) return;
  const T = (k, x) => (MG.t ? MG.t(k) : k).replace('{0}', x);
  const s = alertText(a, at + 1000, dl), d = dl[leg] != null ? Math.round(dl[leg]) : null, st = d == null ? '' : d <= 0 ? ' · ' + T('včas') : ' · ' + T('zpoždění {0} min', d);
  const title = T(kind === 'dep' ? (leg ? 'Přestup – odjezd {0}' : 'Odjezd {0}') : leg < a.legs.length - 1 ? 'Přestup {0}' : 'Výstup {0}', hmP(when)) + st;
  out.push({at, when, until, title, body: s.body, loud: !!loud});
 };
 const g0 = a.legs[0];
 add(g0.dep + sh(0) - (a.lead || 0) * 6e4, g0.dep + sh(0), g0.dep + sh(0) + 9e4, true, 0, 'dep');
 a.legs.forEach((g, i) => {
  const dep = g.dep + sh(i), arr = g.arr + sh(i);
  if (!g.cont && (i || a.lead > 2)) add(dep - 6e4, dep, dep + 9e4, true, i, 'dep');
  if (a.exit) add(arr - 2 * 6e4, arr, arr + 3 * 6e4, true, i, 'arr');
 });
 out.sort((x, y) => x.at - y.at);
 A().alertSet(a.id, JSON.stringify(out));
 return out.length;
}
/* přesné budíky (Android 12+): když je systém nepovolí, oznámení můžou chodit pozdě */
export const nativeExactOk = () => { try { return !A() || !A().exactAlarms || A().exactAlarms() !== 'no'; } catch (_) { return true; } };
/* úspora baterie: některé telefony (Xiaomi, Huawei, Samsung…) jinak budíky aplikace odkládají nebo ruší */
export const nativeBatteryOk = () => { try { return !A() || !A().batteryOk || A().batteryOk() !== 'no'; } catch (_) { return true; } };
export const nativeBatteryAsk = () => { try { A() && A().batteryAsk && A().batteryAsk(); } catch (_) {} };
export const nativeExactAsk = () => { try { A() && A().exactAlarmsAsk && A().exactAlarmsAsk(); } catch (_) {} };
/* token Firebase Cloud Messaging – aplikace pak dostává i oznámení ze serveru (každou minutu se živým zpožděním) */
export const nativeFcm = () => { try { return (A() && A().fcmToken && A().fcmToken()) || ''; } catch (_) { return ''; } };
export function nativeAlertCancel(id) { if (A() && A().alertCancel) A().alertCancel(id); }
