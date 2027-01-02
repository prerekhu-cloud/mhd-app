/* mhdGO 2 – společné jádro (stejné moduly jako mapová verze a verze bez mapy):
   jízdní řády celé ČR, hledání spojení (RAPTOR), živé polohy a zpoždění, počasí, AI rádce. */
import '../../app/js/util.js';
import '../../app/js/krovak.js';
import '../../app/js/data.js';
import '../../app/js/live.js';
import '../../app/js/raptor.js';
import '../../app/js/assist.js';
import '../../app/js/lite-ai.js';

export const MG = window.MG;
export const D = MG.D, C = MG.core, LV = MG.live, AI = MG.ai;
MG.app = MG.app || {}; /* sdílené moduly čtou MG.app.hideTrains apod. */
MG.off = (n, f) => { if (MG.events[n]) MG.events[n] = MG.events[n].filter(x => x !== f); };
export const h = MG.h;

/* ---------- poloha uživatele ---------- */
export const geo = {me: null, perm: 'prompt', watching: false};
const setMe = (p) => { const c = p.coords; geo.me = {lat: c.latitude, lon: c.longitude, acc: c.accuracy, t: Date.now()}; geo.perm = 'granted'; MG.emit('me', geo.me); };
geo.locate = () => new Promise(res => {
 if (!navigator.geolocation) return res(null);
 /* pojistka: některé WebView odpověď nepošlou vůbec (ani po limitu) – hledání pak nesmí čekat donekonečna */
 let done = false; const fin = v => { if (!done) { done = true; clearTimeout(t); res(v); } }, t = setTimeout(() => fin(geo.me), 15000);
 navigator.geolocation.getCurrentPosition(p => { setMe(p); geo.watch(); fin(geo.me); }, e => { if (e.code === 1) geo.perm = 'denied'; MG.emit('me', geo.me); fin(null); }, {enableHighAccuracy: true, timeout: 12000, maximumAge: 30000});
});
geo.watch = () => { if (geo.watching || !navigator.geolocation) return; geo.watching = true; try { navigator.geolocation.watchPosition(p => { const had = geo.me; setMe(p); }, () => {}, {enableHighAccuracy: true, maximumAge: 10000}); } catch (_) {} };
C.me = () => geo.me;
C.locate = () => geo.locate();

/* ---------- kontext pro rádce a živá data ---------- */
export const ctx = {stop: null, conn: null, focus: []};
C.ctx = () => ({stop: ctx.stop, conn: ctx.conn, center: ctx.focus[0] ? {lat: ctx.focus[0][0], lon: ctx.focus[0][1]} : null});
C.wxPlace = () => (geo.me ? {name: 'Moje poloha', lat: geo.me.lat, lon: geo.me.lon} : {name: 'Praha', lat: 50.0875, lon: 14.4213});
/* oblast, pro kterou se stahují živé polohy: okolí polohy, otevřené zastávky, spojení, mapy */
MG.liveBounds = (pad) => {
 const pts = [...ctx.focus]; if (geo.me) pts.push([geo.me.lat, geo.me.lon]);
 if (ctx.mapBounds) return ctx.mapBounds;
 if (!pts.length) return null;
 let s = 90, w = 180, n = -90, e = -180;
 for (const [la, lo] of pts) { s = Math.min(s, la); n = Math.max(n, la); w = Math.min(w, lo); e = Math.max(e, lo); }
 const py = .2 + (n - s) * (pad || 0), px = .3 + (e - w) * (pad || 0);
 return [s - py, w - px, n + py, e + px];
};
export const setFocus = (pts) => { ctx.focus = (pts || []).filter(p => p && isFinite(p[0])).slice(0, 40); };

/* ---------- service worker hned při startu: aplikace a jízdní řády z mezipaměti zařízení (další spuštění bez stahování) ---------- */
function swStart() {
 try {
  if (!('serviceWorker' in navigator) || !/^https?:$/.test(location.protocol) || /claude\.ai|claudeusercontent/.test(location.host)) return;
  const go = () => navigator.serviceWorker.register('sw.js').catch(() => {});
  if ('requestIdleCallback' in window) requestIdleCallback(go, {timeout: 4000}); else setTimeout(go, 1500);
 } catch (_) {}
}

