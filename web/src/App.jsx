/* mhdGO 2 – kostra: záložky jako v OpavaGO na mobilu (Jízda, Hledat, Mapa, Oblíbené, Více),
   podstránky (odjezdy, detail spojení, rádce…) ve vlastním zásobníku s tlačítkem Zpět. */
import React, {createContext, useContext, useEffect, useLayoutEffect, useRef, useState, useCallback} from 'react';
import Lenis from 'lenis';
import 'lenis/dist/lenis.css';
import {gsap} from 'gsap';
import {MG, D, C, LV, boot, geo, ctx, setFocus} from './core.js';
import {Ic, Spinner, Sheet} from './ui.jsx';
import Home from './screens/Home.jsx';
import Search from './screens/Search.jsx';
import StopBoard from './screens/StopBoard.jsx';
import ConnDetail from './screens/ConnDetail.jsx';
import EuConnDetail, {EuStopBoard} from './screens/Europe.jsx';
import Favorites from './screens/Favorites.jsx';
import More from './screens/More.jsx';
import Advisor from './screens/Advisor.jsx';
import Weather from './screens/Weather.jsx';
import Settings from './screens/Settings.jsx';
import MapScreen from './screens/MapScreen.jsx';
import Alerts from './screens/Alerts.jsx';
import Account from './screens/Account.jsx';
import Board from './screens/Board.jsx';
import {favConns} from './screens/FavExtra.jsx';
import {startWidgetSync} from './native.js';
import {offAutoUpdate, offState} from './offline.js';
import {ALERTS} from './alerts.js';
import {parseShare, openShared, parseSearchShare, openSearchShared} from './share.js';
import {ACCT} from './account.js';
import {useMGEvent, useStored, useOffline} from './hooks.js';
import {brandA, FIRST, LANGS, lang, setLang} from './i18n.js';
import PinSheet from './screens/Pin.jsx';

export const Nav = createContext(null);
export const useNav = () => useContext(Nav);

const TABS = [['home', 'Jízda', 'fa-bus-simple'], ['search', 'Hledat', 'fa-magnifying-glass'], ['map', 'Mapa', 'fa-map'], ['favs', 'Oblíbené', 'fa-star'], ['more', 'Více', 'fa-ellipsis']];

/* pozadí: rozostřená stuha ve tvaru S – modrá přechází do oranžové (jako na předloze), se zrnem.
   Stuha se jednou nakreslí do malého plátna (měkké okraje = mnoho tahů s nízkým krytím) a prohlížeč ji jen zvětší –
   animují se pak jen průhlednost a posun dvou mírně odlišných tvarů, takže se stuha viditelně, ale plynule vlní
   a nic se nepřekresluje. Stojí na místě (position: fixed); v Nastavení jde animace vypnout. */
