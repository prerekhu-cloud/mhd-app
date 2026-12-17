/* Offline režim – podobně jako offline mapy: uživatel si v Nastavení stáhne data pro vybrané oblasti.
   Základ = jízdní řády celé ČR (odjezdy ze zastávek a hledání spojení), oblast (okres) = adresy s čísly domů
   a místní rejstřík institucí a ulic. Soubory jdou do mezipaměti prohlížeče (Cache Storage „mhdgo-offline-v1“),
   service worker (sw.js) je bez připojení vrací místo sítě. Bez internetu tedy funguje vše podle jízdního řádu,
   jen bez živého zpoždění a poloh vozidel; mapové podklady (Mapbox) offline nejsou.
   Seznam souborů a velikostí: data/offline.json (pipeline/offline.py). Při novějších datech se stažené samo obnoví. */
import {MG, D, C, geo} from './core.js';

export const OFF_CACHE = 'mhdgo-offline-v1';
const KEY = 'offline';
const EMPTY = {on: false, areas: [], got: {}, base: null, auto: true};
export const offState = () => Object.assign({}, EMPTY, MG.store.get(KEY, null) || {});
const save = s => { MG.store.set(KEY, s); MG.emit('offline'); };
export const offSupported = () => typeof caches !== 'undefined' && typeof navigator !== 'undefined' && 'serviceWorker' in navigator && /^https?:$/.test(location.protocol);
export const isOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false;

let man = null;
export async function manifest(force) {
 if (man && !force) return man;
 man = await MG.fetchJSON('offline.json?v=' + Date.now().toString(36).slice(0, -5));
 return man;
}
/* soubor z prvního zdroje dat, který ho má (web, jinak GitHub) – 404 = zkusit další zdroj */
async function getFile(path) {
 const order = MG._goodBase ? [MG._goodBase, ...MG.cfg.DATA.filter(b => b !== MG._goodBase)] : MG.cfg.DATA;
 let err = null;
 for (const b of order) {
  try { const r = await fetch(b + path, {cache: 'no-store'}); if (r.ok) return {url: b + path, r}; if (r.status !== 404) err = Error('HTTP ' + r.status); }
  catch (e) { err = e; }
 }
 if (err) throw err;
 return null;   /* soubor neexistuje (např. adresy na některé písmeno) */
}
const sameFile = (u, p) => { const q = new URL(u).pathname, i = q.lastIndexOf('/data/'); return i >= 0 && q.slice(i + 6) === p; };

/* doporučené oblasti: okres, kde uživatel je, a okresy oblíbených míst */
export function suggestAreas() {
 const out = new Set();
 try { if (geo.me && D.okresAt) { const o = D.okresAt(geo.me.lat, geo.me.lon); if (o != null && o >= 0) out.add(o); } } catch (_) {}
 try { for (const f of C.favs()) if (f && f.lat && D.okresAt) { const o = D.okresAt(f.lat, f.lon); if (o != null && o >= 0) out.add(o); } } catch (_) {}
 return [...out];
}

let job = null;
export const offJob = () => job;

/* stáhne základ (když je zastaralý nebo chybí) a vybrané oblasti; areas = celý nový výběr */
export async function offDownload(areas, opt) {
 if (job) return job.p;
 const run = async () => {
  const m = await manifest(true), s = offState(), c = await caches.open(OFF_CACHE), force = !!(opt && opt.refresh);
  const todo = [];
  if (force || !s.base || s.base.built !== m.built) for (const b of m.base) todo.push({p: b.p, s: b.s, a: 'base'});
  for (const a of areas) {
   const o = m.ok[a]; if (!o) continue;
   if (!force && s.got[a] === m.built) continue;
   const each = o.f.length ? o.s / o.f.length : 0;
   for (const f of o.f) todo.push({p: f, s: each, a});
  }
  job.total = todo.reduce((x, t) => x + t.s, 0) || 1; job.done = 0; MG.emit('offline');
  const failed = new Set(); let i = 0;
  const worker = async () => {
   while (i < todo.length) {
    const t = todo[i++];
    if (job.stop) return;
    try { const f = await getFile(t.p); if (f) await c.put(f.url, f.r); else if (t.a === 'base') throw Error('chybí ' + t.p); }
    catch (e) { failed.add(t.a); job.err = String(e.message || e); }
    job.done += t.s; MG.emit('offline');
   }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  const n = offState();
  if (!failed.has('base') && todo.some(t => t.a === 'base')) n.base = {built: m.built, d0: m.d0, nd: m.nd, at: Date.now()};
  for (const a of areas) if (!failed.has(a) && m.ok[a]) n.got[a] = m.built;
  /* oblasti, které uživatel odebral */
  const gone = new Set(); for (const a of n.areas) if (!areas.includes(a)) { const o = m.ok[a]; if (o) o.f.forEach(f => gone.add(f)); delete n.got[a]; }
  if (gone.size) for (const k of await c.keys()) if ([...gone].some(f => sameFile(k.url, f))) await c.delete(k).catch(() => {});
  /* stejné soubory z běžné mezipaměti dat pryč (zbytečně by zabíraly místo dvakrát) */
  try {
   const dc = await caches.open('mhdgo-data-v1'), mine = new Set(todo.map(t => t.p)), dp = u => { const q = new URL(u).pathname, i = q.lastIndexOf('/data/'); return i < 0 ? '' : q.slice(i + 6); };
   for (const k of await dc.keys()) if (mine.has(dp(k.url))) await dc.delete(k);
  } catch (_) {}
  n.areas = areas.slice(); n.on = true; n.checked = Date.now();
  save(n);
  try { navigator.storage && navigator.storage.persist && await navigator.storage.persist(); } catch (_) {}
  if (failed.size) throw Error('Část dat se nepodařilo stáhnout (' + job.err + '). Zkuste to znovu.');
  return true;
 };
 job = {done: 0, total: 1, err: null};
 job.p = run().finally(() => { job = null; MG.emit('offline'); });
 MG.emit('offline');
 return job.p;
}
export const offStop = () => { if (job) job.stop = true; };

export async function offRemoveAll() {
 offStop();
 try { await caches.delete(OFF_CACHE); } catch (_) {}
 save(Object.assign({}, EMPTY));
}

export async function offUsage() {
 try { const e = await navigator.storage.estimate(); return e && e.usage; } catch (_) { return null; }
}

/* po startu: když jsou na serveru novější jízdní řády, stažené se tiše obnoví (jen na síti, ne při šetření dat) */
export function offAutoUpdate() {
 const s = offState();
 if (!s.on || !s.auto || !offSupported() || isOffline()) return;
 if (s.checked && Date.now() - s.checked < 6 * 3600e3) return;
 const cn = navigator.connection; if (cn && (cn.saveData || /2g/.test(cn.effectiveType || ''))) return;
 setTimeout(async () => {
  try { const m = await manifest(true); const n = offState(); n.checked = Date.now(); save(n); if (!n.base || n.base.built !== m.built || n.areas.some(a => n.got[a] !== m.built)) await offDownload(n.areas); }
  catch (e) { MG.err && MG.err('offline-update', e); }
 }, 25000);
}
