/* Evropa (mimo ČR): výsledky spojení, detail spojení, celý spoj a odjezdy ze zastávek – vzhled i ovládání jako u českých.
   Jízdní řády jsou oficiální data jednotlivých států (dopravci a organizátoři zveřejňují GTFS); Transitous je jen skládá
   dohromady, u Švýcarska, Norska, Belgie a Londýna se ptáme i přímo národních služeb (nat.js). */
import React, {useEffect, useMemo, useState} from 'react';
import {MG, C, geo, fmtDur, fmtDist, walkMin, KIND_CZ} from '../core.js';
import {Ic, LineBadge, Empty, Spinner, VehBadgeIc, PageHead, Sheet, Chip} from '../ui.jsx';
import {useNav} from '../App.jsx';
import {useNow} from '../hooks.js';
import {euNearby, euShift, euStopTimes, euTrip, hmTz, minsTo, pragueISO, countryName, flagOf, EU_SOURCES} from '../eu.js';
import {NAT_SRC, natShift} from '../nat.js';
import {BellBtn} from './Alerts.jsx';
import {TimeSheet} from '../TimeWheel.jsx';
import {shareEu} from '../share.js';

/* země původu jízdních řádů (bez opakování) */
const dsUniq = L => { const o = []; for (const d of L || []) if (d && !o.some(x => x.c === d.c)) o.push(d); return o; };
/* povinné uvedení zdroje (podmínky Transitous a OpenStreetMap) + oficiální data jednotlivých států */
export const EuCredit = ({src, ds}) => {
 const ns = (Array.isArray(src) ? src : src ? [src] : []).filter((x, i, a) => NAT_SRC[x] && a.indexOf(x) === i), cs = dsUniq(ds);
 return <p className="eu-credit"><Ic n="fa-earth-europe" /> Jízdní řády mimo ČR: oficiální data dopravců a organizátorů jednotlivých států{cs.length ? ' (' + cs.map(d => countryName(d.c)).join(', ') + ')' : ''}.
  {ns.map(k => <React.Fragment key={k}> {MG.tf(NAT_SRC[k].area)}: <a href={NAT_SRC[k].url} target="_blank" rel="noopener">{NAT_SRC[k].name}</a>.</React.Fragment>)}
  {ns.length && !cs.length ? null : <>{' '}Spojuje <a href="https://transitous.org/" target="_blank" rel="noopener">Transitous</a> · <a href={EU_SOURCES} target="_blank" rel="noopener">zdroje dat</a> · © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a></>}</p>;
};
/* „🇦🇹 Rakousko · Railway Current Reference Data“ */
const DsTag = ({ds, nat}) => nat && NAT_SRC[nat] ? <span className="eu-ds" title={MG.tf('Spojení přímo z oficiálního zdroje: {0}', NAT_SRC[nat].name)}><Ic n="fa-circle-check" /> {NAT_SRC[nat].name}</span> :
 ds ? <span className="eu-ds" title={MG.tf('Jízdní řád: oficiální data – {0}', countryName(ds.c) + (ds.n ? ' (' + ds.n + ')' : ''))}><span className="flag">{flagOf(ds.c)}</span> {countryName(ds.c)}{ds.n ? <small> · {ds.n}</small> : null}</span> : null;

const Delay = ({rt, d}) => !rt ? <span className="dp plan" title="Bez živých dat – podle jízdního řádu">plán</span> : d > .5 ? <span className={'dp ' + (d <= 3 ? 'mid' : 'bad')}>+{d} min</span> : <span className="dp ok">včas</span>;
const tag = iso => { const m = minsTo(iso); return m < -1 ? '' : m <= 0 ? 'teď' : m < 90 ? 'za ' + m + ' min' : ''; };
/* směr bez názvu města zastávky („Wien Raxstraße“ na zastávce ve Vídni → „Raxstraße“), jako u českých odjezdů */
const shortHead = (h, stop) => { const c = (stop || '').split(/[ ,]/)[0]; return c.length > 2 && h && h.startsWith(c + ' ') && h.length > c.length + 3 ? h.slice(c.length + 1) : h; };
/* čas s přeškrtnutým plánem při zpoždění */
const Tm = ({t, st, tz}) => { const d = t && st ? Math.round((new Date(t) - new Date(st)) / 60000) : 0; return d >= 1 ? <><s>{hmTz(st, tz)}</s> {hmTz(t, tz)}</> : <>{hmTz(t, tz)}</>; };