const WAVE = {
 dark: {stops: [[0, '29,92,179'], [.5, '38,100,186'], [.63, '72,100,178'], [.72, '134,106,150'], [.8, '204,130,68'], [1, '214,140,68']], op: .86, grain: [255, .07]},
 light: {stops: [[0, '84,143,212'], [.5, '100,154,220'], [.63, '134,162,214'], [.72, '200,162,168'], [.8, '242,168,102'], [1, '246,178,112']], op: .92, grain: [0, .06]}
};
/* dva tvary S v plátně 400 × 225 (s okrajem pro rozostření): levý konec dole, hřbet vpravo nahoře, konec se stáčí dolů */
const RIBBON = [[[74, 138], [124, 150], [190, 120], [252, 76], [298, 64], [330, 84]], [[76, 126], [130, 144], [196, 126], [254, 86], [296, 70], [332, 80]]];
const ribbonCache = {};
let pageSeq = 0;   /* pořadí otevřených stránek (pan Linka: každé nové otevření = nová konverzace) */
const mkCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
let canFilter = null;
function blurred(src, r) {
 if (canFilter == null) { try { const t = mkCanvas(1, 1).getContext('2d'); t.filter = 'blur(2px)'; canFilter = t.filter === 'blur(2px)'; } catch (_) { canFilter = false; } }
 const out = mkCanvas(src.width, src.height), x = out.getContext('2d');
 if (canFilter) { x.filter = 'blur(' + r + 'px)'; x.drawImage(src, 0, 0); return out; }
 /* bez canvas filtru (starší Safari): rozmazání zmenšením a zvětšením, třikrát */
 let cur = src; x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
 for (let i = 0; i < 3; i++) { const sm = mkCanvas(Math.max(2, Math.round(src.width / r)), Math.max(2, Math.round(src.height / r))), sx = sm.getContext('2d'); sx.imageSmoothingQuality = 'high'; sx.drawImage(cur, 0, 0, sm.width, sm.height); x.clearRect(0, 0, out.width, out.height); x.drawImage(sm, 0, 0, out.width, out.height); cur = mkCanvas(out.width, out.height); cur.getContext('2d').drawImage(out, 0, 0); }
 return out;
}
function ribbon(theme, k) {
 const key = theme + k; if (ribbonCache[key]) return ribbonCache[key];
 const P = WAVE[theme] || WAVE.light, c = mkCanvas(400, 225);
 try {
  const x = c.getContext('2d'), pts = RIBBON[k];
  const g = x.createLinearGradient(pts[0][0], 0, pts[pts.length - 1][0], 0);
  for (const [o, col] of P.stops) g.addColorStop(o, 'rgb(' + col + ')');
  x.beginPath(); x.moveTo(pts[0][0], pts[0][1]);
  for (let i = 0; i < pts.length - 1; i++) { const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2; /* Catmull-Rom → Bézier */
   x.bezierCurveTo(p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6, p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6, p2[0], p2[1]); }
  x.lineCap = 'round'; x.lineJoin = 'round'; x.strokeStyle = g; x.lineWidth = 26; x.stroke();
  return (ribbonCache[key] = blurred(c, 16));
 } catch (_) { return (ribbonCache[key] = c); }
}
function RibbonLayer({theme, k}) {
 const ref = useRef(null);
 useLayoutEffect(() => { const el = ref.current; if (!el) return; const src = ribbon(theme, k), x = el.getContext('2d'); el.width = src.width; el.height = src.height; x.drawImage(src, 0, 0); }, [theme, k]);
 return <canvas ref={ref} className={'wl wl' + k} style={{'--wop': (WAVE[theme] || WAVE.light).op}} />;
}
const grainCache = {};
const grainUrl = (theme) => {
 if (grainCache[theme]) return grainCache[theme];
 try {
  const [v, a] = WAVE[theme].grain, c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d'), im = x.createImageData(128, 128);
  for (let i = 0; i < im.data.length; i += 4) { im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = Math.random() * 255 * a * 2; }
  x.putImageData(im, 0, 0); return (grainCache[theme] = 'url(' + c.toDataURL() + ')');
 } catch (_) { return 'none'; }
};
function Wave({theme, paused, still}) {
 /* sklon a velikost stuhy podle obrazovky; jen při změně šířky (otočení telefonu) – ne když se při posouvání
    schová nebo ukáže lišta prohlížeče, jinak by se stuha při posouvání hýbala */
 useEffect(() => {
  let w0 = -1;
  const f = () => {
   if (Math.abs(innerWidth - w0) < 2) return; w0 = innerWidth;
   const sh = screen && screen.width ? (innerWidth < innerHeight ? Math.max(screen.width, screen.height) : Math.min(screen.width, screen.height)) : 0, h = Math.max(innerHeight, Math.min(sh, innerHeight * 1.25));
   const st = document.documentElement.style;
   st.setProperty('--wang', (Math.atan2(-h, innerWidth) * .8 * 180 / Math.PI).toFixed(1) + 'deg');
   st.setProperty('--wbw', Math.round(Math.hypot(innerWidth, h) * 1.06) + 'px');
  };
  f(); addEventListener('resize', f); return () => removeEventListener('resize', f);
 }, []);
 return <><div className={'wave' + (paused ? ' paused' : '') + (still ? ' still' : '')} aria-hidden="true"><div className="wband"><RibbonLayer theme={theme} k={0} /><RibbonLayer theme={theme} k={1} /></div></div>
  <div className="grain" aria-hidden="true" style={{backgroundImage: grainUrl(theme)}} /></>;
}

