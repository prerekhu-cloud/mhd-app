/* mhdGO 2 – kostra: záložky jako v OpavaGO na mobilu (Jízda, Hledat, Mapa, Oblíbené, Více),
   podstránky (odjezdy, detail spojení, rádce…) ve vlastním zásobníku s tlačítkem Zpět. */
import React, {createContext, useContext, useEffect, useLayoutEffect, useRef, useState, useCallback} from 'react';
import Lenis from 'lenis';
import 'lenis/dist/lenis.css';
import {gsap} from 'gsap';
import {MG, D, C, LV, boot, geo, ctx, setFocus} from './core.js';
import {Ic, LiveDot, Spinner} from './ui.jsx';
import ClickSpark from './bits/ClickSpark.jsx';
import Home from './screens/Home.jsx';
import Search from './screens/Search.jsx';
import StopBoard from './screens/StopBoard.jsx';
import ConnDetail from './screens/ConnDetail.jsx';
import Favorites from './screens/Favorites.jsx';
import More from './screens/More.jsx';
import Advisor from './screens/Advisor.jsx';
import Weather from './screens/Weather.jsx';
import Tickets from './screens/Tickets.jsx';
import Settings from './screens/Settings.jsx';
import MapScreen from './screens/MapScreen.jsx';
import Alerts from './screens/Alerts.jsx';
import Account from './screens/Account.jsx';
import {ALERTS} from './alerts.js';
import {ACCT} from './account.js';
import {useMGEvent, useStored} from './hooks.js';

export const Nav = createContext(null);
export const useNav = () => useContext(Nav);

const TABS = [['home', 'Jízda', 'fa-bus-simple'], ['search', 'Hledat', 'fa-magnifying-glass'], ['map', 'Mapa', 'fa-map'], ['favs', 'Oblíbené', 'fa-star'], ['more', 'Více', 'fa-ellipsis']];

/* pozadí: rozostřená modro-oranžová vlna se zrnem. Kreslí se do malého plátna (~150 px) roztaženého přes obrazovku,
   takže se vždy stihne vykreslit celé (žádný černý pruh dole) a pomalu se vlní. Stejná ve světlém i tmavém vzhledu. */
const WAVE = {
 dark: {bg: '#000000', blobs: [[.06, .86, .5, .17, '29,92,179', .95], [.38, .62, .46, .13, '45,104,189', .8], [.6, .46, .3, .1, '120,118,170', .32], [.86, .27, .38, .14, '208,130,63', .9]], grain: [255, .07]},
 light: {bg: '#f7f7f7', blobs: [[.06, .86, .5, .17, '91,149,214', .85], [.38, .62, .46, .13, '126,170,224', .7], [.6, .46, .3, .1, '190,160,180', .3], [.86, .27, .38, .14, '242,168,101', .85]], grain: [0, .06]}
};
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
function Wave({theme, paused}) {
 const ref = useRef(null);
 useEffect(() => {
  const cv = ref.current; if (!cv) return;
  const g = cv.getContext('2d'), P = WAVE[theme] || WAVE.light;
  const size = () => { const W = 150, H = Math.max(90, Math.min(340, Math.round(W * innerHeight / Math.max(1, innerWidth)))); if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; } };
  const draw = (t) => {
   size(); const W = cv.width, H = cv.height, diag = Math.hypot(W, H), ang = Math.atan2(-H, W) * .82;
   g.globalCompositeOperation = 'source-over'; g.fillStyle = P.bg; g.fillRect(0, 0, W, H);
   P.blobs.forEach(([bx, by, rx, ry, col, a], k) => {
    const s = t / 1000, dx = Math.sin(s * .21 + k * 1.7) * .045, dy = Math.cos(s * .17 + k * 2.3) * .035, sc = 1 + Math.sin(s * .13 + k) * .07;
    g.save(); g.translate((bx + dx) * W, (by + dy) * H); g.rotate(ang + Math.sin(s * .11 + k) * .06); g.scale(rx * diag * sc, ry * diag * sc);
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    gr.addColorStop(0, 'rgba(' + col + ',' + a + ')'); gr.addColorStop(.55, 'rgba(' + col + ',' + (a * .45) + ')'); gr.addColorStop(1, 'rgba(' + col + ',0)');
    g.fillStyle = gr; g.fillRect(-1, -1, 2, 2); g.restore();
   });
  };
  draw(performance.now());
  if (paused || matchMedia('(prefers-reduced-motion: reduce)').matches) { const r = () => draw(performance.now()); addEventListener('resize', r); return () => removeEventListener('resize', r); }
  let raf = 0, last = 0;
  const loop = (t) => { raf = requestAnimationFrame(loop); if (document.hidden || t - last < 50) return; last = t; draw(t); };
  raf = requestAnimationFrame(loop);
  return () => cancelAnimationFrame(raf);
 }, [theme, paused]);
 return <><canvas className="wave" ref={ref} aria-hidden="true" /><div className="grain" aria-hidden="true" style={{backgroundImage: grainUrl(theme)}} /></>;
}

