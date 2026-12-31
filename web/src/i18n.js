/* Překlad rozhraní mhdGO.
   Aplikace je psaná česky; vybraný jazyk se aplikuje na hotové stránce: překladač sleduje změny v DOM
   (MutationObserver) a nahrazuje jen texty, které patří k rozhraní – tedy ty z web/src/i18n/src.json
   (vytažené ze zdrojových kódů při sestavení). Názvy zastávek, linek a obcí tak zůstávají česky.
   Překlady jsou hotové slovníky v data/i18n/<jazyk>.json (žádný překlad za běhu): stáhnou se při volbě
   jazyka a uloží do zařízení, takže fungují i offline. Nejviditelnější texty jsou navíc přímo v aplikaci
   (i18n/dict.js), aby byly přeložené hned při prvním spuštění. Chybějící překlady hlásí npm run i18n:check. */
import {MG} from './core.js';
import SRC from './i18n/src.json';
import DICT from './i18n/dict.js';

const LANGS0 = [
 ['cs', 'Čeština'], ['en', 'English'], ['de', 'Deutsch'], ['sk', 'Slovenčina'], ['pl', 'Polski'], ['uk', 'Українська'],
 ['fr', 'Français'], ['es', 'Español'], ['it', 'Italiano'], ['pt', 'Português'], ['nl', 'Nederlands'], ['hu', 'Magyar'],
 ['ro', 'Română'], ['hr', 'Hrvatski'], ['sl', 'Slovenščina'], ['sr', 'Srpski'], ['bs', 'Bosanski'], ['mk', 'Македонски'],
 ['bg', 'Български'], ['el', 'Ελληνικά'], ['sq', 'Shqip'], ['ru', 'Русский'], ['be', 'Беларуская'], ['lt', 'Lietuvių'],
 ['lv', 'Latviešu'], ['et', 'Eesti'], ['fi', 'Suomi'], ['sv', 'Svenska'], ['da', 'Dansk'], ['no', 'Norsk'],
 ['is', 'Íslenska'], ['ga', 'Gaeilge'], ['cy', 'Cymraeg'], ['mt', 'Malti'], ['lb', 'Lëtzebuergesch'], ['ca', 'Català'],
 ['eu', 'Euskara'], ['gl', 'Galego'], ['tr', 'Türkçe']
];
export const LANGS = LANGS0.filter(l => l[0] === 'cs' || __I18N_PACKS__.includes(l[0]));
/* jazyky s hotovým slovníkem v data/i18n (kontroluje npm run i18n:check) */
export const PACKS = __I18N_PACKS__;
export const LANGS_ALL = LANGS0;
export const langName = c => (LANGS0.find(l => l[0] === c) || [c, c])[1];
MG.langName = langName;

const SRCSET = new Set(SRC);
for (const l in DICT) for (const k in DICT[l]) SRCSET.add(k);

/* šablony s {0}: regulární výraz + rejstřík podle nejdelšího slova, aby se nezkoušely všechny */
const TPL = [], TIDX = new Map();
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const wordsOf = s => (s.toLowerCase().match(/[\p{L}]{3,}/gu) || []);
for (const s of SRCSET) {
 if (!/\{\d+\}/.test(s)) continue;
 const lits = s.split(/\{\d+\}/), ids = (s.match(/\{(\d+)\}/g) || []).map(x => +x.slice(1, -1));
 const litLen = lits.join('').replace(/[\s·–,.:()]/g, '').length;
 if (litLen < 2) continue;
 const t = {s, re: new RegExp('^' + lits.map(esc).join('(.+?)') + '$', 's'), ids, litLen};
 const w = wordsOf(lits.join(' ')).sort((a, b) => b.length - a.length)[0];
 if (!w) continue;
 TPL.push(t); if (!TIDX.has(w)) TIDX.set(w, []); TIDX.get(w).push(t);
}

const S = {lang: 'cs', map: null, got: {}, cache: new Map(), obs: null};
export const lang = () => S.lang;
/* název aplikace: česky a slovensky mhdGO, v ostatních jazycích youGO */
export const brandA = () => S.lang === 'cs' || S.lang === 'sk' ? 'mhd' : 'you';

const store = (k, v) => { if (v === undefined) return MG.store.get(k, null); MG.store.set(k, v); };