function EuLeg({l}) {
 return <div className="eu-leg">
  <div className="cc-ride"><VehBadgeIc k={l.L.k} size="sm" /><LineBadge L={l.L} bare /><span className="cc-rt">{hmTz(l.dep, l.from.tz)} {l.from.name} <Ic n="fa-arrow-right" /> {hmTz(l.arr, l.to.tz)} {l.to.name}</span><Delay rt={l.rt} d={l.dDep} /></div>
 </div>;
}
const stopRef = p => p && (p.pid || p.id) ? {id: p.pid || p.id, name: p.name, lat: p.lat, lon: p.lon, tz: p.tz} : null;

/* jízdy spojení na časové ose (stejné třídy jako české spojení) */
function EuDetail({it, from, to, onShift, flash, busy, onTrip}) {
 const nav = useNav();
 let prevArr = null, walkBetween = 0;
 return <div className="tl eu-tl">
  {it.legs.map((l, li) => {
   if (l.walk) {
    if (!(l.dur > 0)) return null;
    const first = !it.legs.slice(0, li).some(x => !x.walk), last = !it.legs.slice(li + 1).some(x => !x.walk);
    if (!first && !last) { walkBetween += l.dur; return <div key={li} className="st xfer"><span className="st-rail" /><div className="st-b"><Ic n="fa-person-walking" /> Přestup pěšky {l.dur} min{l.dist ? ' · ' + fmtDist(l.dist) : ''}{l.from.name && l.to.name && l.from.name !== l.to.name ? ' · ' + l.from.name + ' → ' + l.to.name : ''}</div></div>; }
    const a = first ? {name: from && from.name, lat: l.from.lat, lon: l.from.lon} : {name: l.from.name, lat: l.from.lat, lon: l.from.lon}, b = last ? {name: to && to.name, lat: l.to.lat, lon: l.to.lon} : {name: l.to.name, lat: l.to.lat, lon: l.to.lon};
    return <div key={li} className="st walk"><span className="st-rail" /><div className="st-b">{last ? <Ic n="fa-flag-checkered" /> : <Ic n="fa-person-walking" />} Pěšky {l.dur} min{l.dist ? ' · ' + fmtDist(l.dist) : ''} {last ? <>do cíle <b>{to && to.name || ''}</b></> : <>na zastávku <b>{l.to.name}</b></>}
     {isFinite(a.lat) && isFinite(b.lat) ? <button className="btn xs" onClick={() => nav.openMap({walk: {from: a, to: b}})}><Ic n="fa-diamond-turn-right" /> Navigovat</button> : null}</div></div>;
   }
   let xfer = null;
   if (prevArr) { const wait = Math.round((new Date(l.dep) - new Date(prevArr)) / 60000) - walkBetween, bad = wait < 0; xfer = <div className={'st xfer' + (bad ? ' bad' : '')}><span className="st-rail" /><div className="st-b"><Ic n="fa-arrow-right-arrow-left" /> {bad ? 'Přestup nejde stihnout' : MG.tf('Přestup · čekání {0} min', Math.max(0, wait))}</div></div>; }
   prevArr = l.arr; walkBetween = 0;
   const fs = stopRef(l.from), ts = stopRef(l.to);
   return <React.Fragment key={li}>{xfer}
    <div className={'st ride' + (busy === li ? ' busy' : '')} style={{'--lc': l.L.c}}><span className="st-rail" /><div className="st-b">
     <div className="st-top"><VehBadgeIc k={l.L.k} /><LineBadge L={l.L} big bare /><span className="st-dir">{l.head ? '→ ' + l.head : ''}</span><Delay rt={l.rt} d={l.dDep} />
      {onShift ? <span className="sh"><button className={'sh-b' + (flash === li + ':-1' ? ' none' : '')} title="Předchozí spoj odsud" aria-label="Předchozí spoj" disabled={busy != null} onClick={() => onShift(li, -1)}><Ic n="fa-angles-left" /></button><button className={'sh-b' + (flash === li + ':1' ? ' none' : '')} title="Následující spoj odsud" aria-label="Následující spoj" disabled={busy != null} onClick={() => onShift(li, 1)}><Ic n="fa-angles-right" /></button></span> : null}</div>
     <div className="st-stop"><span className="tm"><Tm t={l.dep} st={l.sdep} tz={l.from.tz} /></span><b>{l.from.name}{l.from.track ? <small> · nástupiště {l.from.track}</small> : null}</b>{fs ? <button className="btn xs ghost" onClick={() => nav.open('eustop', fs)}><Ic n="fa-clock" s="regular" /> odjezdy</button> : null}</div>
     {l.stops.length ? <details className="st-mid"><summary>{MG.tf(l.stops.length === 1 ? '{0} mezizastávka' : l.stops.length < 5 ? '{0} mezizastávky' : '{0} mezizastávek', l.stops.length)} · {fmtDur(l.dur)}</summary>{l.stops.map((s, k) => <div key={k}><span className="num">{hmTz(s.t, s.tz)}</span> {s.name}</div>)}</details> : <div className="st-mid plain">{MG.tf('{0} mezizastávek', 0)} · {fmtDur(l.dur)}</div>}
     <div className="st-stop"><span className="tm"><Tm t={l.arr} st={l.sarr} tz={l.to.tz} /></span><b>{l.to.name}{l.to.track ? <small> · nástupiště {l.to.track}</small> : null}</b>{ts ? <button className="btn xs ghost" onClick={() => nav.open('eustop', ts)}><Ic n="fa-clock" s="regular" /> odjezdy</button> : null}</div>
     {(l.alerts || []).map((a, k) => <a key={'a' + k} className="dis" href={a.u || undefined} target="_blank" rel="noopener"><Ic n="fa-triangle-exclamation" /><span><b>{a.h || 'Mimořádnost'}</b>{a.d ? <small>{a.d}</small> : null}</span>{a.u ? <Ic n="fa-arrow-up-right-from-square" /> : null}</a>)}
     <div className="st-acts">
      {l.trip ? <button className="btn xs" onClick={() => onTrip(l)}><Ic n="fa-list-ol" /> Celý spoj</button> : null}
      {l.agency ? (l.url ? <a className="btn xs ghost" href={l.url} target="_blank" rel="noopener"><Ic n="fa-building" /> {l.agency}</a> : <span className="eu-ag2"><Ic n="fa-building" /> {l.agency}</span>) : null}
      <DsTag ds={l.ds} nat={!l.ds && (it.src || it.natSrc)} />
     </div>
    </div></div>
   </React.Fragment>;
  })}
 </div>;
}