/* logo: písmeno S z OpavaGO (bílé v tmavém, černé ve světlém vzhledu) */
export const Mark = ({className}) => <svg className={className || 'brand-mark'} viewBox="-5 0 110 110" fill="none" stroke="currentColor" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M65 20H19A14 14 0 0 0 5 34V41A14 14 0 0 0 19 55H81A14 14 0 0 1 95 69V76A14 14 0 0 1 81 90H35" /><circle cx="80" cy="20" r="15" /><circle cx="20" cy="90" r="15" /></svg>;

/* načítací obrazovka je přímo v index.html (zobrazí se hned, ještě před skriptem); tady jen zmizí, nebo ukáže chybu */
function useSplash(ready, stage, err) {
 useEffect(() => {
  const el = document.getElementById('splash'); if (!el) return;
  /* bez textu o průběhu a bez proužku – jen logo; text se ukáže, až když se data nepodaří načíst */
  const st = el.querySelector('.splash-st'), btn = el.querySelector('.splash-retry');
  if (st) st.textContent = err ? 'Data se nepodařilo načíst – zkontrolujte připojení.' : '';
  if (btn) { btn.hidden = !err; btn.onclick = () => location.reload(); }
  if (ready) { el.classList.add('out'); const t = setTimeout(() => el.remove(), 600); return () => clearTimeout(t); }
 }, [ready, stage, err]);
}

function BottomNav({tab, onTab, depth}) {
 const ref = useRef(null), ind = useRef(null);
 useLayoutEffect(() => {
  const b = ref.current && ref.current.querySelector('button.on'); if (!ind.current) return;
  gsap.killTweensOf(ind.current);   /* rychlé přepnutí záložky a hned otevření stránky: starší animace nesmí ukazatel znovu rozsvítit */
  if (!b) { gsap.to(ind.current, {opacity: 0, duration: .2}); return; } /* otevřená stránka: žádná záložka není aktivní */
  gsap.to(ind.current, {x: b.offsetLeft, width: b.offsetWidth, opacity: 1, duration: .45, ease: 'power3.out'});
 }, [tab, depth]);
 /* posunutí prstem po liště do strany přepne záložku (ukazatel jede za prstem, po puštění se záložka otevře) */
 const drag = useRef(null), [hov, setHov] = useState(-1);
 const btns = () => ref.current ? [...ref.current.querySelectorAll('button')] : [];
 const down = e => {
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  const B = btns(), cur = B.findIndex(b => b.classList.contains('on'));
  const at = B.findIndex(b => e.clientX >= b.getBoundingClientRect().left && e.clientX <= b.getBoundingClientRect().right);
  drag.current = {x0: e.clientX, y0: e.clientY, i0: cur >= 0 ? cur : at, moved: false, id: e.pointerId, to: -1};
 };
 const move = e => {
  const d = drag.current; if (!d || d.id !== e.pointerId) return;
  const dx = e.clientX - d.x0;
  if (!d.moved) { if (Math.abs(dx) < 12 || Math.abs(dx) < Math.abs(e.clientY - d.y0)) return; d.moved = true; try { ref.current.setPointerCapture(e.pointerId); } catch (_) {} }
  const B = btns(); if (!B.length || d.i0 < 0) return;
  const w = B[0].offsetWidth, x = Math.max(B[0].offsetLeft, Math.min(B[B.length - 1].offsetLeft, B[d.i0].offsetLeft + dx));
  const to = Math.max(0, Math.min(B.length - 1, Math.round((x - B[0].offsetLeft) / w)));
  d.to = to; setHov(to);
  if (ind.current) { gsap.killTweensOf(ind.current); gsap.set(ind.current, {x, width: w, opacity: 1}); }
 };
 const up = e => {
  const d = drag.current; drag.current = null; setHov(-1);
  if (!d || !d.moved) return;
  d.cancelClick = true; lastDrag.current = Date.now();
  const k = TABS[d.to] && TABS[d.to][0];
  if (k && (k !== tab || depth)) onTab(k);
  else { const b = btns()[d.i0]; if (b && ind.current) gsap.to(ind.current, {x: b.offsetLeft, width: b.offsetWidth, duration: .35, ease: 'power3.out'}); }
 };
 const lastDrag = useRef(0);
 return <nav className="bnav" ref={ref} aria-label="Hlavní nabídka" data-lenis-prevent onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
  <span className="bnav-ind" ref={ind} />
  {TABS.map(([k, label, ic], i) => <button key={k} className={(tab === k && !depth && hov < 0) || hov === i ? 'on' : ''} onClick={() => { if (Date.now() - lastDrag.current < 350) return; onTab(k); }} aria-current={tab === k ? 'page' : undefined}><Ic n={ic} /><span>{label}</span></button>)}
 </nav>;
}

