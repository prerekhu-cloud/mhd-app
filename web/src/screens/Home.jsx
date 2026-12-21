/* Jízda – úvodní obrazovka bez mapy: „Kam jedete?“, rychlé volby (Odjezdy, Mapa, pan Linka), Oblíbené / V okolí (jako OpavaGO na mobilu) */
import {euOn, inCZ} from '../eu.js';
import {EuNearby} from './Europe.jsx';
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {MG, D, C, geo, stIcon, fmtDist, walkMin, setFocus, ctx} from '../core.js';
import {Ic, LineBadge, Seg, Empty, Spinner, useStagger, until} from '../ui.jsx';
import PlaceInput from '../PlaceInput.jsx';
import {useNav} from '../App.jsx';
import {useMGEvent, useNow, useStored} from '../hooks.js';
import Counter from '../bits/Counter.jsx';
import SplitText from '../bits/SplitText.jsx';
import SpotlightCard from '../bits/SpotlightCard.jsx';
import {townAt} from '../towns.js';
import {favLines, favConns, FavLineCard, FavConnCard, StopDepRows} from './FavExtra.jsx';

const isDark = () => document.documentElement.dataset.theme === 'dark';
const DOW = ['neděle', 'pondělí', 'úterý', 'středa', 'čtvrtek', 'pátek', 'sobota'];
export const Arrow = ({className}) => <svg className={'arrow ' + (className || '')} viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 17.5 17.5 6.5M8.5 6.5h9v9" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>;

/* obec (město nebo vesnice), ve které uživatel je – podle nejbližších zastávek, bez internetu */
let townMemo = null;
function useMyTown() {
 useMGEvent('me');
 const [t, setT] = useState(() => townMemo && townMemo.city);
 const me = geo.me;
 useEffect(() => {
  if (!me) return;
  if (townMemo && MG.dist(me.lat, me.lon, townMemo.lat, townMemo.lon) < 300) { setT(townMemo.city); return; }
  let live = true;
  townAt(me.lat, me.lon).then(r => { if (!r || !r.city) return; townMemo = {lat: me.lat, lon: me.lon, city: r.city}; if (live) setT(r.city); }).catch(() => {});
  return () => { live = false; };
 }, [me && Math.round(me.lat * 300), me && Math.round(me.lon * 200)]);
 return me ? t : null;
}

/* hlavička úvodu (podle přiloženého obrázku): velké tenké verzálky „Kam jedete?“; na telefonu na výšku jen malá, aby bylo hned vidět hledání a zastávky */
function Hero() {
 const nav = useNav(); useNow(1000); useMGEvent('wx');
 const p = MG.pragueParts(MG.now()), w = MG.app.wx, town = useMyTown();
 const dow = DOW[new Date(p.ymd + 'T12:00:00Z').getUTCDay()];
 /* v jiném jazyce den a datum podle Intl (česky beze změny) */
 const dl = MG.lang && MG.lang !== 'cs' ? MG.dayFmt(p.ymd, {weekday: 'long', day: 'numeric', month: 'numeric'}) : null;
 return <section className="hero" aria-label="Kam jedete?">
  <div className="hero-mini">{dl ? <span className="notranslate">{dl}</span> : <span>{dow} {p.d}. {p.mo}.</span>}<b>{p.h}:{MG.pad(p.mi)}</b>{town ? <span className="hero-town"><Ic n="fa-location-dot" /> {town}</span> : null}{w ? <button onClick={() => nav.open('wx')} style={{color: 'inherit', letterSpacing: 'inherit', fontSize: 'inherit'}}><Ic n={w.ic} /> {w.t} °C</button> : null}</div>
  <div className="hero-top">
   {dl ? <span className="notranslate">{dl}</span> : <span>{dow} {p.d}. {p.mo}.</span>}{town ? <span className="hero-town"><Ic n="fa-location-dot" /> {town}</span> : null}
   <button className="hero-arrow" onClick={() => nav.setTab('search')} aria-label="Hledat spojení" title="Hledat spojení"><Arrow /></button>
  </div>
  <SplitText text={greet()} tag="div" className="hero-hi" delay={35} duration={.7} effect="rise" textAlign="left" trigger="load" />
  <h1 className="hero-q">Kam <br />jedete?</h1>
  <div className="hero-foot">
   <span className="hero-clock" aria-label={'Je ' + p.h + ':' + MG.pad(p.mi)}><Counter value={p.h} minDigits={2} fontSize={14} fontWeight="inherit" duration={.7} motionBlur={false} intro={false} />:<Counter value={p.mi} minDigits={2} fontSize={14} fontWeight="inherit" duration={.7} motionBlur={false} intro={false} /></span>
   <button onClick={() => nav.open('wx')}>{w ? <><Ic n={w.ic} /> {w.t} °C · {w.txt}</> : 'Počasí'}</button>
  </div>
 </section>;
}