/* ---------- start: kalendáře, hranice, jízdní řády celé ČR ---------- */
let bootP = null;
export const boot = (onStage) => bootP || (bootP = (async () => {
 onStage && onStage('Načítám kalendáře…', .1);
 /* jízdní řády celé ČR se začnou stahovat hned (podle naposledy známé verze dat), souběžně s kalendáři –
    nečeká se na core.json; když mezitím vyšla nová data, stáhnou se nová */
 const v0 = MG.store.get('data-v', '');
 const pre = v0 ? MG.fetchJSON('cz.json?v=' + v0, {keep: true}).catch(() => null) : null;
 await Promise.all([D.loadCore(), D.loadGeo()]);
 const v1 = (D.core && D.core.d0) || '';
 onStage && onStage('Načítám jízdní řády celé ČR…', .35);
 /* aplikace se ukáže hned (lišty a načítací karty), jízdní řády se dozpracují za chvíli – nechat prohlížeč vykreslit */
 await new Promise(r => { let ok = false; const go = () => { if (!ok) { ok = true; r(); } }; requestAnimationFrame(() => setTimeout(go, 0)); setTimeout(go, 120); });
 await D.loadAll(pre && v0 === v1 ? pre.then(pk => pk || MG.fetchJSON('cz.json?v=' + v1, {keep: true})) : null);
 if (v1) MG.store.set('data-v', v1);
 swStart();
 onStage && onStage('Hotovo', 1);
 D.loadIdx().catch(() => {});
 /* hledání spojení připravit předem ve volné chvíli (síť, návaznosti, spoje dne) – po kouscích, aplikace nezamrzne */
 const warm = () => { D.loadNav().catch(() => {}); D.loadPlat().catch(e => MG.err('plat', e)); MG.raptor.warm().catch(e => MG.err('warm', e)); };
 if ('requestIdleCallback' in window) requestIdleCallback(warm, {timeout: 4000}); else setTimeout(warm, 2000);
 /* živé polohy a zpoždění jsou v mhdGO 2 vždy zapnuté */
 LV.on = true; MG.store.set('live', true);
 LV.start();
 /* worker pana Linky: stav rádce a případně Mapbox token (proměnná MAPBOX_TOKEN na workeru) */
 setTimeout(() => { try { AI.workerStatus(); } catch (_) {} }, 1500);
 return true;
})());

/* ---------- pomocné funkce pro zobrazení ---------- */
export const KIND_CZ = {metro: 'metro', tram: 'tramvaj', trol: 'trolejbus', mhd: 'autobus MHD', regio: 'autobus', mezi: 'dálkový autobus', vlak: 'vlak', lan: 'lanovka', lod: 'přívoz'};
export const KIND_IC = {metro: 'fa-train-subway', tram: 'fa-train-tram', trol: 'fa-bus', mhd: 'fa-bus', regio: 'fa-bus-simple', mezi: 'fa-route', vlak: 'fa-train', lan: 'fa-cable-car', lod: 'fa-ferry'};
export const lineLabel = (L, p, j) => L ? (L.k === 'vlak' ? D.trainLabel(L, p && p.n && p.n[j]) : D.lineText(L)) : '?';
export const stIcon = () => 'fa-location-dot'; /* zastávka = vždy špendlík */
export const hm = t => MG.hm2(t);
export const fmtDist = d => MG.fmtDist(d);
export const walkMin = d => Math.max(1, Math.ceil(d * 1.3 / 66)); /* vzdušnou čarou × 1,3, chůze 1,1 m/s */
export const czN = (n, a, b, c) => n === 1 ? a : n >= 2 && n <= 4 ? b : c;
export const fmtDur = m => C.fmtDur(m);
export const clk = () => C.clk();
export const shortName = (n, city) => D.shortName(n, city || '');

/* Mapbox token (jako v OpavaGO): vložený při sestavení, uložený v Nastavení, z adresy #mapbox=… nebo z workeru pana Linky */
export const mbToken = () => { const t = MG.cfg.MAPBOX || ''; return /^pk\./.test(t) ? t : ''; };