/* celý spoj: všechny zastávky jízdy, nástup a výstup zvýrazněné */
function EuTripSheet({l, onClose}) {
 const nav = useNav(); useNow(20000);
 const [it, setIt] = useState(null), [err, setErr] = useState('');
 useEffect(() => { if (!l) return; let ok = true; setIt(null); setErr(''); euTrip(l.trip).then(r => ok && (r ? setIt(r) : setErr('Spoj se nepodařilo načíst'))).catch(() => ok && setErr('Spoj se nepodařilo načíst')); return () => { ok = false; }; }, [l && l.trip]);
 if (!l) return null;
 const r = it && it.rides[0];
 const all = r ? [{...r.from, t: r.dep, st: r.sdep}, ...r.stops, {...r.to, t: r.arr, st: r.sarr}] : [];
 const same = (a, b) => b && ((a.pid && a.pid === b.pid) || (a.id && a.id === b.id) || (a.name === b.name && Math.abs(new Date(a.t) - new Date(b.t)) < 120000) || (isFinite(a.lat) && MG.dist(a.lat, a.lon, b.lat, b.lon) < 60 && a.name === b.name));
 const bi = all.findIndex(s => same(s, {...l.from, t: l.dep})), ai = all.findIndex((s, k) => k > bi && same(s, {...l.to, t: l.arr}));
 const now = Date.now();
 return <Sheet open onClose={onClose} title="Celý spoj">
  <div className="trip-h"><LineBadge L={l.L} big icon /><div><b>{l.head ? '→ ' + l.head : ''}</b><small>{l.agency}{l.rt && l.dDep >= 1 ? ' · zpoždění ' + l.dDep + ' min' : ''}</small></div></div>
  {err ? <Empty icon="fa-route" title={err} /> : !r ? <Spinner label="Načítám zastávky spoje…" /> :
   <div className="trip-all">{all.map((s, k) => { const ride = bi >= 0 && k >= bi && (ai < 0 || k <= ai), past = s.t && new Date(s.t).getTime() < now - 30000;
    return <div key={k} className={'ta' + (ride ? ' ride' : '') + (past ? ' past' : '') + (k === bi ? ' on' : '') + (k === ai ? ' off' : '')} style={{'--lc': l.L.c}}>
     <span className="ta-dot" /><span className="ta-n">{s.name}{k === bi ? <em>nástup</em> : k === ai ? <em>výstup</em> : null}</span>
     <b className="num"><Tm t={s.t} st={s.st} tz={s.tz} /></b>
    </div>; })}</div>}
  {r ? <button className="btn wide" onClick={() => { onClose(); nav.openMap({eu: {it, from: r.from, to: r.to}}); }}><Ic n="fa-map" /> Trasa na mapě</button> : null}
  <EuCredit ds={[l.ds]} />
 </Sheet>;
}