function greet() { const h = MG.pragueParts(MG.now()).h; return h < 5 ? 'Dobrou noc' : h < 10 ? 'Dobré ráno' : h < 18 ? 'Dobrý den' : 'Dobrý večer'; }

/* řádek nejbližších odjezdů zastávky (čipy linka + minuty), se zpožděním */
export function DepChips({g, n}) {
 useMGEvent('live'); useNow(15000);
 if (!D.st.has(g)) return <small className="mut">odjezdy po klepnutí</small>;
 const c = C.clk(), items = C.depItems(g, {limit: n || 4, horizon: 75});
 if (!items.length) return <small className="mut">teď odsud nic nejede</small>;
 return <span className="dchips">{items.map(({d, x, exp}, i) => <span key={i} className="dchip"><LineBadge L={d.L} p={d.p} j={d.j} /><b className={x && x.d > .5 ? 'late' : ''}>{until(exp, c.m)}</b></span>)}</span>;
}

export function StopCard({s, dist, onClick}) {
 return <SpotlightCard className="scard" spotlightColor={isDark() ? "rgba(242,161,92,.18)" : "rgba(200,106,36,.10)"} theme={isDark() ? "dark" : "light"} intensity={.12}>
  <button className="scard-in" onClick={onClick}>
   <span className="scard-ic"><Ic n={stIcon(s.m || 0)} /></span>
   <span className="scard-tx"><b>{s.name}</b><DepChips g={s.g} /></span>
   {dist != null ? <span className="scard-d"><Ic n="fa-person-walking" />{walkMin(dist)} min<small>{fmtDist(dist)}</small></span> : null}
   <Ic n="fa-chevron-right" className="chev" />
  </button>
 </SpotlightCard>;
}

function Nearby() {
 const nav = useNav(); useMGEvent('me');
 const [near, setNear] = useState(null), ref = useRef(null);
 useEffect(() => { if (!geo.me) { setNear(null); return; } let ok = true; C.nearestStops(geo.me.lat, geo.me.lon, 7, 1600).then(n => ok && setNear(n)); return () => { ok = false; }; }, [geo.me && Math.round(geo.me.lat * 2000), geo.me && Math.round(geo.me.lon * 2000)]);
 useEffect(() => { if (near) setFocus(near.map(([, s]) => [s.lat, s.lon])); }, [near]);
 useStagger(ref, [near && near.length]);
 if (!geo.me) return <Empty icon="fa-location-crosshairs" title="Zastávky v okolí" action={<button className="btn pink" onClick={() => geo.locate()}><Ic n="fa-location-arrow" /> Povolit polohu</button>}>{geo.perm === 'denied' ? 'Přístup k poloze je zakázaný – povol ho v nastavení prohlížeče, nebo napiš, kam jedeš.' : 'Povol polohu a uvidíš nejbližší zastávky s odjezdy.'}</Empty>;
 if (!near) return <Spinner label="Hledám zastávky v okolí…" />;
 if (!near.length) return euOn() && !inCZ(geo.me) ? <EuNearby me={geo.me} /> : <Empty icon="fa-map-pin" title="V okolí není zastávka">Do 1,6 km tu nic nejezdí.</Empty>;
 return <div className="list" ref={ref}>{near.map(([d, s]) => <StopCard key={s.g} s={s} dist={d} onClick={() => nav.openStop(s.g)} />)}</div>;
}

