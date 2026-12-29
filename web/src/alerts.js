/* Upozornění na spojení (stejný princip jako v OpavaGO):
   • zvoneček u spojení → uživatel zvolí, kolik minut předem upozornit, a případně i na výstup,
   • worker pana Linky (Cloudflare, Cron každou minutu) posílá Web Push oznámení i při zavřené aplikaci
     a každou minutu je přepisuje: „za 8 min odjezd včas“ → „za 20 min příjezd včas“, včetně živého zpoždění,
   • když server nejde (nebo prohlížeč push neumí), posílá oznámení sama otevřená aplikace.
   Počítá se v celých minutách hodin (stejně jako ukazují hodiny), proto oznámení nejsou o minutu pozadu. */
import {MG, D, C, LV} from './core.js';
import {nativeAlerts, nativeAlertSet, nativeAlertCancel, nativeFcm, nativeTrips, nativeTripSet, nativeDropped} from './native.js';

const KEY = 'upozorneni';
const KIND = {metro: 'Metro', tram: 'Tram', trol: 'Trol', mhd: 'Bus', regio: 'Bus', mezi: 'Bus', vlak: 'Vlak', lan: 'Lanovka', lod: 'Loď'};
const W = () => { const u = MG.cfg.AI_WORKER || ''; return u && !u.endsWith('/') ? u + '/' : u; };
export const LEADS = [0, 2, 5, 10, 15, 20, 30];

/* ntfy (open source, https://ntfy.sh): oznámení přes aplikaci ntfy – přijdou i při zavřeném prohlížeči
   a aplikaci mhdGO, bez Firebase. Téma je náhodné tajné jméno uložené jen v tomto zařízení. */
