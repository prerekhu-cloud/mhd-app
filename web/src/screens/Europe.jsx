/* Evropa (mimo ČR): výsledky spojení a odjezdy z okolí z Transitous – vzhled jako české karty */
import React, {useEffect, useState} from 'react';
import {MG, fmtDur, fmtDist, walkMin} from '../core.js';
import {Ic, LineBadge, Empty, Spinner, VehBadgeIc, PageHead} from '../ui.jsx';
import {useNav} from '../App.jsx';
import {useNow} from '../hooks.js';
import {euNearby, hmTz, minsTo, EU_SOURCES} from '../eu.js';
import {NAT_SRC} from '../nat.js';

/* povinné uvedení zdroje (podmínky Transitous a OpenStreetMap) */
export const EuCredit = ({src}) => { const ns = (Array.isArray(src) ? src : src ? [src] : []).filter((x, i, a) => NAT_SRC[x] && a.indexOf(x) === i);
 return <p className="eu-credit"><Ic n="fa-earth-europe" /> Spojení a odjezdy mimo ČR: <a href="https://transitous.org/" target="_blank" rel="noopener">Transitous</a> · <a href={EU_SOURCES} target="_blank" rel="noopener">zdroje dat</a> · © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>
  {ns.map(k => <React.Fragment key={k}> · {MG.tf(NAT_SRC[k].area)}: <a href={NAT_SRC[k].url} target="_blank" rel="noopener">{NAT_SRC[k].name}</a></React.Fragment>)}</p>; };

const Delay = ({rt, d}) => !rt ? <span className="dp plan" title="Bez živých dat – podle jízdního řádu">plán</span> : d > .5 ? <span className={'dp ' + (d <= 3 ? 'mid' : 'bad')}>+{d} min</span> : <span className="dp ok">včas</span>;
const tag = iso => { const m = minsTo(iso); return m <= 0 ? 'teď' : m < 90 ? 'za ' + m + ' min' : ''; };

function EuLeg({l}) {
 return <div className="eu-leg">
  <div className="cc-ride"><VehBadgeIc k={l.L.k} size="sm" /><LineBadge L={l.L} bare /><span className="cc-rt">{hmTz(l.dep, l.from.tz)} {l.from.name} <Ic n="fa-arrow-right" /> {hmTz(l.arr, l.to.tz)} {l.to.name}</span><Delay rt={l.rt} d={l.dDep} /></div>
 </div>;
}

function EuDetail({it}) {
 return <div className="eu-det">
  {it.legs.map((l, i) => l.walk ? (l.dur > 0 ? <div key={i} className="eu-walk"><Ic n="fa-person-walking" /> {l.to.name ? 'Pěšky na ' + l.to.name : 'Pěšky do cíle'} · {l.dur} min{l.dist ? ' · ' + fmtDist(l.dist) : ''}</div> : null) :
   <div key={i} className="eu-ride" style={{'--lc': l.L.c}}>
    <div className="eu-rh"><VehBadgeIc k={l.L.k} size="sm" /><LineBadge L={l.L} bare /><span className="eu-head">{l.head ? 'směr ' + l.head : ''}</span><Delay rt={l.rt} d={l.dDep} /></div>
    <div className="eu-st"><b>{hmTz(l.dep, l.from.tz)}</b><span>{l.from.name}{l.from.track ? <small> · nástupiště {l.from.track}</small> : null}</span></div>
    {l.stops.length ? <details className="eu-mid"><summary>{MG.tf(l.stops.length === 1 ? '{0} mezizastávka' : l.stops.length < 5 ? '{0} mezizastávky' : '{0} mezizastávek', l.stops.length)}</summary>{l.stops.map((s, k) => <div key={k} className="eu-st mid"><b>{hmTz(s.t, s.tz)}</b><span>{s.name}</span></div>)}</details> : null}
    <div className="eu-st"><b>{hmTz(l.arr, l.to.tz)}</b><span>{l.to.name}{l.to.track ? <small> · nástupiště {l.to.track}</small> : null}</span></div>
    {l.agency ? <small className="eu-ag">{l.url ? <a href={l.url} target="_blank" rel="noopener">{l.agency}</a> : l.agency}</small> : null}
   </div>)}
 </div>;
}

/* karta spojení mimo ČR – klepnutí otevře detail jako u českých spojení */
export function EuCard({it, from, to}) {
 useNow(30000);
 const nav = useNav(), f = it.rides[0], z = it.rides[it.rides.length - 1];
 const tz0 = f ? f.from.tz : null, tz1 = z ? z.to.tz : null, tg = tag(it.dep);
 const go = () => nav.open('euconn', {it, from, to});
 return <div className="ccard eu">
  <div role="button" tabIndex={0} className="eu-hit" onClick={go} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } }}>
   <div className="cc-top">
    <div className="cc-t">{tg ? <small className="cc-tag">{tg}</small> : null}<b>{hmTz(it.dep, tz0)}</b><i>–</i><b>{hmTz(it.arr, tz1)}</b></div>
    <div className="cc-d"><b>{fmtDur(it.dur)}</b><small>{it.xfers ? MG.tf('{0}× přestup', it.xfers) : 'přímo'}</small></div>
   </div>
   <div className="cc-legs">{it.rides.map((l, i) => <EuLeg key={i} l={l} />)}</div>
  </div>
  <div className="cc-foot"><span className="cc-walk">{it.walk ? <><Ic n="fa-person-walking" /> {MG.tf('{0} min pěšky', it.walk)}</> : null}</span>{it.src && NAT_SRC[it.src] ? <span className="eu-src" title={MG.tf('Spojení přímo z oficiálního zdroje: {0}', NAT_SRC[it.src].name)}><Ic n="fa-circle-check" /> {NAT_SRC[it.src].name}</span> : null}<button className="eu-more" onClick={go}>Detail <Ic n="fa-chevron-right" /></button></div>
 </div>;
}