/* karta spojení mimo ČR – klepnutí otevře detail jako u českých spojení */
export function EuCard({it, from, to}) {
 useNow(30000);
 const nav = useNav(), f = it.rides[0], z = it.rides[it.rides.length - 1];
 const tz0 = f ? f.from.tz : null, tz1 = z ? z.to.tz : null, tg = tag(it.dep), cs = dsUniq(it.ds);
 const go = () => nav.open('euconn', {it, from, to});
 return <div className="ccard eu">
  <div role="button" tabIndex={0} className="eu-hit" onClick={go} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } }}>
   <div className="cc-top">
    <div className="cc-t">{tg ? <small className="cc-tag">{tg}</small> : null}<b>{hmTz(it.dep, tz0)}</b><i>–</i><b>{hmTz(it.arr, tz1)}</b></div>
    <div className="cc-d"><b>{fmtDur(it.dur)}</b><small>{it.xfers ? MG.tf('{0}× přestup', it.xfers) : 'přímo'}</small></div>
   </div>
   <div className="cc-legs">{it.rides.map((l, i) => <EuLeg key={i} l={l} />)}</div>
  </div>
  <div className="cc-foot"><span className="cc-walk">{it.walk ? <><Ic n="fa-person-walking" /> {MG.tf('{0} min pěšky', it.walk)}</> : null}</span>
   {it.src && NAT_SRC[it.src] ? <span className="eu-src" title={MG.tf('Spojení přímo z oficiálního zdroje: {0}', NAT_SRC[it.src].name)}><Ic n="fa-circle-check" /> {NAT_SRC[it.src].name}</span> :
    cs.length ? <span className="eu-src" title={MG.tf('Jízdní řád: oficiální data – {0}', cs.map(d => countryName(d.c)).join(', '))}><Ic n="fa-circle-check" /> {cs.map(d => flagOf(d.c)).join(' ')} {cs.length === 1 ? countryName(cs[0].c) : ''}</span> : null}
   <span className="cc-btns"><BellBtn eu={{it, from, to}} /></span>
   <button className="eu-more" onClick={go}>Detail <Ic n="fa-chevron-right" /></button></div>
 </div>;
}

