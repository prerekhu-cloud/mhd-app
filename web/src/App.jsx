/* mhdGO 2 – kostra: záložky jako v OpavaGO na mobilu (Jízda, Hledat, Mapa, Oblíbené, Více),
   podstránky (odjezdy, detail spojení, rádce…) ve vlastním zásobníku s tlačítkem Zpět. */
import React, {createContext, useContext, useEffect, useLayoutEffect, useRef, useState, useCallback} from 'react';
import Lenis from 'lenis';
import 'lenis/dist/lenis.css';
import {gsap} from 'gsap';
import {MG, D, C, LV, boot, geo, ctx, setFocus} from './core.js';
import {Ic, LiveDot, Spinner} from './ui.jsx';
import ClickSpark from './bits/ClickSpark.jsx';
import SplitText from './bits/SplitText.jsx';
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
import {useMGEvent, useStored} from './hooks.js';

export const Nav = createContext(null);
export const useNav = () => useContext(Nav);

const TABS = [['home', 'Jízda', 'fa-bus-simple'], ['search', 'Hledat', 'fa-magnifying-glass'], ['map', 'Mapa', 'fa-map'], ['favs', 'Oblíbené', 'fa-star'], ['more', 'Více', 'fa-ellipsis']];

/* tmavý vzhled: rozostřená modro-oranžová vlna se zrnem, pomalu se vlní (GSAP) */
function Glow() {
 const ref = useRef(null);
 useEffect(() => {
  if (!ref.current || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const [a, b, c] = ref.current.children;
  const tl = gsap.timeline({repeat: -1, yoyo: true, defaults: {duration: 9, ease: 'sine.inOut'}});
  tl.to(a, {x: 36, y: -24, rotation: -22}, 0).to(b, {x: -34, y: 20, rotation: -40}, 0).to(c, {x: -26, y: 30, rotation: -12, scale: 1.08}, 0);
  return () => tl.kill();
 }, []);
 return <><div className="glow" ref={ref} aria-hidden="true"><i className="g1" /><i className="g2" /><i className="g3" /></div><div className="grain" aria-hidden="true" /></>;
}

export const Mark = () => <svg className="brand-mark" viewBox="0 0 24 24" aria-hidden="true"><circle cx="6" cy="17.5" r="3.2" fill="none" stroke="currentColor" strokeWidth="2" /><circle cx="18" cy="6.5" r="3.2" fill="currentColor" /><path d="M6 14.3C6 8.5 18 15.5 18 9.7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>;

function Splash({stage, pct, err}) {
 return <div className="splash">
  <div className="splash-in">
   <div className="splash-logo"><SplitText text="mhdGO" tag="div" className="splash-name" delay={60} duration={.9} effect="rise" trigger="load" /></div>
   <div className="splash-sub">doprava v celé České republice</div>
   <div className="splash-bar"><i style={{width: Math.round((pct || 0) * 100) + '%'}} /></div>
   <div className="splash-st">{err ? 'Data se nepodařilo načíst – zkontroluj připojení.' : stage}</div>
   {err ? <button className="btn" onClick={() => location.reload()}>Zkusit znovu</button> : null}
  </div>
 </div>;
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

function TopBar({onSettings, onWx}) {
 useMGEvent('wx');
 const w = MG.app.wx;
 return <header className="topbar">
  <button className="brand" onClick={() => window.dispatchEvent(new CustomEvent('mhdgo-home'))} aria-label="mhdGO – domů"><Mark /><span><b>mhd</b><em>GO</em></span></button>
  <span className="sp" />
  <LiveDot />
  {w ? <button className="wxchip" onClick={onWx} title={'Počasí: ' + w.txt}><Ic n={w.ic} />{w.t}°</button> : null}
  <button className="ib" onClick={onSettings} aria-label="Nastavení" title="Nastavení"><Ic n="fa-sliders" /></button>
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

 /* start: data celé ČR, poloha, počasí */
 useEffect(() => {
  boot((t, p) => setStage([t, p])).then(() => { setReady(true); setTimeout(() => setStage(['', 1]), 0); }).catch(e => { MG.err('boot', e); setErr(true); });
  (async () => { try { if (navigator.permissions) { const p = await navigator.permissions.query({name: 'geolocation'}); geo.perm = p.state; } } catch (_) {} if (geo.perm !== 'denied') geo.locate(); })();
 }, []);
 /* počasí do hlavičky (sdílené jádro) */
 useEffect(() => {
  if (!ready) return;
  const load = async () => { try { const p = C.wxPlace(); const j = await C.weather(p.lat, p.lon), c = j.current; MG.app.wxData = j; MG.app.wx = {t: Math.round(c.temperature_2m), code: c.weather_code, txt: C.wxText(c.weather_code), ic: C.wxIc(c.weather_code, c.is_day), kind: C.wxKind(c.weather_code)}; MG.emit('wx'); } catch (e) { MG.err('wx', e); } };
  load(); const t = setInterval(load, 15 * 60000); const onMe = () => { if (!MG.app.wx) load(); }; MG.on('me', onMe);
  return () => { clearInterval(t); MG.off('me', onMe); };
 }, [ready]);
 /* plynulé posouvání (Lenis) */
 useEffect(() => {
  const l = lenis.current = new Lenis({autoRaf: true, lerp: .12, smoothWheel: true, syncTouch: false});
  return () => { l.destroy(); lenis.current = null; };
 }, []);
 useEffect(() => { document.documentElement.dataset.theme = theme; const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = theme === 'dark' ? '#000000' : '#f6f6f6'; MG.emit('theme', theme); }, [theme]);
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
  const P = {stop: StopBoard, conn: ConnDetail, ai: Advisor, wx: Weather, tix: Tickets, set: Settings}[top.type];
  page = P ? <P key={top.type + (top.g != null ? top.g : 'n') + (top.i || '')} {...top} /> : null;
 } else {
  page = {home: <Home />, search: <Search />, map: <MapScreen overlay={mapOverlay} />, favs: <Favorites />, more: <More />}[tab];
 }
 const isMap = !top && tab === 'map';
 return <Nav.Provider value={nav}>
  <Glow />
  <ClickSpark sparkColor={theme === 'dark' ? '#f2a15c' : '#f73b20'} sparkSize={9} sparkRadius={18} sparkCount={7} duration={420}>
   <div className={'app' + (isMap ? ' is-map' : '')}>
    {!isMap ? <TopBar onSettings={() => push({type: 'set'})} onWx={() => push({type: 'wx'})} /> : null}
    <main ref={main} className={'main' + (isMap ? ' full' : '')}>{ready ? page : null}</main>
    <BottomNav tab={tab} onTab={goTab} depth={stack.length} />
   </div>
  </ClickSpark>
  {!ready ? <Splash stage={stage[0]} pct={stage[1]} err={err} /> : null}
 </Nav.Provider>;
}
