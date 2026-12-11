/* Jízda – úvodní obrazovka bez mapy: hodiny (inspirace ciferníkem), „Kam jedete?“, Oblíbené / V okolí (jako OpavaGO na mobilu) */
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {MG, D, C, geo, stIcon, fmtDist, walkMin, setFocus, ctx} from '../core.js';
import {Ic, LineBadge, Seg, Empty, Spinner, useStagger, until} from '../ui.jsx';
import PlaceInput from '../PlaceInput.jsx';
import {useNav} from '../App.jsx';
import {useMGEvent, useNow, useStored} from '../hooks.js';
import Counter from '../bits/Counter.jsx';
import SplitText from '../bits/SplitText.jsx';
import SpotlightCard from '../bits/SpotlightCard.jsx';
import Magnet from '../bits/Magnet.jsx';

const DOW = ['NE', 'PO', 'ÚT', 'ST', 'ČT', 'PÁ', 'SO'];
export function Clock() {
 useNow(1000); useMGEvent('wx');
 const p = MG.pragueParts(MG.now()), w = MG.app.wx;
 const hh = String(p.h).padStart(2, '0'), mm = String(p.mi).padStart(2, '0');
 const dow = DOW[new Date(p.ymd + 'T12:00:00Z').getUTCDay()];
 return <section className="hero" aria-label={'Je ' + hh + ':' + mm}>
  <div className="hero-ghost" aria-hidden="true"><span>{hh}</span><span>{mm}</span></div>
  <div className="hero-grid">
   <div className="hero-h"><Counter value={p.h} minDigits={2} fontSize={92} fontWeight={300} textColor="var(--pink)" duration={.8} motionBlur={false} intro={false} /></div>
   <div className="hero-line" />
   <div className="hero-r">
    <button className="hero-lab" onClick={() => window.dispatchEvent(new CustomEvent('mhdgo-open', {detail: 'wx'}))}>
     <small>POČASÍ</small><b>{w ? w.t + '°' : '–'}</b>
    </button>
    <div className="hero-m"><Counter value={p.mi} minDigits={2} fontSize={92} fontWeight={300} textColor="var(--pink)" duration={.8} motionBlur={false} intro={false} /></div>
    <div className="hero-lab"><b>{p.d}. {p.mo}.</b><b>{dow}</b></div>
   </div>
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
 return <SpotlightCard className="scard" spotlightColor="rgba(255,179,184,.22)" theme="dark" intensity={.12}>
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
 if (!near.length) return <Empty icon="fa-map-pin" title="V okolí není zastávka">Do 1,6 km tu nic nejezdí.</Empty>;
 return <div className="list" ref={ref}>{near.map(([d, s]) => <StopCard key={s.g} s={s} dist={d} onClick={() => nav.openStop(s.g)} />)}</div>;
}

function FavList() {
 const nav = useNav(); useMGEvent('favs');
 const F = C.favs(), ref = useRef(null);
 useStagger(ref, [F.length]);
 if (!F.length) return <Empty icon="fa-star" title="Zatím žádná oblíbená místa" action={<button className="btn pink" onClick={() => nav.setTab('favs')}><Ic n="fa-plus" /> Přidat Domů nebo Práci</button>}>Ulož si Domů, Práci nebo zastávku – spojení pak najdeš jedním klepnutím.</Empty>;
 return <div className="list" ref={ref}>{F.slice(0, 6).map((f, i) => <div key={i} className="fcard">
  <span className="fcard-ic"><Ic n={f.icon || 'fa-star'} /></span>
  <span className="fcard-tx"><b>{f.label}</b><small>{f.name}</small></span>
  <button className="btn sm pink" onClick={async () => nav.connTo({kind: 'fav', name: f.label, lat: f.lat, lon: f.lon, st: f.st}, await C.mePoint())}><Ic n="fa-route" /> Sem</button>
  {f.st != null ? <button className="btn sm ghost" onClick={() => nav.openStop(f.st)} aria-label="Odjezdy"><Ic n="fa-clock" s="regular" /></button> : null}
 </div>)}</div>;
}