/* logo: písmeno S z OpavaGO (bílé v tmavém, černé ve světlém vzhledu) */
export const Mark = ({className}) => <svg className={className || 'brand-mark'} viewBox="-5 0 110 110" fill="none" stroke="currentColor" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M65 20H19A14 14 0 0 0 5 34V41A14 14 0 0 0 19 55H81A14 14 0 0 1 95 69V76A14 14 0 0 1 81 90H35" /><circle cx="80" cy="20" r="15" /><circle cx="20" cy="90" r="15" /></svg>;

/* načítací obrazovka je přímo v index.html (zobrazí se hned, ještě před skriptem); tady jen ukazuje průběh a zmizí */
function useSplash(ready, stage, err) {
 useEffect(() => {
  const el = document.getElementById('splash'); if (!el) return;
  const bar = el.querySelector('.splash-bar i'), st = el.querySelector('.splash-st'), btn = el.querySelector('.splash-retry');
  if (bar) bar.style.width = Math.round((stage[1] || 0) * 100) + '%';
  if (st) st.textContent = err ? 'Data se nepodařilo načíst – zkontrolujte připojení.' : stage[0] || '';
  if (btn) { btn.hidden = !err; btn.onclick = () => location.reload(); }
  if (ready) { el.classList.add('out'); const t = setTimeout(() => el.remove(), 600); return () => clearTimeout(t); }
 }, [ready, stage, err]);
}

function BottomNav({tab, onTab, depth}) {
 const ref = useRef(null), ind = useRef(null);
 useLayoutEffect(() => {
  const b = ref.current && ref.current.querySelector('button.on'); if (!ind.current) return;
  if (!b) { gsap.to(ind.current, {opacity: 0, duration: .2}); return; } /* otevřená stránka: žádná záložka není aktivní */
  gsap.to(ind.current, {x: b.offsetLeft, width: b.offsetWidth, opacity: 1, duration: .45, ease: 'power3.out'});
 }, [tab, depth]);
 return <nav className="bnav" ref={ref} aria-label="Hlavní nabídka">
  <span className="bnav-ind" ref={ind} />
  {TABS.map(([k, label, ic]) => <button key={k} className={tab === k && !depth ? 'on' : ''} onClick={() => onTab(k)} aria-current={tab === k ? 'page' : undefined}><Ic n={ic} /><span>{label}</span></button>)}
 </nav>;
}

function TopBar({onSettings, onWx, onAlerts}) {
 useMGEvent(['wx', 'alerts']);
 const w = MG.app.wx, n = ALERTS.active().length;
 return <header className="topbar">
  <button className="brand" onClick={() => window.dispatchEvent(new CustomEvent('mhdgo-home'))} aria-label="mhdGO – domů"><Mark /><span><b>mhd</b><em>GO</em></span></button>
  <span className="sp" />
  <LiveDot />
  <button className="ib" onClick={onAlerts} aria-label="Upozornění" title="Upozornění na spojení"><Ic n="fa-bell" s={n ? 'solid' : 'regular'} />{n ? <span className="badge">{n}</span> : null}</button>
  {w ? <button className="wxchip" onClick={onWx} title={'Počasí: ' + w.txt}><Ic n={w.ic} />{w.t}°</button> : null}
  <button className="ib hide-sm" onClick={onSettings} aria-label="Nastavení" title="Nastavení"><Ic n="fa-sliders" /></button>
 </header>;
}