/* --- překlad jednoho textu --- */
const lookup = k => { const v = S.map[k]; return v == null ? null : brandA() === 'mhd' ? v : v.replace(/mhdGO/g, 'youGO'); };
function trCore(s) {
 if (SRCSET.has(s)) return lookup(s);
 /* text jen s jinak velkým prvním písmenem („Zataženo“ × „zataženo“) */
 const c0 = s[0], f = c0 === c0.toLowerCase() ? c0.toUpperCase() : c0.toLowerCase(), alt = f + s.slice(1);
 if (f !== c0 && SRCSET.has(alt)) { const v = lookup(alt); if (v) return c0 === c0.toLowerCase() ? v : v[0].toUpperCase() + v.slice(1); }
 const words = wordsOf(s); if (!words.length) return null;
 let best = null, bm = null;
 for (const w of new Set(words)) {
  const c = TIDX.get(w); if (!c) continue;
  for (const t of c) { if (best && t.litLen <= best.litLen) continue; const m = t.re.exec(s); if (m) { best = t; bm = m; } }
 }
 if (!best) return null;
 const dst = lookup(best.s); if (dst == null) return null;
 const vals = {}; best.ids.forEach((id, i) => { const v = bm[i + 1]; const vt = SRCSET.has(v.trim()) ? lookup(v.trim()) : null; vals[id] = vt != null ? v.replace(v.trim(), vt) : v; });
 return dst.replace(/\{(\d+)\}/g, (x, n) => vals[n] != null ? vals[n] : x);
}
export function tr(text) {
 if (S.lang === 'cs' || !S.map || !text) return null;
 const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(text), core = m[2];
 if (core.length < 2 || core.length > 600 || !/\p{L}{2}/u.test(core)) return null;
 let r = S.cache.get(core);
 if (r === undefined) { r = trCore(core); if (S.cache.size > 30000) S.cache.clear(); S.cache.set(core, r); }
 return r == null ? null : m[1] + r + m[3];
}
/* pro kód: t('Text') vrátí překlad, nebo původní text */
export const t = s => tr(s) || s;
MG.t = t;
/* přeložená šablona s hodnotami: MG.tf('Linka {0} je v oblíbených', '201') */
MG.tf = (k, ...a) => t(k).replace(/\{(\d+)\}/g, (x, n) => a[n] != null ? a[n] : x);

/* --- DOM --- */
const ORIG = new WeakMap(), MINE = new WeakMap(), AORIG = new WeakMap();
const ATTRS = ['placeholder', 'title', 'aria-label'];
const SKIP = /^(SCRIPT|STYLE|CODE|PRE|SELECT|OPTION|svg|canvas)$/i, NOTXT = /^(TEXTAREA|INPUT)$/;
const skipEl = el => { for (let e = el; e && e.nodeType === 1; e = e.parentNode) { if (SKIP.test(e.nodeName) || e.getAttribute('translate') === 'no' || e.classList.contains('notranslate')) return true; } return false; };
const origOf = n => (MINE.has(n) && MINE.get(n) === n.nodeValue) ? ORIG.get(n) : n.nodeValue;
function write(n, v) { MINE.set(n, v); if (n.nodeValue !== v) n.nodeValue = v; }
function restore(n) { if (MINE.has(n)) { const o = ORIG.get(n); MINE.delete(n); if (o != null && n.nodeValue !== o) n.nodeValue = o; } }
function allText(p) { const c = p.childNodes; if (c.length < 2 || c.length > 8) return false; let k = 0; for (let i = 0; i < c.length; i++) { if (c[i].nodeType === 3) k++; else if (c[i].nodeName !== 'BR') return false; } return k > 1; }
function doGroup(p) {
 const all = [...p.childNodes], br = all.some(n => n.nodeType !== 3), nodes = all.filter(n => n.nodeType === 3), origs = nodes.map(origOf);
 nodes.forEach((n, i) => ORIG.set(n, origs[i]));
 const r = S.lang === 'cs' ? null : tr(origs.join(br ? ' ' : '').replace(/\s+/g, br ? ' ' : '$&'));
 if (r != null) {
  if (!br) { nodes.forEach((n, i) => write(n, i === 0 ? r : '')); return; }
  /* text zalomený <br>: slova překladu rozdělit do řádků v poměru původních řádků */
  const w = r.trim().split(/\s+/), cnt = origs.map(o => o.trim().split(/\s+/).filter(Boolean).length), tot = cnt.reduce((a, b) => a + b, 0) || 1;
  let at = 0; nodes.forEach((n, i) => { const k = i === nodes.length - 1 ? w.length - at : Math.max(1, Math.round(w.length * cnt[i] / tot)); write(n, w.slice(at, at + k).join(' ') + (i < nodes.length - 1 && /\s$/.test(origs[i]) ? ' ' : '')); at += k; });
  return;
 }
 nodes.forEach((n, i) => { const x = S.lang === 'cs' ? null : tr(origs[i]); if (x != null) write(n, x); else restore(n); });
}
function doText(n) {
 const p = n.parentNode; if (!p || p.nodeType !== 1 || NOTXT.test(p.nodeName) || skipEl(p)) return;
 if (allText(p)) return doGroup(p);
 const o = origOf(n); ORIG.set(n, o);
 const x = S.lang === 'cs' ? null : tr(o);
 if (x != null) write(n, x); else restore(n);
}
function doAttrs(el) {
 let a = AORIG.get(el);
 for (const k of ATTRS) {
  if (!el.hasAttribute(k)) continue;
  const cur = el.getAttribute(k); if (!a) { a = {}; AORIG.set(el, a); }
  const rec = a[k]; const o = rec && rec.set === cur ? rec.o : cur;
  const x = S.lang === 'cs' ? null : tr(o);
  if (x != null) { a[k] = {o, set: x}; if (cur !== x) el.setAttribute(k, x); }
  else { if (rec && rec.set === cur && cur !== o) el.setAttribute(k, o); delete a[k]; }
 }
}
function doTree(root) {
 if (!root) return;
 if (root.nodeType === 3) return doText(root);
 if (root.nodeType !== 1 || skipEl(root)) return;
 doAttrs(root);
 const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {acceptNode: n => n.nodeType === 1 && (SKIP.test(n.nodeName) || n.getAttribute('translate') === 'no' || n.classList.contains('notranslate')) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT});
 const groups = new Set(); let n;
 while ((n = w.nextNode())) {
  if (n.nodeType === 1) { if (n.hasAttribute('placeholder') || n.hasAttribute('title') || n.hasAttribute('aria-label')) doAttrs(n); continue; }
  const p = n.parentNode; if (p && NOTXT.test(p.nodeName)) continue; if (p && allText(p)) { if (!groups.has(p)) { groups.add(p); doGroup(p); } } else doText(n);
 }
}
let queue = new Set();
function flush() {
 const q = queue; queue = new Set();
 for (const n of q) if (n.isConnected) doTree(n);
}
function onMut(recs) {
 for (const r of recs) {
  if (r.type === 'characterData') { if (MINE.get(r.target) === r.target.nodeValue) continue; queue.add(r.target); }
  else if (r.type === 'attributes') { const a = AORIG.get(r.target), rec = a && a[r.attributeName]; if (rec && rec.set === r.target.getAttribute(r.attributeName)) continue; queue.add(r.target); }
  else for (const n of r.addedNodes) queue.add(n);
 }
 if (queue.size) flush(); /* zpětné volání běží před vykreslením – čeština neprobliká */
}
function observe(on) {
 if (on && !S.obs && document.body) {
  S.obs = new MutationObserver(onMut);
  S.obs.observe(document.body, {subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS});
 } else if (!on && S.obs) { S.obs.disconnect(); S.obs = null; }
}