export default function Home() {
 const nav = useNav();
 const [from, setFrom] = useState(null), [editFrom, setEditFrom] = useState(false), [to, setTo] = useState(null);
 const [tab, setTab] = useStored('v2-home-tab', 'near');
 useEffect(() => { const f = e => e.detail === 'wx' && nav.open('wx'); addEventListener('mhdgo-open', f); return () => removeEventListener('mhdgo-open', f); }, []);
 const go = async () => { const f = from || await C.mePoint(); if (!to) return; nav.connTo(to, f || undefined); };
 return <div className="home">
  <Clock />
  <section className="card plan">
   <SplitText text={greet()} tag="div" className="plan-hi" delay={35} duration={.7} effect="rise" textAlign="left" trigger="load" />
   <h2 className="plan-q">Kam jedete?</h2>
   <div className="plan-from">
    <Ic n="fa-location-arrow" /><span>Odkud: <b>{from ? from.name : 'moje poloha'}</b></span>
    <button className="link" onClick={() => setEditFrom(v => !v)}>{editFrom ? 'hotovo' : 'změnit'}</button>
   </div>
   {editFrom ? <PlaceInput value={from} me placeholder="Odkud – zastávka nebo adresa" onPick={r => { setFrom(r.kind === 'me' ? null : r); setEditFrom(false); }} autoFocus /> : null}
   <PlaceInput value={to} placeholder="Kam? Zastávka, adresa, místo" icon={<Ic n="fa-location-dot" />} onPick={r => { setTo(r); setTimeout(() => nav.connTo(r, from || undefined), 60); }} />
   <Magnet padding={40} magnetStrength={6} wrapperClassName="mag-wide"><button className="btn pink wide big" onClick={go} disabled={!to}><Ic n="fa-magnifying-glass" /> Najít spojení</button></Magnet>
  </section>
  <div className="home-side">
   <Seg className="home-seg" items={[['fav', 'Oblíbené', 'fa-star'], ['near', 'V okolí', 'fa-location-crosshairs']]} value={tab} onChange={setTab} />
   {tab === 'near' ? <Nearby /> : <FavList />}
  </div>
  <button className="ai-cta" onClick={() => nav.openAI()}>
   <span className="ai-cta-ic"><img src={LINKA_SVG} alt="" /></span>
   <span><b>Zeptej se Linky</b><small>AI rádce poradí s cestou, zpožděním i počasím</small></span>
   <Ic n="fa-arrow-right" />
  </button>
 </div>;
}

/* maskot AI rádce Linka: čelo tramvaje/autobusu s očima ve skle a sběračem – modro-růžový */
export const LINKA_SVG = 'data:image/svg+xml;utf8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><defs><linearGradient id="b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffc4c8"/><stop offset="1" stop-color="#ff8fa0"/></linearGradient></defs><path d="M60 6 L48 22 M60 6 L72 22" stroke="#ffb3b8" stroke-width="5" stroke-linecap="round"/><circle cx="60" cy="6" r="5" fill="#fff"/><rect x="18" y="22" width="84" height="88" rx="26" fill="url(#b)"/><rect x="28" y="34" width="64" height="40" rx="14" fill="#1219b8"/><circle cx="46" cy="54" r="8" fill="#fff"/><circle cx="74" cy="54" r="8" fill="#fff"/><circle cx="48" cy="56" r="4" fill="#1219b8"/><circle cx="76" cy="56" r="4" fill="#1219b8"/><path d="M48 88 Q60 97 72 88" stroke="#1219b8" stroke-width="5" fill="none" stroke-linecap="round"/><circle cx="32" cy="96" r="5" fill="#fff"/><circle cx="88" cy="96" r="5" fill="#fff"/></svg>`);