function FavList() {
 const nav = useNav(); useMGEvent('favs');
 const F = C.favs(), FL = favLines(), FC = favConns(), ref = useRef(null);
 useStagger(ref, [F.length + FL.length + FC.length]);
 if (!F.length && !FL.length && !FC.length) return <Empty icon="fa-star" title="Zatím žádná oblíbená místa" action={<button className="btn pink" onClick={() => nav.setTab('favs')}><Ic n="fa-plus" /> Přidat Domů nebo Práci</button>}>Ulož si Domů, Práci, zastávku, linku nebo spojení – nejbližší odjezd pak uvidíš hned tady.</Empty>;
 return <div className="list" ref={ref}>{FC.slice(0, 3).map(f => <FavConnCard key={f.id} f={f} />)}{FL.slice(0, 4).map(f => <FavLineCard key={f.id} f={f} />)}{F.slice(0, 6).map((f, i) => {
  const sem = <button className="btn sm pink" onClick={async () => nav.connTo({kind: 'fav', name: f.label, lat: f.lat, lon: f.lon, st: f.st}, await C.mePoint())}><Ic n="fa-route" /> Sem</button>;
  /* oblíbená zastávka: rovnou nejbližší odjezdy z ní */
  if (f.st != null) return <div key={i} className="fcard big flc fst">
   <div className="flc-top"><span className="fcard-ic"><Ic n={f.icon || 'fa-star'} /></span>
    <button className="fcard-tx" style={{textAlign: 'left'}} onClick={() => nav.openStop(f.st)}><b>{f.label}</b>{f.label !== f.name ? <small>{f.name}</small> : <small>odjezdy ze zastávky</small>}</button>{sem}</div>
   <StopDepRows g={f.st} lat={f.lat} lon={f.lon} />
  </div>;
  return <div key={i} className="fcard">
   <span className="fcard-ic"><Ic n={f.icon || 'fa-star'} /></span>
   <span className="fcard-tx"><b>{f.label}</b><small>{f.name}</small></span>{sem}
  </div>;
 })}</div>;
}

export default function Home() {
 const nav = useNav();
 const [from, setFrom] = useState(null), [editFrom, setEditFrom] = useState(false), [to, setTo] = useState(null);
 const [tab, setTab] = useStored('v2-home-tab', 'near');
 const fref = useRef(null);
 useStagger(fref, []);
 return <div className="home">
  <Hero />
  <section className="card plan">
   <div className="plan-from">
    <Ic n="fa-location-arrow" /><span>Odkud: <b>{from ? from.name : 'moje poloha'}</b></span>
    <button className="link" onClick={() => setEditFrom(v => !v)}>{editFrom ? 'hotovo' : 'změnit'}</button>
   </div>
   {editFrom ? <PlaceInput value={from} me placeholder="Odkud – zastávka nebo adresa" onPick={r => { setFrom(r.kind === 'me' ? null : r); setEditFrom(false); }} autoFocus /> : null}
   <PlaceInput value={to} go placeholder="Kam? Obec, zastávka, adresa" icon={<Ic n="fa-location-dot" />} onPick={r => { setTo(r); setTimeout(() => nav.connTo(r, from || undefined), 60); }} />
  </section>
  <nav className="feats" ref={fref} aria-label="Rychlé volby">
   <button className="feat green" onClick={() => nav.openDeps()}><span className="feat-ic"><Ic n="fa-clock" /></span><span><b>Odjezdy</b></span></button>
   <button className="feat blue" onClick={() => nav.openMap(null)}><span className="feat-ic"><Ic n="fa-map" /></span><span><b>Mapa</b></span></button>
   <button className="feat linka" onClick={() => nav.openAI()}><span className="feat-ic"><Ic n="fa-lightbulb" /></span><span><b>Pan Linka</b></span></button>
  </nav>
  <div className="home-side">
   <Seg className="home-seg" items={[['fav', 'Oblíbené', 'fa-star'], ['near', 'V okolí', 'fa-location-crosshairs']]} value={tab} onChange={setTab} />
   {/* posouvá se jen seznam, ne celá úvodní obrazovka */}
   <div className="home-scroll" data-lenis-prevent>{tab === 'near' ? <Nearby /> : <FavList />}</div>
  </div>
 </div>;
}