/* detail spojení mimo ČR: stejná stránka jako u českých spojení – hlavička, trasa na mapě, jízdy se zastávkami, « » posun jízdy */
export default function EuConnDetail({it: it0, from, to}) {
 const nav = useNav(); useNow(30000);
 const [it, setIt] = useState(it0), [flash, setFlash] = useState(null), [busy, setBusy] = useState(null), [trip, setTrip] = useState(null);
 if (!it) return null;
 const f = it.rides[0], z = it.rides[it.rides.length - 1], tz0 = f ? f.from.tz : null, tz1 = z ? z.to.tz : null;
 const w0 = it.legs[0] && it.legs[0].walk ? it.legs[0].dur : 0, leave = f && w0 > 0 ? new Date(new Date(f.dep).getTime() - (w0 + 1) * 60000).toISOString() : null, mIn = leave ? minsTo(leave) : null;
 const map = () => nav.openMap({eu: {it, from, to}});
 const shift = async (li, dir) => {
  setBusy(li);
  let n = null; try { n = (await natShift(it, li, dir)) || await euShift(it, li, dir); } catch (_) {}
  setBusy(null);
  if (!n) { setFlash(li + ':' + dir); setTimeout(() => setFlash(null), 900); MG.toast && MG.toast(dir > 0 ? 'Pozdější spoj odsud se nenašel' : 'Dřívější spoj odsud se nenašel', 2500); return; }
  setIt(n);
 };
 return <div className="page conn eu-conn">
  <PageHead eyebrow={(from && from.name ? from.name : '') + ' → ' + (to && to.name ? to.name : '')} title={hmTz(it.dep, tz0) + ' – ' + hmTz(it.arr, tz1)} onClose={nav.pop}
   sub={fmtDur(it.dur) + ' · ' + (it.xfers ? MG.tf('{0}× přestup', it.xfers) : MG.tf('přímo')) + (it.shifted ? ' · ' + MG.tf('upraveno') : '')}
   actions={<><button className="ib" title="Sdílet cestu" aria-label="Sdílet cestu" onClick={() => shareEu(it, from, to, hmTz)}><Ic n="fa-share-nodes" /></button><BellBtn eu={{it, from, to}} className="big" /><button className="ib" title="Na mapě" aria-label="Na mapě" onClick={map}><Ic n="fa-map" /></button></>} />
  <div className="map-btns"><button className="btn pink" onClick={map}><Ic n="fa-map-location-dot" /> Ukázat trasu na mapě</button><button className="btn fly-b" onClick={() => nav.openMap({eu: {it, from, to}, fly: 1})} title="Průlet trasou: pěšky na zastávku, jízda a pěšky do cíle"><Ic n="fa-play" /> Průlet</button></div>
  {leave ? <div className="leave"><Ic n="fa-person-walking" /><span>Vyjděte v <b>{hmTz(leave, tz0)}</b>{mIn >= 0 && mIn < 120 ? (mIn === 0 ? ' – teď' : ' – za ' + mIn + ' min') : ''}</span></div> : null}
  {it.ok === false ? <div className="warn"><Ic n="fa-triangle-exclamation" /> Po posunu některý přestup nenavazuje – posuň jízdu šipkami « ».</div> : null}
  <EuDetail it={it} from={from} to={to} onShift={shift} flash={flash} busy={busy} onTrip={setTrip} />
  {trip ? <EuTripSheet l={trip} onClose={() => setTrip(null)} /> : null}
  <EuCredit src={it.src || it.natSrc} ds={it.ds} />
 </div>;
}

export function EuResults({r, busy, onMore, filt}) {
 if (!r) return null;
 filt = filt || {};
 const its = r.its.filter(it => (!filt.direct || !it.xfers) && (!filt.walk || it.walk <= 10));
 return <div className="results eu-res">
  <div className="eu-note"><Ic n="fa-earth-europe" /> Cesta mimo ČR – spojení z oficiálních jízdních řádů jednotlivých států</div>
  {r.prev ? <button className="more-btn" disabled={busy} onClick={() => onMore(r.prev, 'before')}>{busy ? <span className="spin" /> : <Ic n="fa-angles-up" />} Dřívější spoje</button> : null}
  {its.length ? <div className="list">{its.map(it => <EuCard key={it.key} it={it} from={r.from} to={r.to} />)}</div> : r.its.length ? <Empty icon="fa-filter" title="Filtrům nic neodpovídá">Zkus vypnout filtr nebo načíst další spoje.</Empty> : <Empty icon="fa-route" title="Spojení nenalezeno">Zkus jiný čas nebo bližší místo.</Empty>}
  {r.next ? <button className="more-btn" disabled={busy} onClick={() => onMore(r.next, 'after')}>{busy ? <span className="spin" /> : <Ic n="fa-angles-down" />} Další spoje</button> : null}
  <EuCredit src={r.its.map(it => it.src)} ds={r.its.flatMap(it => it.ds || [])} />
 </div>;
}