/* detail spojení mimo ČR: stejná stránka jako u českých spojení – hlavička, trasa na mapě, jízdy se zastávkami */
export default function EuConnDetail({it, from, to}) {
 const nav = useNav(); useNow(30000);
 if (!it) return null;
 const f = it.rides[0], z = it.rides[it.rides.length - 1], tz0 = f ? f.from.tz : null, tz1 = z ? z.to.tz : null;
 const w0 = it.legs[0] && it.legs[0].walk ? it.legs[0].dur : 0, leave = f && w0 > 0 ? new Date(new Date(f.dep).getTime() - (w0 + 1) * 60000).toISOString() : null, mIn = leave ? minsTo(leave) : null;
 const map = () => nav.openMap({eu: {it, from, to}});
 return <div className="page conn eu-conn">
  <PageHead eyebrow={(from && from.name ? from.name : '') + ' → ' + (to && to.name ? to.name : '')} title={hmTz(it.dep, tz0) + ' – ' + hmTz(it.arr, tz1)} onClose={nav.pop}
   sub={fmtDur(it.dur) + ' · ' + (it.xfers ? MG.tf('{0}× přestup', it.xfers) : MG.tf('přímo'))}
   actions={<button className="ib" title="Na mapě" aria-label="Na mapě" onClick={map}><Ic n="fa-map" /></button>} />
  <div className="map-btns"><button className="btn pink" onClick={map}><Ic n="fa-map-location-dot" /> Ukázat trasu na mapě</button><button className="btn fly-b" onClick={() => nav.openMap({eu: {it, from, to}, fly: 1})} title="Průlet trasou: pěšky na zastávku, jízda a pěšky do cíle"><Ic n="fa-play" /> Průlet</button></div>
  {leave ? <div className="leave"><Ic n="fa-person-walking" /><span>Vyjděte v <b>{hmTz(leave, tz0)}</b>{mIn >= 0 && mIn < 120 ? (mIn === 0 ? ' – teď' : ' – za ' + mIn + ' min') : ''}</span></div> : null}
  <EuDetail it={it} />
  <EuCredit src={it.src} />
 </div>;
}

export function EuResults({r, busy, onMore}) {
 if (!r) return null;
 return <div className="results eu-res">
  <div className="eu-note"><Ic n="fa-earth-europe" /> Cesta mimo ČR – spojení z evropských jízdních řádů</div>
  {r.its.length ? <div className="list">{r.its.map(it => <EuCard key={it.key} it={it} from={r.from} to={r.to} />)}</div> : <Empty icon="fa-route" title="Spojení nenalezeno">Zkus jiný čas nebo bližší místo.</Empty>}
  {r.next ? <button className="more-btn" disabled={busy} onClick={() => onMore(r.next)}>{busy ? <span className="spin" /> : <Ic n="fa-angles-down" />} Další spoje</button> : null}
  <EuCredit src={r.its.map(it => it.src)} />
 </div>;
}

/* odjezdy z okolí mimo ČR */
export function EuNearby({me, n}) {
 useNow(30000);
 const [st, setSt] = useState(null), [err, setErr] = useState(''), [open, setOpen] = useState(null);
 useEffect(() => { let ok = true; setErr(''); euNearby(me.lat, me.lon, 800).then(r => ok && setSt(r)).catch(() => ok && setErr('Odjezdy se nepodařilo načíst')); return () => { ok = false; }; }, [Math.round(me.lat * 1000), Math.round(me.lon * 1000)]);
 if (err) return <Empty icon="fa-earth-europe" title={err}>Zkontrolujte připojení k internetu.</Empty>;
 if (!st) return <Spinner label="Hledám zastávky v okolí…" />;
 if (!st.length) return <Empty icon="fa-map-pin" title="V okolí není zastávka">Do 800 m tu teď nic nejede.</Empty>;
 return <div className="list eu-near">
  {st.slice(0, n || 6).map(g => {
   const deps = g.deps.filter(d => minsTo(d.t) >= -1);
   return <div key={g.id} className="scard eu-stop">
    <button className="scard-in" onClick={() => setOpen(open === g.id ? null : g.id)}>
     <span className="scard-ic"><Ic n="fa-location-dot" /></span>
     <span className="scard-tx"><b>{g.name}</b><span className="dchips">{deps.slice(0, 4).map((d, i) => <span key={i} className="dchip"><LineBadge L={d.L} /><b className={d.rt && d.d > .5 ? 'late' : ''}>{minsTo(d.t) <= 0 ? 'teď' : minsTo(d.t) + ' min'}</b></span>)}</span></span>
     <span className="scard-d"><Ic n="fa-person-walking" />{walkMin(g.dist)} min<small>{fmtDist(g.dist)}</small></span>
    </button>
    {open === g.id ? <div className="eu-deps">{deps.slice(0, 16).map((d, i) => <div key={i} className="eu-dep"><b>{hmTz(d.t, d.tz)}</b><LineBadge L={d.L} /><span>{d.head}{d.track ? <small> · {d.track}</small> : null}</span><Delay rt={d.rt} d={d.d} /></div>)}</div> : null}
   </div>;
  })}
  <EuCredit />
 </div>;
}