const NTFY = 'https://ntfy.sh';
export const NTFY_APPS = {android: 'https://play.google.com/store/apps/details?id=io.heckel.ntfy', fdroid: 'https://f-droid.org/packages/io.heckel.ntfy/', ios: 'https://apps.apple.com/app/ntfy/id1625396347'};
export const ntfy = {
 url() { const t = MG.store.get('ntfy-topic', ''); return t ? NTFY + '/' + t : ''; },
 on() { return !!MG.store.get('ntfy-on', false) && !!this.url(); },
 appLink() { return 'ntfy://' + this.url().replace(/^https:\/\//, ''); },
 enable() {
  let t = MG.store.get('ntfy-topic', '');
  if (!t) { const a = new Uint8Array(20); crypto.getRandomValues(a); t = 'mhdgo-' + Array.from(a, b => 'abcdefghijkmnpqrstuvwxyz23456789'[b & 31]).join(''); MG.store.set('ntfy-topic', t); }
  MG.store.set('ntfy-on', true); MG.emit('alerts');
  ALERTS.active().forEach(a => ALERTS.sync(a).catch(() => {}));
 },
 disable() {
  const u = this.url(); MG.store.set('ntfy-on', false); MG.emit('alerts');
  if (u && W()) ALERTS.active().forEach(a => post('push/zrusit', {endpoint: 'ntfy:' + u, id: a.id}).catch(() => {}));
 },
 async test() { if (!W()) throw new Error('Chybí adresa serveru oznámení (Více → Nastavení).'); await post('push/test', {sub: {ntfy: this.url()}, dark: sysDark(), tx: txOf()}); },
};

/* minuty od půlnoci daného dne (Praha) → čas v ms */
const offCache = new Map();
const pragueOff = (ms) => { /* o kolik minut je Praha napřed před UTC */
 const k = Math.floor(ms / 36e5); if (offCache.has(k)) return offCache.get(k);
 const o = {}; new Intl.DateTimeFormat('en-US', {timeZone: 'Europe/Prague', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'}).formatToParts(new Date(ms)).forEach(x => { o[x.type] = x.value; });
 const v = Math.round((Date.UTC(+o.year, +o.month - 1, +o.day, +o.hour % 24, +o.minute) - Math.floor(ms / 6e4) * 6e4) / 6e4);
 offCache.set(k, v); return v;
};
export const msOf = (ymd, min) => { const [y, m, d] = ymd.split('-').map(Number), g = Date.UTC(y, m - 1, d) + Math.round(min * 60) * 1000; return g - pragueOff(g - 2 * 36e5) * 6e4; };
const HMF = new Map();
/* čas v pásmu zastávky (spojení mimo ČR), jinak pražský */
const hmOf = (ms, tz) => { const k = tz || 'Europe/Prague'; if (!HMF.has(k)) { try { HMF.set(k, new Intl.DateTimeFormat('cs-CZ', {timeZone: k, hour: 'numeric', minute: '2-digit'})); } catch (_) { HMF.set(k, HMF.get('Europe/Prague') || new Intl.DateTimeFormat('cs-CZ', {timeZone: 'Europe/Prague', hour: 'numeric', minute: '2-digit'})); } } return HMF.get(k).format(new Date(ms)); };

/* stabilní id spojení (stejné spoje ve stejný den = stejné upozornění) */
export const alertId = (R, c) => hashId(R.ymd + '|' + c.legs.filter(l => !l.walk).map(l => l.p.i + ':' + l.j + ':' + l.day + ':' + l.bi + ':' + l.ai).join('|'));
/* spojení mimo ČR (Transitous a národní zdroje) */
export const euAlertId = it => hashId('eu|' + it.rides.map(l => (l.L ? l.L.n : '') + '@' + (l.sdep || l.dep) + '@' + l.from.name + '@' + l.to.name).join('|'));
export const euLegs = it => it.rides.map(l => ({kind: KIND[l.L.k] || 'Bus', line: l.L.lab || l.L.n, c: l.L.c || '', tc: l.L.tc || '', from: l.from.name || '', to: l.to.name || '', head: l.head || '',
 dep: new Date(l.sdep || l.dep).getTime(), arr: new Date(l.sarr || l.arr).getTime(), d0: l.rt ? Math.max(0, l.dDep || 0) : null, tz: l.from.tz || undefined, pts: []}));
function hashId(s) {
 let h1 = 0x811c9dc5, h2 = 0x1b873593;
 for (let i = 0; i < s.length; i++) { const ch = s.charCodeAt(i); h1 = Math.imul(h1 ^ ch, 16777619); h2 = Math.imul(h2 ^ ch, 2246822519); }
 return 'c' + (h1 >>> 0).toString(36) + (h2 >>> 0).toString(36);
};

/* jízdy spojení ve tvaru, který čte server (časy v ms, klíče pro živé zpoždění, body trasy s minutami od odjezdu) */
export const buildLegs = (R, c) => c.legs.filter(l => !l.walk).map((l, i, rs) => {
 const L = D.ln.get(l.p.l) || {}, t = C.legTimes(R, l), p = l.p, prof = l.prof, head = D.headsign(p, l.j);
 const pts = [];
 for (let k = l.bi; k <= l.ai; k++) { const pl = D.pl.get(p.s[k]); if (pl) pts.push([+pl.lat.toFixed(5), +pl.lon.toFixed(5), p.arr[prof][k] - p.dep[prof][l.bi]]); }
 const step = Math.ceil(pts.length / 80), pp = pts.filter((_, i) => i % step === 0 || i === pts.length - 1);
 const train = L.k === 'vlak', num = p.n ? p.n[l.j] : '';
 return {
  kind: KIND[L.k] || 'Bus', line: train ? D.trainLabel(L, num) : D.lineText(L), c: L.c || '', tc: L.tc || '',
  from: D.stName(D.pl.get(p.s[l.bi]).st), to: D.stName(D.pl.get(p.s[l.ai]).st), head,
  dep: msOf(R.ymd, t.dep), arr: msOf(R.ymd, t.arr),
  lv: {n: train && num ? String(num) : '', cis: (L.cis || []).map(String), spoj: p.c ? +p.c[l.j] || 0 : 0, line: String(L.n || ''), sys: L.sys || '', city: L.city || '', head, odis: /ODIS/.test(L.sys || '')},
  pts: pp,
  /* vůz sem pokračuje z předchozí jízdy (návaznost z jízdního řádu) – cestující zůstává sedět */
  cont: i > 0 && (C.xferOf(rs[i - 1], l) || {}).t === 4 ? 1 : undefined
 };
});

/* ---------- texty oznámení (stejné jako na serveru) ----------
   šablony v češtině se překládají do jazyka aplikace (MG.t); server dostane překlady v poli tx */
export const TXK = ['za {0} min odjezd', 'teď odjezd', 'za {0} min příjezd', 'teď příjezd', 'za {0} min přestup', 'teď přestup', 'za {0} min pokračuje jako {1}', 'teď pokračuje jako {1}',
 'včas', 'zpoždění {0} min', 'příjezd do cíle', 'pak {0}', 'Vlak', 'Lanovka', 'Loď', 'Oznámení mhdGO fungují', 'Upozornění na odjezd přijde i po zavření aplikace.'];
export const txOf = () => { if (!MG.t || !MG.lang || MG.lang === 'cs') return undefined; const o = {}; for (const k of TXK) { const v = MG.t(k); if (v && v !== k) o[k] = v; } return o; };
const T = (k, ...a) => (MG.t ? MG.t(k) : k).replace(/\{(\d+)\}/g, (x, n) => a[n] != null ? a[n] : x);
const minOf = ms => Math.floor(ms / 60000);
const stavTxt = d => d == null ? '' : d <= 0 ? T('včas') : T('zpoždění {0} min', d);
const nativeDl = new Map(), retry = new Map();
/* texty, které aplikace pro Android skládá navíc (tlačítko v oznámení, pevné časy) */
const TXN = ['Vypnout upozornění', 'Odjezd {0}', 'Přestup – odjezd {0}', 'Výstup {0}', 'Přestup {0}'];
const txNative = () => { const o = txOf(); if (!o) return undefined; for (const k of TXN) o[k] = MG.t(k); return o; };
const toNative = (a, dl) => nativeTrips() ? nativeTripSet(a, dl, txNative(), W()) : nativeAlertSet(a, alertText, dl);
const zaT = (m, ph, x) => T((m <= 0 ? 'teď ' : 'za {0} min ') + ph, m, x);
const tm = (ms, d, tz) => hmOf(ms, tz) + (d > 0 ? ' (+' + d + ')' : '');
/* u přestupního spojení: aktuální jízda a za ní ta další, každá s vlastními časy
   „Bus 243 / 10:57 Opava, Nemocnice → 11:02 Opava, Východní nádraží / pak 201 / 11:04 … → 11:06 …“ */
const legLine = (g, dd) => tm(g.dep, dd, g.tz) + ' ' + g.from + ' → ' + tm(g.arr, dd, g.tz) + ' ' + g.to;
const kindT = k => k ? T(k) : '';
const lowK = k => { const v = kindT(k); return v === k ? v.toLowerCase() : v; };   /* česky malým písmenem, v překladu jak je (Zug) */
const nextLab = (g, nx) => (nx.kind !== g.kind ? lowK(nx.kind) + ' ' : '') + nx.line;
export function alertText(a, now, delays) {
 const L = a.legs, d = i => delays[i] == null ? null : Math.round(delays[i]), pos = x => Math.max(0, x || 0), nowM = minOf(now);
 const multi = L.length > 1;
 const trip = i => { const g = L[i], nx = L[i + 1]; return kindT(g.kind) + ' ' + g.line + '\n' + legLine(g, pos(d(i))) + (nx ? '\n' + T('pak {0}', nextLab(g, nx)) + '\n' + legLine(nx, pos(d(i + 1))) : ''); };
 for (let i = 0; i < L.length; i++) {
  const g = L[i], di = d(i), depM = minOf(g.dep) + pos(di), arrM = minOf(g.arr) + pos(di);
  const head = kindT(g.kind) + ' ' + g.line;
  if (nowM <= depM && !g.cont) {
   const m = depM - nowM;
   return {phase: i ? 'prestup-odjezd' : 'odjezd', leg: i, m, title: zaT(m, 'odjezd') + (stavTxt(di) ? ' ' + stavTxt(di) : ''), body: multi ? trip(i) : head + '\n' + tm(g.dep, pos(di), g.tz) + ' ' + g.from + '\n' + tm(g.arr, pos(di), g.tz) + ' ' + g.to};
  }
  if (nowM < arrM) {
   const m = arrM - nowM, nx = L[i + 1];
   return {phase: nx ? 'jizda-prestup' : 'jizda', leg: i, m, title: (nx ? (nx.cont ? zaT(m, 'pokračuje jako {1}', nextLab(g, nx)) : zaT(m, 'přestup')) : zaT(m, 'příjezd')) + (stavTxt(di) ? ' ' + stavTxt(di) : ''), body: multi ? trip(i) : '→ ' + tm(g.arr, pos(di), g.tz) + ' ' + g.to};
  }
 }
 const g = L[L.length - 1];
 return {phase: 'cil', leg: L.length - 1, m: 0, title: T('příjezd do cíle'), body: g.to};
}

/* živé zpoždění jízdy z dat v aplikaci (vlaky podle čísla, autobusy podle linky a spoje, jinak nejbližší vůz linky) */
const fold = s => MG.fold ? MG.fold(s || '') : String(s || '').toLowerCase();
export function liveDelay(g) {
 const lv = g.lv; if (!lv || !LV.on) return null;
 if (lv.n) { const t = LV.trains.get(lv.n); return t && t.delay != null ? +t.delay : null; }
 const V = LV.allBus ? LV.allBus() : [];
 for (const v of V) if (lv.spoj && v.spoj && +v.spoj === lv.spoj && ((v.cis && lv.cis.includes(String(v.cis))) || (v.src === 'PID' && String(v.line) === lv.line) || (v.city && lv.city && v.city === lv.city && String(v.line) === lv.line))) return v.delay == null ? null : +v.delay;
 const now = Date.now(), dm = (now - g.dep) / 6e4, pts = g.pts || [];
 if (!pts.length || dm < -3 || now > g.arr + 30 * 6e4) return null;
 let best = null, bd = 1e9; const hf = fold(lv.head || g.head).split(' ').pop();
 for (const v of V) {
  if (String(v.line) !== lv.line || (v.cis && v.spoj) || v.delay == null) continue;
  const m = dm - Math.max(-5, +v.delay); let q = pts[0];
  for (let k = 1; k < pts.length; k++) { if (pts[k][2] >= m) { const a = pts[k - 1], b = pts[k], f = b[2] > a[2] ? Math.min(1, Math.max(0, (m - a[2]) / (b[2] - a[2]))) : 0; q = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]; break; } q = pts[k]; }
  const ok = !hf || fold(v.head).includes(hf), dd = MG.dist(v.lat, v.lon, q[0], q[1]) * (ok ? 1 : 4);
  if (dd < bd) { bd = dd; best = v; }
 }
 return best && bd < 2500 ? +best.delay : null;
}

/* ---------- Web Push ---------- */
const b64u = s => { const p = '='.repeat((4 - s.length % 4) % 4), b = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(b, c => c.charCodeAt(0)); };
const sysDark = () => { try { return matchMedia('(prefers-color-scheme: dark)').matches; } catch (_) { return false; } };
let swWhy = '';
const swReg = async () => {
 if (!('serviceWorker' in navigator)) { swWhy = 'Tento prohlížeč neumí oznámení na pozadí.'; return null; }
 if (!/^https?:$/.test(location.protocol)) { swWhy = 'Aplikace je otevřená ze souboru – oznámení na pozadí fungují jen z webové adresy.'; return null; }
 let r = await navigator.serviceWorker.getRegistration().catch(() => null);
 if (!r) {                                                           /* ještě neregistrovaný – zkusit hned */
  try { r = await navigator.serviceWorker.register('sw.js'); }
  catch (e) { swWhy = 'Na webu chybí soubor sw.js vedle index.html (nebo ho server neposílá).'; return null; }
 }
 const ok = await Promise.race([navigator.serviceWorker.ready, new Promise(res => setTimeout(() => res(null), 12000))]);
 if (!ok) swWhy = 'Service worker se nespustil – zkuste stránku obnovit.';
 return ok;
};
/* odběr Web Push; při chybě vyhodí srozumitelný důvod */
async function pushSub() {
 const reg = await swReg();
 if (!reg) throw new Error(swWhy || 'Service worker není k dispozici.');
 if (!reg.pushManager) throw new Error('Tento prohlížeč neumí push oznámení.');
 if (!W()) throw new Error('Chybí adresa serveru oznámení (Více → Nastavení).');
 if ('Notification' in window && Notification.permission !== 'granted') throw new Error('Oznámení nejsou povolená – povolte je u tohoto webu.');
 let k = null;
 try { const r = await fetch(W() + 'push/klic', {cache: 'no-store'}); k = r.ok ? await r.json() : null; if (!r.ok) throw new Error('HTTP ' + r.status); }
 catch (e) { throw new Error('Server oznámení neodpovídá (' + String(e.message || e).slice(0, 60) + ').'); }
 if (!k || !k.klic) throw new Error('Server oznámení nemá klíč – zkontrolujte vazbu databáze DB u workeru.');
 let s = await reg.pushManager.getSubscription();
 const same = s && s.options && s.options.applicationServerKey && b64e(s.options.applicationServerKey) === k.klic.replace(/=+$/, '');
 if (s && !same && MG.store.get('push-klic', '') !== k.klic) { try { await s.unsubscribe(); } catch (_) {} s = null; }
 if (!s) {
  try { s = await reg.pushManager.subscribe({userVisibleOnly: true, applicationServerKey: b64u(k.klic)}); }
  catch (e) {
   /* starý odběr s jiným klíčem → zrušit a zkusit znovu */
   const old = await reg.pushManager.getSubscription().catch(() => null);
   if (old) { try { await old.unsubscribe(); s = await reg.pushManager.subscribe({userVisibleOnly: true, applicationServerKey: b64u(k.klic)}); } catch (_) {} }
   if (!s) throw new Error('Prohlížeč odmítl přihlásit oznámení (' + String(e.message || e.name || e).slice(0, 90) + ').');
  }
 }
 MG.store.set('push-klic', k.klic);
 return s.toJSON();
}
const b64e = buf => { const a = new Uint8Array(buf); let s = ''; for (const c of a) s += String.fromCharCode(c); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
async function post(path, body) {
 const r = await fetch(W() + path, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(body)});
 const j = await r.json().catch(() => ({}));
 if (!r.ok) throw new Error(j.error || j.chyba || ('HTTP ' + r.status));
 return j;
}

/* ---------- oznámení přímo z aplikace (záloha) ---------- */
async function showLocal(a, s, loud) {
 const opt = {body: s.body, tag: 'mhdgo-' + a.id, silent: !loud, renotify: !!loud, icon: sysDark() ? 'icons/notif-s-white.png' : 'icons/notif-s-black.png', badge: 'icons/badge-s.png', data: {id: a.id}, timestamp: Date.now()};
 try {
  const reg = await swReg();
  if (reg && reg.showNotification) { await reg.showNotification(s.title, opt); return; }
  if ('Notification' in window && Notification.permission === 'granted') new Notification(s.title, opt);
 } catch (e) { MG.err && MG.err('notif', e); }
}

export const ALERTS = {
 supported: () => 'Notification' in window || nativeAlerts(),
 pushOk: () => 'serviceWorker' in navigator && 'PushManager' in window,
 list: () => MG.store.get(KEY, []) || [],
 save(L) { MG.store.set(KEY, L); MG.emit('alerts'); },
 active() { const now = Date.now(); return this.list().filter(a => a.legs && a.legs.length && a.legs[a.legs.length - 1].arr + 5 * 6e4 > now); },
 get(id) { return this.list().find(a => a.id === id) || null; },
 delays(a) { return a.legs.map(g => g.lv ? liveDelay(g) : g.d0 != null ? g.d0 : null); },
 state(a, now) { return alertText(a, now || Date.now(), this.delays(a)); },

 /* zapnout upozornění na spojení c z výsledků R */
 async set(R, c, opt) {
  if ('Notification' in window && Notification.permission === 'default') { try { await Notification.requestPermission(); } catch (_) {} }
  if ('Notification' in window && Notification.permission === 'denied') throw new Error('Oznámení jsou v prohlížeči zakázaná. Povolte je v nastavení webu.');
  return this.put(alertId(R, c), buildLegs(R, c), R.from && R.from.name, R.to && R.to.name, opt);
 },
 /* spojení mimo ČR z Transitous nebo národního zdroje */
 async setEu(it, from, to, opt) {
  if ('Notification' in window && Notification.permission === 'default') { try { await Notification.requestPermission(); } catch (_) {} }
  if ('Notification' in window && Notification.permission === 'denied') throw new Error('Oznámení jsou v prohlížeči zakázaná. Povolte je v nastavení webu.');
  return this.put(euAlertId(it), euLegs(it), from && from.name, to && to.name, opt);
 },
 async put(id, legs, from, to, opt) {
  const old = this.get(id);
  const a = {id, lead: opt.lead, exit: !!opt.exit, legs, from, to, created: old ? old.created : Date.now(), f: old ? old.f || {} : {}, srv: false};
  this.save([a, ...this.list().filter(x => x.id !== id)].slice(0, 20));
  await this.sync(a);
  return this.get(id);
 },
 async sync(a) {
  let srv = false, why = '';
  /* aplikace pro Android: oznámení naplánuje systém (přijdou i při zavřené aplikaci) */
  if (nativeAlerts()) {
   try { toNative(a, this.delays(a)); srv = true; } catch (e) { why = String(e.message || e); }
   /* + přes Firebase ze serveru: text se každou minutu obnoví se živým zpožděním (budíky v telefonu zůstávají jako záloha) */
   let fcm = false; const tok = nativeFcm();
   if (tok && W()) { try { await post('push/cesta', {sub: {fcm: tok}, id: a.id, lead: a.lead, exit: a.exit, dark: sysDark(), legs: a.legs, dl: this.delays(a), tx: txOf()}); fcm = true; } catch (e) { MG.err && MG.err('fcm', e); } }
   const nt = await this.syncNtfy(a);
   const L = this.list(), x = L.find(y => y.id === a.id); if (x) { x.srv = srv; x.fcm = fcm ? tok : ''; x.ntfy = nt; x.why = why; this.save(L); } return srv;
  }
  try {
   if (!this.pushOk()) throw new Error('Tento prohlížeč neumí push oznámení.');
   const sub = await pushSub();
   await post('push/cesta', {sub, id: a.id, lead: a.lead, exit: a.exit, dark: sysDark(), legs: a.legs, dl: this.delays(a), tx: txOf()}); srv = true;
  } catch (e) { why = String(e.message || e); MG.err && MG.err('push', e); }
  const nt = await this.syncNtfy(a);
  if (nt && !srv) { srv = true; why = ''; }
  const L = this.list(), x = L.find(y => y.id === a.id); if (x) { x.srv = srv; x.ntfy = nt; x.why = why; this.save(L); }
  return srv;
 },
 /* + přes ntfy (hlasitá oznámení: odjezd, přestup, výstup) */
 async syncNtfy(a) {
  if (!ntfy.on() || !W()) return false;
  try { await post('push/cesta', {sub: {ntfy: ntfy.url()}, id: a.id, lead: a.lead, exit: a.exit, dark: sysDark(), legs: a.legs, dl: this.delays(a), tx: txOf()}); return true; }
  catch (e) { MG.err && MG.err('ntfy', e); return false; }
 },
 async remove(id) {
  this.save(this.list().filter(a => a.id !== id));
  try { nativeAlertCancel(id); } catch (_) {}
  try { const tok = nativeFcm(); if (tok && W()) await post('push/zrusit', {endpoint: 'fcm:' + tok, id}); } catch (_) {}
  try { if (ntfy.url() && W()) await post('push/zrusit', {endpoint: 'ntfy:' + ntfy.url(), id}); } catch (_) {}
  try { const reg = await swReg(); const s = reg && reg.pushManager && await reg.pushManager.getSubscription(); if (s) await post('push/zrusit', {endpoint: s.endpoint, id}); } catch (_) {}
  try { const reg = await swReg(); const ns = reg ? await reg.getNotifications({tag: 'mhdgo-' + id}) : []; ns.forEach(n => n.close()); } catch (_) {}
 },
 async test() {
  if (nativeAlerts() && window.MhdGoAndroid.alertTest) { const N = window.MhdGoAndroid, t = T('Oznámení mhdGO fungují'); N.alertTest(t, T('Takhle vypadá upozornění na odjezd.'));
   if (N.alertTestLater) { N.alertTestLater(t, T('Upozornění na odjezd přijde i po zavření aplikace.')); return {k: 'later'}; } return {k: 'push'}; }
  if ('Notification' in window && Notification.permission === 'default') await Notification.requestPermission();
  let why = '';
  try {
   if (!this.pushOk()) throw new Error('Tento prohlížeč neumí push oznámení.');
   const sub = await pushSub(); await post('push/test', {sub, dark: sysDark(), tx: txOf()}); return {k: 'push'};
  } catch (e) { why = String(e.message || e); MG.err && MG.err('push', e); }
  await showLocal({id: 'test'}, {title: T('Oznámení mhdGO fungují'), body: T('Takhle vypadá upozornění na odjezd.')}, true);
  return {k: 'local', why};
 },

 /* smyčka v otevřené aplikaci: úklid, opakované odeslání na server, záložní oznámení */
 start() {
  if (this._t) return;
  const tick = async () => {
   const now = Date.now(), L = this.list(), keep = L.filter(a => a.legs && a.legs.length && a.legs[a.legs.length - 1].arr + 10 * 6e4 > now);
   if (keep.length !== L.length) this.save(keep);
   const gone = nativeDropped(); if (gone.length) { for (const id of gone) await this.remove(id); return; }   /* vypnuto tlačítkem v oznámení */
   for (const a of keep) {
    /* aplikace pro Android: při změně živého zpoždění přeplánovat systémová oznámení */
    if (nativeAlerts()) {
     const k = JSON.stringify(this.delays(a)); if (nativeDl.get(a.id) !== k) { nativeDl.set(a.id, k); try { toNative(a, this.delays(a)); } catch (_) {} }
     /* token Firebase se objevil až po zapnutí nebo se změnil → přihlásit znovu */
     const tok = nativeFcm(), was = retry.get(a.id) || 0;
     if (tok && a.fcm !== tok && now - was > 5 * 6e4) { retry.set(a.id, now); await this.sync(a); }
     continue;
    }
    if (!a.srv && (!a._retry || now - a._retry > 5 * 6e4)) { a._retry = now; if (await this.sync(a)) continue; }
    if (a.srv || !('Notification' in window) || Notification.permission !== 'granted') continue;
    const s = this.state(a, now), f = a.f || (a.f = {}), g0 = a.legs[0];
    if (s.phase === 'odjezd' && s.m > a.lead) continue;
    const key = s.phase + s.leg + ':' + s.m + s.title;
    if (f.last === key) continue;
    let loud = false;
    if (s.phase === 'odjezd' && !f.lead) { f.lead = 1; loud = true; }
    else if ((s.phase === 'odjezd' || s.phase === 'prestup-odjezd') && s.m <= 1 && !f['j' + s.leg] && (a.lead > 2 || s.leg)) { f['j' + s.leg] = 1; loud = true; }
    else if (a.exit && (s.phase === 'jizda' || s.phase === 'jizda-prestup') && s.m <= 2 && !f['v' + s.leg]) { f['v' + s.leg] = 1; loud = true; }
    else if (s.phase === 'cil') { if (f.cil) continue; f.cil = 1; loud = a.exit; }
    f.last = key;
    await showLocal(a, s, loud);
    const L2 = this.list(), x = L2.find(y => y.id === a.id); if (x) { x.f = f; this.save(L2); }
    void g0;
   }
   MG.emit('alerts-tick');
  };
  /* tik na začátku každé minuty (+1 s), aby se text měnil se změnou minuty na hodinách */
  const loop = () => { tick().catch(() => {}); this._t = setTimeout(loop, 60000 - Date.now() % 60000 + 1000); };
  this._t = setTimeout(loop, 1500);
  addEventListener('visibilitychange', () => { if (!document.hidden) tick().catch(() => {}); });
 }
};
MG.alerts = ALERTS;
