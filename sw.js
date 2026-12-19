/* mhdGO – service worker: aplikace a knihovny z mezipaměti, data jízdních řádů nejdřív ze sítě.
   Offline režim (Nastavení): stažená data leží v mezipaměti OFF; bez připojení (nebo když síť neodpoví do 6 s)
   se vrátí odtud – odjezdy a hledání spojení pak fungují i bez internetu. */
const SHELL = 'mhdgo-shell-v21', DATA = 'mhdgo-data-v1', OFF = 'mhdgo-offline-v1';
const CORE = ['./', './mhdgo.html', './index.html', './mhdgo-lite.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './icon-maskable-192.png', './icon-maskable-512.png', './icons/notif-s-white.png', './icons/notif-s-black.png', './icons/badge-s.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(SHELL).then(c => c.addAll(CORE).catch(() => {})).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== SHELL && k !== DATA && k !== OFF && k.startsWith('mhdgo-')).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
const LIB = /unpkg\.com\/leaflet|cdnjs\.cloudflare\.com\/ajax\/libs\/font-awesome|api\.mapbox\.com\/mapbox-gl-js|fonts\.(googleapis|gstatic)\.com/;
self.addEventListener('fetch', e => {
 const req = e.request; if (req.method !== 'GET') return;
 const u = req.url;
 if (/\/data\/.*\.json/.test(u)) { e.respondWith(dataFetch(req)); return; }
 const same = new URL(u).origin === self.location.origin, page = same && (req.mode === 'navigate' || /\.html$|\/$/.test(new URL(u).pathname));
 if (page) { /* stránka aplikace: nejdřív síť (nová verze hned), bez sítě z mezipaměti */
  /* stránka aplikace: nejdřív síť (nová verze hned); když síť do 3,5 s neodpoví, otevře se uložená verze (rychlý start i na slabém signálu) */
  const net = fetch(req).then(r => { if (r.ok) { const c = r.clone(); caches.open(SHELL).then(x => x.put(req, c)); } return r; });
  const cached = () => caches.match(req).then(h => h || caches.match('./index.html'));
  e.respondWith(new Promise(res => {
   let done = false; const fin = r => { if (!done && r) { done = true; res(r); } };
   const t = setTimeout(() => cached().then(h => fin(h)), 3500);
   net.then(r => { clearTimeout(t); fin(r); }).catch(() => { clearTimeout(t); cached().then(h => fin(h || Response.error())); });
  }));
  return;
 }
 if (LIB.test(u) || (same && /\.(png|webmanifest)$/.test(new URL(u).pathname))) { /* knihovny a ikony */
  e.respondWith(caches.match(req).then(hit => { const net = fetch(req).then(r => { if (r.ok || r.type === 'opaque') { const c = r.clone(); caches.open(SHELL).then(x => x.put(req, c)); } return r; }).catch(() => hit); return hit || net; }));
 }
});

/* ---------- data jízdních řádů ---------- */
const dataPath = u => { const p = new URL(u).pathname, i = p.lastIndexOf('/data/'); return i < 0 ? null : p.slice(i + 6); };
/* stažená offline kopie: stejná adresa bez ?v=…, případně stejný soubor z jiného zdroje dat (GitHub místo webu) */
async function offMatch(req) {
 const c = await caches.open(OFF); let hit = await c.match(req, {ignoreSearch: true});
 if (hit) return hit;
 const p = dataPath(req.url); if (!p) return null;
 for (const k of await c.keys()) if (dataPath(k.url) === p) return c.match(k);
 return null;
}
/* jízdní řády s verzí v adrese (cz.json?v=datum) se nemění: z mezipaměti hned, bez sítě; starší verze se smažou */
const VERSIONED = /\/data\/cz\.json\?v=./;
async function versioned(req) {
 const c = await caches.open(DATA), hit = await c.match(req);
 if (hit) return hit;
 const r = await fetch(req);
 if (r.ok) { const cl = r.clone(), p = dataPath(req.url); c.put(req, cl).then(async () => { for (const k of await c.keys()) if (dataPath(k.url) === p && k.url !== req.url) c.delete(k); }).catch(() => {}); }
 return r;
}
async function dataFetch(req) {
 if (req.cache === 'no-store') return fetch(req);           /* stahování pro offline režim: vždy ze sítě */
 if (VERSIONED.test(req.url)) { const off0 = await offMatch(req).catch(() => null); if (!off0 || (self.navigator && self.navigator.onLine !== false)) return versioned(req).catch(() => off0 || caches.match(req, {ignoreSearch: true}).then(h => h || Response.error())); }
 const off = await offMatch(req).catch(() => null);
 if (off && self.navigator && self.navigator.onLine === false) return off;
 const net = fetch(req).then(r => {
  if (r.ok) { const c = r.clone(); if (off) caches.open(OFF).then(x => x.put((off.url || req.url).split('?')[0], c)); else caches.open(DATA).then(x => x.put(req, c)); }
  else if (off && r.status >= 500) return off;              /* 404 = soubor je jinde (aplikace zkusí další zdroj dat) */
  return r;
 });
 if (!off) {
  /* uložená kopie (i starší verze téhož souboru): když síť do 4 s neodpoví, použije se ona */
  const old = await caches.open(DATA).then(c => c.match(req).then(h => h || c.match(req, {ignoreSearch: true}))).catch(() => null);
  if (!old) return net.catch(() => Response.error());
  return Promise.race([net.catch(() => old), new Promise(res => setTimeout(() => res(old), 4000))]);
 }
 return Promise.race([net.catch(() => off), new Promise(res => setTimeout(() => res(off), 6000))]);
}

/* ---------- oznámení (Web Push z workeru pana Linky, každou minutu) ----------
   ikona = jen písmeno S bez pozadí: bílé, když má zařízení tmavý vzhled, jinak černé; malá ikonka v liště = bílé S */
const ICON = dark => new URL(dark ? 'icons/notif-s-white.png' : 'icons/notif-s-black.png', self.registration.scope).href;
self.addEventListener('push', e => {
 let m = {}; try { m = e.data ? e.data.json() : {}; } catch (_) { m = {title: 'mhdGO', body: e.data ? e.data.text() : ''}; }
 const loud = m.silent === false || m.renotify === true;
 e.waitUntil(self.registration.showNotification(m.title || 'mhdGO', {
  body: m.body || '', tag: m.tag || 'mhdgo', renotify: !!(loud && m.tag), silent: !loud,
  icon: ICON(!!m.dark), badge: new URL('icons/badge-s.png', self.registration.scope).href,
  timestamp: m.ts || Date.now(), vibrate: loud ? [120, 60, 120] : undefined, requireInteraction: false,
  data: {url: m.url || './', id: m.tag}
 }));
});
self.addEventListener('notificationclick', e => {
 e.notification.close();
 const url = new URL((e.notification.data && e.notification.data.url) || './', self.registration.scope).href;
 e.waitUntil(self.clients.matchAll({type: 'window', includeUncontrolled: true}).then(cs => {
  for (const c of cs) if (c.url.startsWith(self.registration.scope) && 'focus' in c) return c.focus();
  return self.clients.openWindow ? self.clients.openWindow(url) : null;
 }));
});