/* odjezdy z okolí mimo ČR */
export function EuNearby({me, n}) {
 useNow(30000);
 const nav = useNav();
 const [st, setSt] = useState(null), [err, setErr] = useState(''), [open, setOpen] = useState(null);
 useEffect(() => { let ok = true; setErr(''); setSt(null); euNearby(me.lat, me.lon, 800).then(r => ok && setSt(r)).catch(() => ok && setErr('Odjezdy se nepodařilo načíst')); return () => { ok = false; }; }, [Math.round(me.lat * 1000), Math.round(me.lon * 1000)]);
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
    {open === g.id ? <div className="eu-deps">{deps.slice(0, 12).map((d, i) => <div key={i} className="eu-dep"><b>{hmTz(d.t, d.tz)}</b><LineBadge L={d.L} /><span>{d.head}{d.track ? <small> · {d.track}</small> : null}</span><Delay rt={d.rt} d={d.d} /></div>)}
     {g.sid ? <button className="btn sm" onClick={() => nav.open('eustop', {id: g.sid, name: g.name, lat: g.lat, lon: g.lon, tz: g.tz})}><Ic n="fa-clock" s="regular" /> Všechny odjezdy</button> : null}</div> : null}
   </div>;
  })}
  <EuCredit />
 </div>;
}