/* --- slovník jazyka: z data/i18n, uložený v zařízení --- */
const PKEY = L => 'i18n2-' + L;
async function loadPack(L) {
 try {
  const j = await MG.fetchJSON('i18n/' + L + '.json', {timeout: 20000});
  if (!j || typeof j !== 'object') return;
  store(PKEY(L), j);
  if (L !== S.lang) return;
  S.got = j; S.map = Object.assign({}, j, DICT[L] || {}); S.cache.clear(); retranslate(); langEvent(L);
 } catch (_) {}
}
function retranslate() { if (document.body) { if (S.obs) S.obs.takeRecords(); doTree(document.body); } }

/* název v záhlaví okna a překreslení textů, které si obrazovky skládají samy (počasí…) */
function langEvent(L) { if (L === 'cs' || S.map) document.title = brandA() + 'GO - ' + t('spojení a více'); window.dispatchEvent(new CustomEvent('mhdgo-lang', {detail: L})); }
/* --- volba jazyka --- */
export function setLang(L, quiet) {
 L = LANGS.some(l => l[0] === L) ? L : 'cs';
 const prev = S.lang; S.lang = L; MG.lang = L;
 if (!quiet) MG.store.set('lang', L);
 document.documentElement.lang = L;
 S.cache.clear();
 if (L === 'cs') { S.map = null; if (prev !== 'cs') { observe(false); doTree(document.body); } }
 else {
  S.got = store(PKEY(L)) || {};
  S.map = Object.assign({}, S.got, DICT[L] || {});
  observe(true); retranslate();
  loadPack(L);
 }
 langEvent(L);
 return L;
}
/* jazyk pro Intl (data, čísla) */
export const locale = () => ({cs: 'cs-CZ', en: 'en-GB', no: 'nb-NO'})[S.lang] || S.lang;
MG.locale = locale;

/* první spuštění: jazyk zařízení (neznámý → angličtina), uživatel ho potvrdí nebo změní v úvodním výběru */
export const FIRST = {on: false};
export const deviceLang = () => { for (const x of navigator.languages || [navigator.language || 'cs']) { const c = x.slice(0, 2).toLowerCase().replace(/^(nb|nn)$/, 'no'); if (LANGS.some(l => l[0] === c)) return c; } return 'en'; };
export function initI18n() {
 /* staré strojové překlady (worker /tr) pryč */
 try { for (const l of LANGS0) if (localStorage.getItem('mhdgo-i18n-' + l[0]) != null) localStorage.removeItem('mhdgo-i18n-' + l[0]); } catch (_) {}
 let L = MG.store.get('lang', null);
 if (!L) { if (MG.store.get('v2-tab', null) != null) MG.store.set('lang', L = 'cs'); else { MG.store.set('lang', L = deviceLang()); FIRST.on = true; } }   /* dosavadní uživatelé zůstanou u češtiny */
 if (!LANGS.some(l => l[0] === L)) L = 'cs';
 MG.lang = 'cs';
 if (L && L !== 'cs') { const go = () => setLang(L, true); if (document.body) go(); else document.addEventListener('DOMContentLoaded', go, {once: true}); }
}
initI18n();