/* první spuštění: výběr jazyka (předvybraný je jazyk zařízení) */
function FirstLang() {
 const [open, setOpen] = useState(FIRST.on);
 const done = () => { FIRST.on = false; MG.store.set('lang', lang()); setOpen(false); };
 const L = lang(), list = [...LANGS].sort((a, b) => (b[0] === L) - (a[0] === L));
 return <Sheet open={open} onClose={done} title="Jazyk">
  <div className="fl-list notranslate" data-lenis-prevent>{list.map(([c, n]) => <button key={c} className={'fl-b' + (c === L ? ' on' : '')} aria-pressed={c === L} onClick={() => setLang(c)}><span>{n}</span>{c === L ? <Ic n="fa-check" /> : null}</button>)}</div>
  <button className="btn pink wide" onClick={done}>Pokračovat</button>
 </Sheet>;
}

function TopBar({onSettings, onWx, onAlerts, onPin}) {
 useMGEvent(['wx', 'alerts', 'alerts-tick']);
 /* číslo u zvonečku jen u upozornění, jejichž čas už nastal (odjezd za nastavený počet minut nebo dřív) */
 const off = useOffline();
 const w = MG.app.wx, act = ALERTS.active(), now = Date.now(), n = act.filter(a => now >= a.legs[0].dep - (a.lead || 0) * 6e4 - 30e3).length;
 return <header className="topbar">
  <button className="brand" onClick={() => window.dispatchEvent(new CustomEvent('mhdgo-home'))} aria-label="mhdGO – domů"><Mark /><span className="notranslate"><b>{brandA()}</b><em>GO</em></span></button>
  <span className="sp" />
  <button className="ib pinb" onClick={onPin} aria-label="Uložit moji polohu" title="Uložit moji polohu"><Ic n="fa-location-dot" /><Ic n="fa-plus" className="pinb-p" /></button>
  <button className="ib" onClick={onAlerts} aria-label="Upozornění" title="Upozornění na spojení"><Ic n="fa-bell" s={act.length ? 'solid' : 'regular'} />{n ? <span className="badge">{n}</span> : null}</button>
  {off ? <span className="wxchip offchip" role="status" title={offState().base ? 'Offline – jízdní řády ze zařízení, bez zpoždění' : 'Offline – jen uložená data'}><Ic n="fa-cloud" />Offline</span>
   : w ? <button className="wxchip" onClick={onWx} title={'Počasí: ' + w.txt}><Ic n={w.ic} />{w.t}°</button> : null}
  <button className="ib hide-sm" onClick={onSettings} aria-label="Nastavení" title="Nastavení"><Ic n="fa-sliders" /></button>
 </header>;
}