export default function App() {
 const [ready, setReady] = useState(false), [stage, setStage] = useState(['Spouštím…', .05]), [err, setErr] = useState(false);
 const [tab, setTab] = useState(() => { const t = MG.store.get('v2-tab', 'home'); return TABS.some(x => x[0] === t) && t !== 'map' ? t : 'home'; });
 const [stack, setStack] = useState([]);
 const [search, setSearch] = useState({mode: 'conn', from: null, to: null, when: null, res: null, sel: 0, filt: {}, stopQ: null});
 const [mapOverlay, setMapOverlay] = useState(null);
 const [themePref] = useStored('v2-theme2', 'auto');
 const [sysDark, setSysDark] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches);
 useEffect(() => { const mq = matchMedia('(prefers-color-scheme: dark)'), f = e => setSysDark(e.matches); mq.addEventListener ? mq.addEventListener('change', f) : mq.addListener(f); return () => { mq.removeEventListener ? mq.removeEventListener('change', f) : mq.removeListener(f); }; }, []);
 const theme = themePref === 'light' || themePref === 'dark' ? themePref : sysDark ? 'dark' : 'light';
 const lenis = useRef(null), main = useRef(null);
 useMGEvent(['favs', 'me']);
 useSplash(ready, stage, err);

 /* start: data celé ČR, poloha, počasí */
 useEffect(() => {
  boot((t, p) => setStage([t, p])).then(() => { setReady(true); setTimeout(() => setStage(['', 1]), 0); ALERTS.start(); ACCT.start(); }).catch(e => { MG.err('boot', e); setErr(true); });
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

 const push = useCallback((page) => { history.pushState({p: page.type}, ''); setStack(s => [...s, page]); }, []);
 const pop = useCallback(() => { if (history.state && history.state.p) history.back(); else setStack(s => s.slice(0, -1)); }, []);
 const goTab = useCallback((k) => { if (stack.length) { const n = stack.length; setStack([]); try { history.go(-n); } catch (_) {} } setTab(k); }, [stack.length]);
 const nav = {
  tab, setTab: goTab, push, pop, search, setSearch, mapOverlay,
  openStop: (g) => { push({type: 'stop', g}); },
  /* Odjezdy: nejbližší zastávka podle polohy, nebo si uživatel najde vlastní (jako v OpavaGO) */
  openDeps: () => { push({type: 'stop', g: null, near: true}); },
  openConnDetail: (i) => { setSearch(s => ({...s, sel: i})); push({type: 'conn', i}); },
  connTo: (to, from) => { setSearch(s => ({...s, mode: 'conn', to: to || s.to, from: from || s.from || (geo.me ? {kind: 'me', name: 'Moje poloha', lat: geo.me.lat, lon: geo.me.lon} : null), res: null, go: Date.now()})); goTab('search'); },
  openMap: (ov) => { setMapOverlay(ov ? {...ov, at: Date.now()} : null); goTab('map'); },
  openAI: (q) => push({type: 'ai', q}),
  open: (type, extra) => push({type, ...(extra || {})})
 };
 let page = null;
 if (top) {
  const P = {stop: StopBoard, conn: ConnDetail, ai: Advisor, wx: Weather, tix: Tickets, set: Settings, alerts: Alerts, acct: Account}[top.type];
  page = P ? <P key={top.type + (top.g != null ? top.g : 'n') + (top.i || '')} {...top} /> : null;
 } else {
  page = {home: <Home />, search: <Search />, map: <MapScreen overlay={mapOverlay} />, favs: <Favorites />, more: <More />}[tab];
 }
 const isMap = !top && tab === 'map';
 return <Nav.Provider value={nav}>
  <Wave theme={theme} paused={isMap} />
  <ClickSpark sparkColor={theme === 'dark' ? '#f2a15c' : '#c86a24'} sparkSize={9} sparkRadius={18} sparkCount={7} duration={420}>
   <div className={'app' + (isMap ? ' is-map' : '')}>
    {!isMap ? <TopBar onSettings={() => push({type: 'set'})} onWx={() => push({type: 'wx'})} onAlerts={() => push({type: 'alerts'})} /> : null}
    <main ref={main} className={'main' + (isMap ? ' full' : '')}>{ready ? page : null}</main>
    <BottomNav tab={tab} onTab={goTab} depth={stack.length} />
   </div>
  </ClickSpark>
 </Nav.Provider>;
}