/* odpočet do odjezdu jako u českých odjezdů */
function EuCd({t, tz}) {
 useNow(1000);
 const s = Math.round((new Date(t) - Date.now()) / 1000);
 if (s <= 20) return <b className="cd now">teď</b>;
 if (s < 600) return <b className="cd">{Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')}</b>;
 return Math.round(s / 60) < 60 ? <b className="cd far">{Math.round(s / 60)}<small> min</small></b> : <b className="cd far">{hmTz(t, tz)}</b>;
}
/* zastávky spoje od této zastávky dál */
function EuDepStops({d}) {
 const nav = useNav();
 const [it, setIt] = useState(null), [err, setErr] = useState(false);
 useEffect(() => { let ok = true; if (!d.trip) { setErr(true); return; } euTrip(d.trip).then(r => ok && (r ? setIt(r) : setErr(true))).catch(() => ok && setErr(true)); return () => { ok = false; }; }, [d.trip]);
 const r = it && it.rides[0];
 const all = r ? [{...r.from, t: r.dep}, ...r.stops, {...r.to, t: r.arr}] : [];
 let k0 = all.findIndex(s => (d.stop.pid && s.pid === d.stop.pid) || (d.stop.id && s.id === d.stop.id) || (s.name === d.stop.name && Math.abs(new Date(s.t) - new Date(d.t)) < 180000));
 if (k0 < 0) k0 = 0;
 const rest = all.slice(k0 + 1), last = all[all.length - 1];
 return <div className="trip">
  {err ? <div className="trip-list"><small>Zastávky spoje se nepodařilo načíst.</small></div> : !r ? <Spinner /> :
   <div className="trip-list">{rest.map((s, k) => <div key={k} className={'tr' + (k === rest.length - 1 ? ' last' : '')}><span className="tr-dot" /><span className="tr-n">{s.name}</span><b className="num">{hmTz(s.t, s.tz)}</b></div>)}</div>}
  <div className="trip-acts">
   {r ? <button className="btn sm" onClick={() => nav.openMap({eu: {it, from: all[k0], to: last}})}><Ic n="fa-map" /> Trasa na mapě</button> : null}
   {r && last ? <button className="btn sm ghost" onClick={() => nav.connTo({kind: 'addr', name: last.name, lat: last.lat, lon: last.lon}, {kind: 'addr', name: d.stop.name, lat: d.stop.lat, lon: d.stop.lon})}><Ic n="fa-route" /> Spojení na konečnou</button> : null}
   {d.agency ? (d.url ? <a className="btn sm ghost" href={d.url} target="_blank" rel="noopener"><Ic n="fa-building" /> {d.agency}</a> : <span className="eu-ag2"><Ic n="fa-building" /> {d.agency}</span>) : null}
   <DsTag ds={d.ds} />
  </div>
 </div>;
}

/* odjezdy ze zastávky mimo ČR – stejná stránka jako české odjezdy: čas, filtr linek, odpočet, zastávky spoje */
export function EuStopBoard({id, name, lat, lon, tz, near}) {
 const nav = useNav(); useNow(20000);
 const [stop, setStop] = useState(id ? {id, name, lat, lon, tz} : null), [around, setAround] = useState(null);
 const [data, setData] = useState(null), [err, setErr] = useState(''), [when, setWhen] = useState(null), [ts, setTs] = useState(false);
 const [lines, setLines] = useState(null), [open, setOpen] = useState(null), [more, setMore] = useState(false);
 /* bez zastávky: nejbližší zastávky kolem místa */
 useEffect(() => {
  if (!near) return; let ok = true;
  euNearby(near.lat, near.lon, 1000).then(r => { if (!ok) return; const g = r.filter(x => x.sid); setAround(g); if (!stop && g.length) setStop({id: g[0].sid, name: g[0].name, lat: g[0].lat, lon: g[0].lon, tz: g[0].tz}); if (!g.length) setErr('V okolí není zastávka'); }).catch(() => ok && setErr('Odjezdy se nepodařilo načíst'));
  return () => { ok = false; };
 }, [near && near.lat, near && near.lon]);
 useEffect(() => {
  if (!stop) return; let ok = true; setData(null); setErr(''); setOpen(null);
  euStopTimes(stop.id, {n: 40, time: when ? pragueISO(when.ymd, when.t) : null}).then(r => ok && setData(r)).catch(() => ok && setErr('Odjezdy se nepodařilo načíst'));
  return () => { ok = false; };
 }, [stop && stop.id, when && when.ymd, when && when.t]);
 const page = async dir => {
  const cur = dir < 0 ? data.prev : data.next; if (!cur) return; setMore(true);
  try { const r = await euStopTimes(stop.id, {n: 30, cursor: cur}); setData(d => { const have = new Set(d.deps.map(x => x.trip + x.t)), add = r.deps.filter(x => !have.has(x.trip + x.t)); return {...d, deps: dir < 0 ? add.concat(d.deps) : d.deps.concat(add), prev: dir < 0 ? r.prev : d.prev, next: dir > 0 ? r.next : d.next}; }); } catch (_) { MG.toast && MG.toast('Další odjezdy se nepodařilo načíst'); }
  setMore(false);
 };
 const all = useMemo(() => { const m = new Map(); for (const d of (data && data.deps) || []) if (!m.has(d.L.n)) m.set(d.L.n, d.L); return [...m.values()]; }, [data]);
 const pl = data && data.place && data.place.name ? {...stop, ...data.place, id: stop.id} : stop;
 const items = ((data && data.deps) || []).filter(d => !lines || lines.has(d.L.n)).filter(d => when || minsTo(d.t) >= -1);
 const dist = pl && near && isFinite(pl.lat) ? MG.dist(near.lat, near.lon, pl.lat, pl.lon) : null;
 const here = pl && isFinite(pl.lat) ? {kind: 'addr', name: pl.name, lat: pl.lat, lon: pl.lon} : null;
 const c = C.clk();
 return <div className="page board eu-board">
  <PageHead eyebrow="Odjezdy ze zastávky" title={pl ? pl.name || '…' : 'Odjezdy'} icon={<Ic n="fa-location-dot" />} onClose={nav.pop}
   sub={(data && data.deps[0] && data.deps[0].ds ? countryName(data.deps[0].ds.c) : '') + (dist != null ? ' · ' + fmtDist(dist) + (dist <= 3000 ? ' · ' + MG.tf('pěšky {0} min', walkMin(dist)) : '') : '')}
   actions={here && (near || geo.me) ? <button className="ib" title="Cesta na zastávku" aria-label="Cesta na zastávku" onClick={() => nav.openMap({walk: {from: near ? {name: near.name || MG.tf('Moje poloha'), lat: near.lat, lon: near.lon} : null, to: here}})}><Ic n="fa-diamond-turn-right" /></button> : null} />
  {around && around.length > 1 ? <div className="near-row" data-lenis-prevent aria-label="Zastávky v okolí">{around.map(g => <Chip key={g.sid} on={stop && g.sid === stop.id} icon="fa-location-dot" onClick={() => { setStop({id: g.sid, name: g.name, lat: g.lat, lon: g.lon, tz: g.tz}); setLines(null); }}>{g.name} <small>{walkMin(g.dist)} min</small></Chip>)}</div> : null}
  <div className="board-ctl">
   <Chip on={!when} onClick={() => setWhen(null)}>Nyní</Chip>
   <Chip icon="fa-clock" on={!!when} onClick={() => setTs(true)}>{when ? (when.ymd !== c.ymd ? +when.ymd.slice(8) + '. ' + +when.ymd.slice(5, 7) + '. ' : '') + MG.hm2(when.t) : 'Jiný čas'} <Ic n="fa-chevron-down" /></Chip>
   {here ? <button className="btn sm ghost" onClick={() => nav.connTo(null, here)}><Ic n="fa-route" /> Spojení odsud</button> : null}
   {here ? <button className="btn sm ghost" onClick={() => nav.connTo(here)}><Ic n="fa-flag-checkered" /> Spojení sem</button> : null}
  </div>
  <TimeSheet open={ts} onClose={() => setTs(false)} title="Odjezdy od" action="Ukázat odjezdy" when={when} onSet={w => setWhen(w || null)} />
  {all.length > 1 ? <div className="lfilter" data-lenis-prevent>
   <button className={'lf all' + (!lines ? ' on' : '')} onClick={() => setLines(null)}>Vše</button>
   {all.map(L => <button key={L.n} className={'lf' + (lines && lines.has(L.n) ? ' on' : '')} style={{'--lc': L.c}} onClick={() => setLines(prev => { const n = new Set(prev || []); n.has(L.n) ? n.delete(L.n) : n.add(L.n); return n.size ? n : null; })}>{L.n}</button>)}
  </div> : null}
  {err ? <Empty icon="fa-earth-europe" title={err}>Zkontrolujte připojení k internetu.</Empty> : !data ? <Spinner label="Načítám odjezdy…" /> : <>
   {data.prev ? <button className="more-btn" disabled={more} onClick={() => page(-1)}><Ic n="fa-angles-up" /> Dřívější odjezdy</button> : null}
   {!items.length ? <Empty icon="fa-calendar-xmark" title="V tuto dobu odsud nic nejede" /> :
    <div className="list deps">{items.map((d, i) => { const k = d.trip + d.t + i, op = open === k;
     return <div key={k} className={'dep' + (op ? ' open' : '') + (d.rt ? ' live' : '') + (d.cancelled ? ' cancel' : '')}>
      <button className="dep-row" onClick={() => setOpen(op ? null : k)}>
       <LineBadge L={d.L} big />
       <span className="dep-tx"><b><Ic n="fa-arrow-right" /> {shortHead(d.head, pl && pl.name)}</b><small>{KIND_CZ[d.L.k] || ''}{d.track ? ' · ' + MG.tf('nástupiště {0}', d.track) : ''}{d.cancelled ? ' · ' + MG.tf('zrušeno') : ''}</small></span>
       {d.rt ? <Delay rt={d.rt} d={d.d} /> : null}
       <span className="dep-t">{!when ? <EuCd t={d.t} tz={d.tz} /> : <b className="cd far">{hmTz(d.t, d.tz)}</b>}<small><Tm t={d.t} st={d.st} tz={d.tz} /></small></span>
       <Ic n="fa-chevron-down" className="chev" />
      </button>
      {op ? <EuDepStops d={d} /> : null}
     </div>; })}</div>}
   {data.next ? <button className="more-btn" disabled={more} onClick={() => page(1)}>{more ? <span className="spin" /> : <Ic n="fa-angles-down" />} Další odjezdy</button> : null}
  </>}
  <EuCredit ds={data ? data.deps.map(d => d.ds) : []} />
 </div>;
}