export default function App() {
 const [ready, setReady] = useState(false), [stage, setStage] = useState(['Spouštím…', .05]), [err, setErr] = useState(false);
 /* po spuštění vždy Jízda (odkazy ?go=… / ?cesta=… / ?hledat=… pak otevřou svou obrazovku) */
 const [tab, setTab] = useState('home');
 const [stack, setStack] = useState([]);
 const [search, setSearch] = useState({mode: 'conn', from: null, to: null, when: null, res: null, sel: 0, filt: {}, stopQ: null});
 const [mapOverlay, setMapOverlay] = useState(null), [pin, setPin] = useState(false);
 const [themePref] = useStored('v2-theme2', 'auto');
 const [sysDark, setSysDark] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches);
 useEffect(() => { const mq = matchMedia('(prefers-color-scheme: dark)'), f = e => setSysDark(e.matches); mq.addEventListener ? mq.addEventListener('change', f) : mq.addListener(f); return () => { mq.removeEventListener ? mq.removeEventListener('change', f) : mq.removeListener(f); }; }, []);
 const theme = themePref === 'light' || themePref === 'dark' ? themePref : sysDark ? 'dark' : 'light';
 const lenis = useRef(null), main = useRef(null);
 useMGEvent(['favs', 'me']);
 const [, langTick] = useState(0);   /* změna jazyka: překreslit i texty, které si obrazovky skládají samy */
 useEffect(() => { const f = () => langTick(x => x + 1); addEventListener('mhdgo-lang', f); return () => removeEventListener('mhdgo-lang', f); }, []);
 /* úvodní obrazovka s animovaným logem zůstane, dokud nejsou jízdní řády připravené */
 useSplash(ready, stage, err);

 /* start: data celé ČR, poloha, počasí */
 useEffect(() => {
  boot((t, p) => setStage([t, p])).then(() => { setReady(true); setTimeout(() => setStage(['', 1]), 0); ALERTS.start(); ACCT.start(); offAutoUpdate(); }).catch(e => { MG.err('boot', e); setErr(true); });
  (async () => { try { if (navigator.permissions) { const p = await navigator.permissions.query({name: 'geolocation'}); geo.perm = p.state; } } catch (_) {} if (geo.perm !== 'denied') geo.locate(); })();
 }, []);
 /* počasí do hlavičky (sdílené jádro) */
 useEffect(() => {
  if (!ready) return;
  const load = async () => { try { const p = C.wxPlace(); const j = await C.weather(p.lat, p.lon), c = j.current; MG.app.wxData = j; MG.app.wxMe = !!geo.me; MG.app.wx = {t: Math.round(c.temperature_2m), code: c.weather_code, txt: C.wxText(c.weather_code), ic: C.wxIc(c.weather_code, c.is_day), kind: C.wxKind(c.weather_code)}; MG.emit('wx'); } catch (e) { MG.err('wx', e); } };
  load(); const t = setInterval(load, 15 * 60000); const onMe = () => { if (!MG.app.wx || (!MG.app.wxMe && geo.me)) load(); }; MG.on('me', onMe);
  return () => { clearInterval(t); MG.off('me', onMe); };
 }, [ready]);
 /* plynulé posouvání (Lenis) */
 useEffect(() => {
  const l = lenis.current = MG.app.lenis = new Lenis({autoRaf: true, lerp: .12, smoothWheel: true, syncTouch: false});
  return () => { l.destroy(); lenis.current = MG.app.lenis = null; };
 }, []);
 useEffect(() => { document.documentElement.dataset.theme = theme; const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = theme === 'dark' ? '#000000' : '#f7f7f7'; MG.emit('theme', theme); }, [theme]);
 /* tlačítko Zpět v prohlížeči / na Androidu zavře podstránku */
 useEffect(() => {
  const onPop = () => setStack(s => s.length ? s.slice(0, -1) : s);
  addEventListener('popstate', onPop);
  const home = () => { setStack([]); setTab('home'); };
  addEventListener('mhdgo-home', home);
  return () => { removeEventListener('popstate', onPop); removeEventListener('mhdgo-home', home); };
 }, []);
 const top = stack[stack.length - 1];
 /* přechod mezi obrazovkami (GSAP) a návrat nahoru */
 useLayoutEffect(() => {
  const toTop = () => { if (lenis.current) lenis.current.scrollTo(0, {immediate: true, force: true}); scrollTo(0, 0); };
  toTop(); requestAnimationFrame(toTop); setTimeout(toTop, 120);
  const mapTab = !top && tab === 'map';
  if (main.current && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
   /* mapa je position:fixed – transformace rodiče by ji rozbila, u ní jen prolnutí */
   if (mapTab) gsap.fromTo(main.current, {opacity: 0}, {opacity: 1, duration: .3, clearProps: 'opacity'});
   else gsap.fromTo(main.current, {opacity: 0, y: top ? 0 : 10, x: top ? 26 : 0}, {opacity: 1, x: 0, y: 0, duration: .38, ease: 'power3.out', clearProps: 'transform,opacity'});
  }
 }, [tab, stack.length, top && top.type]);
 useEffect(() => { MG.store.set('v2-tab', tab); }, [tab]);

 const push = useCallback((page) => { const oid = ++pageSeq; history.pushState({p: page.type}, ''); setStack(s => [...s, {...page, oid}]); }, []);
 const pop = useCallback(() => { if (history.state && history.state.p) history.back(); else setStack(s => s.slice(0, -1)); }, []);
 const goTab = useCallback((k) => { if (stack.length) { const n = stack.length; setStack([]); try { history.go(-n); } catch (_) {} } setTab(k); }, [stack.length]);
 const nav = {
  tab, setTab: goTab, push, pop, search, setSearch, mapOverlay,
  openStop: (g) => { push({type: 'stop', g}); },
  /* Odjezdy: nejbližší zastávka podle polohy, nebo si uživatel najde vlastní (jako v OpavaGO) */
  openDeps: () => { push({type: 'stop', g: null, near: true}); },
  openConnDetail: (i) => { setSearch(s => ({...s, sel: i})); push({type: 'conn', i}); },
  connTo: (to, from) => { setSearch(s => ({...s, mode: 'conn', to: to || s.to, from: from || s.from || (geo.me ? {kind: 'me', name: 'Moje poloha', lat: geo.me.lat, lon: geo.me.lon} : null), res: null, go: Date.now()})); goTab('search'); },
  /* mapa si pamatuje, odkud se na ni přišlo (spojení, odjezdy…) – tlačítko Zpět vrátí přesně tam */
  openMap: (ov) => { const back = tab !== 'map' || stack.length ? {tab, pages: stack.map(({oid, ...pg}) => pg)} : null; setMapOverlay(ov ? {...ov, back, at: Date.now()} : null); goTab('map'); },
  mapBack: (b) => { if (!b) return; goTab(b.tab); setTimeout(() => b.pages.forEach(pg => push(pg)), 30); },
  /* zavřená trasa / ukončené hledání: mapa už se k ní nevrací */
  clearMap: () => setMapOverlay(null),
  openAI: (q) => push({type: 'ai', q}),
  open: (type, extra) => push({type, ...(extra || {})})
 };
 /* odkazy: zkratky z ikony na ploše a widgety Androidu (?go=odjezdy|domu|prace|linky|okoli|trasy|prehled|trasa&id=…),
    sdílená cesta (?cesta=…) a sdílené hledání (?hledat=…) */
 const runGo = (go, id) => {
  if (go === 'odjezdy') nav.openDeps();
  else if (go === 'linky' || go === 'okoli' || go === 'trasy' || go === 'prehled') { if (stack.length && stack[stack.length - 1].type === 'board') setStack(s => s.slice(0, -1).concat([{...s[s.length - 1], sec: go === 'prehled' ? null : go, oid: ++pageSeq}])); else push({type: 'board', sec: go === 'prehled' ? null : go}); }
  else if (go === 'domu' || go === 'prace') {
   const lab = go === 'domu' ? 'Domů' : 'Práce', f = C.favs().find(x => x.label === lab);
   if (f) C.mePoint().then(me => nav.connTo({kind: 'fav', name: f.label, lat: f.lat, lon: f.lon, st: f.st}, me || undefined));
   else { goTab('favs'); MG.toast && MG.toast(MG.tf('Uložte si v Oblíbených místo {0}', MG.tf(lab)), 4000); }
  } else if (go === 'upozorneni') push({type: 'alerts'});
  else if (go === 'trasa') {
   const f = favConns().find(x => x.id === id);
   if (!f || !f.to) { goTab('favs'); return; }
   if (f.from && f.from.kind !== 'me') nav.connTo(f.to, f.from); else C.mePoint().then(me => nav.connTo(f.to, me || undefined));
  }
 };
 const goRef = useRef(runGo); goRef.current = runGo;
 useEffect(() => { window.mhdgoGo = (go, id) => { if (ready) goRef.current(go, id); }; }, [ready]);
 useEffect(() => {
  if (!ready) return;
  startWidgetSync();
  const q = new URLSearchParams(location.search), go = q.get('go'), id = q.get('id'), cesta = q.get('cesta'), hledat = q.get('hledat');
  if (!go && !cesta && !hledat) return;
  q.delete('go'); q.delete('id'); q.delete('cesta'); q.delete('hledat'); history.replaceState(history.state, '', location.pathname + (q.toString() ? '?' + q : '') + location.hash);
  if (go) runGo(go, id);
  else if (cesta) { const o = parseShare(cesta); if (o) openShared(o, nav); else MG.toast && MG.toast('Odkaz na cestu je poškozený', 4000); }
  else if (hledat) { const o = parseSearchShare(hledat); if (o) openSearchShared(o, nav); else MG.toast && MG.toast('Odkaz na hledání je poškozený', 4000); }
 }, [ready]);
 let page = null;
 if (top) {
  const P = {stop: StopBoard, conn: ConnDetail, euconn: EuConnDetail, eustop: EuStopBoard, ai: Advisor, wx: Weather, set: Settings, alerts: Alerts, acct: Account, board: Board}[top.type];
  page = P ? <P key={top.type + (top.g != null ? top.g : 'n') + (top.i || '') + ':' + (top.oid || 0)} {...top} /> : null;
 } else {
  page = {home: <Home />, search: <Search />, map: <MapScreen overlay={mapOverlay} />, favs: <Favorites />, more: <More />}[tab];
 }
 const isMap = !top && tab === 'map';
 /* úvod, Oblíbené, Více a Hledání bez výsledků: zamknout posouvání celé stránky (posouvá se jen obsah);
    jakmile hledání něco najde, posouvá se celá stránka i s řádky Odkud/Kam */
 const sHas = search.mode === 'conn' ? !!(search.res && (search.res.results.length || search.res.walkOnly)) : !!search.stopQ;
 const homeLock = (!top && (tab === 'home' || tab === 'favs' || tab === 'more' || (tab === 'search' && !sHas))) || (!!top && top.type === 'ai');
 useEffect(() => { const h = document.documentElement; h.classList.toggle('home-lock', homeLock); if (homeLock) scrollTo(0, 0); return () => h.classList.remove('home-lock'); }, [homeLock]);
 return <Nav.Provider value={nav}>
  <Wave theme={theme} paused={isMap} />
   <div className={'app' + (isMap ? ' is-map' : '') + (homeLock ? ' is-lock' : '') + (!top && tab === 'home' ? ' is-home' : '')}>
    {!isMap ? <TopBar onSettings={() => push({type: 'set'})} onWx={() => push({type: 'wx'})} onAlerts={() => push({type: 'alerts'})} onPin={() => setPin(true)} /> : null}
    <main ref={main} className={'main' + (isMap ? ' full' : '')}>{ready ? page : null}</main>
    <BottomNav tab={tab} onTab={goTab} depth={stack.length} />
    {ready && !(top && top.type === 'ai') ? <button className="lk-tab" onClick={() => push({type: 'ai'})} aria-label="Zeptat se pana Linky" title="Pan Linka"><Ic n="fa-lightbulb" /></button> : null}
    <PinSheet open={pin} onClose={() => setPin(false)} />
    {ready ? <FirstLang /> : null}
   </div>
 </Nav.Provider>;
}
