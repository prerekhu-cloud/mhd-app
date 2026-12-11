/* Hledat – stejně jako v OpavaGO: Spojení (odkud/kam, odjezd, jen pěšky, filtry, dřívější/další) a Zastávky */
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {MG, D, C, geo, fmtDist, walkMin, fmtDur, setFocus, ctx, hm, czN} from '../core.js';
import {Ic, LineBadge, DelayPill, Seg, Chip, Empty, Spinner, Sheet, useStagger} from '../ui.jsx';
import PlaceInput from '../PlaceInput.jsx';
import {useNav} from '../App.jsx';
import {useMGEvent, useNow} from '../hooks.js';
import {StopCard} from './Home.jsx';
import AnimatedContent from '../bits/AnimatedContent.jsx';

const CITY = new Set(['metro', 'tram', 'trol', 'mhd', 'lan', 'lod']);
export const walkTotal = (c) => (c.acc[1] > 0 ? c.acc[1] : (c.legs[0].walk ? c.legs[0].dur : 0)) + c.legs.filter((l, i) => l.walk && i > 0 && l.from >= 0).reduce((s, l) => s + (l.dur || 0), 0) + (c.egress || 0);
const keyOf = c => c.legs.filter(l => !l.walk).map(l => l.p.i + ':' + l.j + ':' + l.day).join('|');

/* karta spojení jako v OpavaGO */
export function ConnCard({res, c, onClick, sel}) {
 useMGEvent('live'); useNow(30000);
 const {dep, arr, rides} = C.connTimes(res, c), lv = C.connLive(res, c), now = C.clk();
 const d0 = lv[0] && lv[0].x && lv[0].x.d > 0 ? lv[0].x.d : 0, dN = lv[lv.length - 1] && lv[lv.length - 1].x && lv[lv.length - 1].x.d > 0 ? lv[lv.length - 1].x.d : 0;
 const today = res.ymd === now.ymd, mins = Math.round(dep + d0 - now.m), risk = lv.some(x => x.risk);
 const nd = Math.floor((dep + d0) / 1440), tag = today && mins <= 0 ? 'teď' : today && mins < 90 ? 'za ' + mins + ' min' : nd >= 1 ? (today ? 'zítra' : '+' + nd + ' d') : '';
 const wk = walkTotal(c), nm = i => D.stName(res.n.stArr[i]);
 return <button className={'ccard' + (sel ? ' sel' : '') + (risk ? ' risk' : '')} onClick={onClick}>
  <div className="cc-top">
   <div className="cc-t">{tag ? <small className="cc-tag">{tag}</small> : null}<b>{MG.hm(dep + d0)}</b><i>–</i><b>{MG.hm(arr + dN)}</b></div>
   <div className="cc-lines">{rides.map((l, i) => <LineBadge key={i} L={D.ln.get(l.p.l)} p={l.p} j={l.j} />)}<DelayPill x={lv[0] && lv[0].x} plan /></div>
   <div className="cc-d"><b>{fmtDur(arr + dN - dep - d0)}</b><small>{rides.length - 1 ? (rides.length - 1) + '× přestup' : 'přímo'}</small></div>
  </div>
  <div className="cc-legs">
   {lv.map((x, i) => <div key={i} className="cc-leg">
    {i > 0 ? <div className="cc-xfer"><Ic n="fa-arrow-right-arrow-left" /> přestup {x.risk ? <b className="bad">– ohrožen zpožděním</b> : null}</div> : null}
    <div className="cc-ride"><LineBadge L={D.ln.get(x.l.p.l)} p={x.l.p} j={x.l.j} /><span>{hm(x.t.dep)} {D.stName(D.pl.get(x.l.p.s[x.l.bi]).st)} <Ic n="fa-arrow-right" /> {hm(x.t.arr)} {D.stName(D.pl.get(x.l.p.s[x.l.ai]).st)}</span></div>
   </div>)}
   {wk > 0 ? <div className="cc-walk"><Ic n="fa-person-walking" /> {wk} min pěšky celkem{c.egress > 0 ? ' · ' + c.egress + ' min do cíle' : ''}</div> : null}
  </div>
 </button>;
}

function TimeSheet({open, onClose, when, setWhen}) {
 const now = C.clk();
 const [t, setT] = useState(when ? MG.hm2(when.t) : MG.hm2(now.m)), [d, setD] = useState(when ? when.ymd : now.ymd);
 useEffect(() => { if (open) { setT(when ? MG.hm2(when.t) : MG.hm2(C.clk().m)); setD(when ? when.ymd : C.clk().ymd); } }, [open]);
 const max = D.core ? MG.ymdAdd(D.core.d0, D.core.nd - 1) : undefined;
 return <Sheet open={open} onClose={onClose} title="Čas odjezdu">
  <div className="ts">
   <div className="ts-row"><label>Čas<input type="time" value={t} onChange={e => setT(e.target.value)} /></label><label>Den<input type="date" value={d} min={D.core && D.core.d0} max={max} onChange={e => setD(e.target.value)} /></label></div>
   <div className="ts-quick">{[['Teď', null], ['+15 min', 15], ['+30 min', 30], ['+1 h', 60]].map(([l, add]) => <Chip key={l} onClick={() => { if (add == null) { setWhen(null); onClose(); return; } const n = C.clk(); setT(MG.hm2(n.m + add)); setD(n.ymd); }}>{l}</Chip>)}</div>
   <button className="btn pink wide" onClick={() => { const [hh, mm] = t.split(':').map(Number); setWhen({t: hh * 60 + mm, ymd: d}); onClose(); }}>Hledat od tohoto času</button>
  </div>
 </Sheet>;
}

function ConnSearch() {
 const nav = useNav(), S = nav.search, set = nav.setSearch;
 const [busy, setBusy] = useState(false), [msg, setMsg] = useState(''), [tsOpen, setTsOpen] = useState(false), [walk, setWalk] = useState(null);
 const listRef = useRef(null);
 const run = async (opt) => {
  opt = opt || {};
  const from = S.from || (geo.me ? {kind: 'me', name: 'Moje poloha', lat: geo.me.lat, lon: geo.me.lon} : null);
  if (!from || !S.to) { setMsg('Vyber, odkud a kam.'); return; }
  if (MG.dist(from.lat, from.lon, S.to.lat, S.to.lon) < 120) { setMsg('Cíl je hned vedle – jsi na místě.'); return; }
  const now = C.clk(), ymd = S.when ? S.when.ymd : now.ymd, t = opt.t != null ? opt.t : S.when ? S.when.t : Math.ceil(now.m);
  setBusy(true); setMsg(''); setWalk(null);
  try {
   if (S.walkOnly) {
    const r = await C.walkRoute(from, S.to); setWalk(r); setBusy(false); return;
   }
   const r = await C.planTrip(from, S.to, ymd, t, 6);
   if (r.err) { setMsg(r.err); setBusy(false); return; }
   set(s => {
    let results = r.results;
    if (opt.append && s.res && s.res.ymd === r.ymd) { const have = new Set(s.res.results.map(keyOf)); results = opt.append === 'before' ? r.results.filter(c => !have.has(keyOf(c))).concat(s.res.results) : s.res.results.concat(r.results.filter(c => !have.has(keyOf(c)))); results.sort((a, b) => C.connTimes(r, a).dep - C.connTimes(r, b).dep); }
    return {...s, from, res: Object.assign(r, {results}), sel: 0};
   });
   ctx.conn = {from, to: S.to};
   const pts = []; for (const c of r.results) for (const l of c.legs) if (!l.walk) { const pl = D.pl.get(l.p.s[l.bi]); if (pl) pts.push([pl.lat, pl.lon]); }
   setFocus(pts); MG.live.tick();
   if (!r.results.length && !r.walkOnly) setMsg('Spojení nenalezeno. Zkus jiný čas nebo bližší zastávku.');
  } catch (e) { MG.err('raptor', e); setMsg('Při hledání nastala chyba.'); }
  setBusy(false);
 };
 useEffect(() => { if (S.go && S.to) run(); }, [S.go]);
 const R = S.res;
 const shown = useMemo(() => {
  if (!R) return [];
  return R.results.map((c, i) => [c, i]).filter(([c]) => {
   const rides = c.legs.filter(l => !l.walk);
   if (S.filt.direct && rides.length > 1) return false;
   if (S.filt.city && !rides.every(l => CITY.has((D.ln.get(l.p.l) || {}).k))) return false;
   if (S.filt.walk && walkTotal(c) > 6) return false;
   return true;
  });
 }, [R, S.filt.direct, S.filt.city, S.filt.walk]);
 useStagger(listRef, [R && R.results.length, shown.length]);
 const share = async () => {
  const c = R && (shown[0] || [])[0]; if (!c) return;
  const {dep, arr, rides} = C.connTimes(R, c);
  const txt = 'mhdGO: ' + S.from.name + ' → ' + S.to.name + ', ' + MG.hm(dep) + '–' + MG.hm(arr) + ' (' + rides.map(l => D.lineText(D.ln.get(l.p.l))).join(' → ') + ')';
  try { if (navigator.share) await navigator.share({text: txt}); else { await navigator.clipboard.writeText(txt); MG.toast && MG.toast('Zkopírováno'); } } catch (_) {}
 };
 const wh = S.when;
 return <>
  <div className="card od">
   <PlaceInput value={S.from} me placeholder="Odkud – zastávka nebo adresa" icon={<span className="od-dot a" />} onPick={r => set(s => ({...s, from: r}))} />
   <PlaceInput value={S.to} placeholder="Kam – zastávka nebo adresa" icon={<span className="od-dot b" />} onPick={r => { set(s => ({...s, to: r, go: s.from || geo.me ? Date.now() : s.go})); }} />
   <button className="swap" aria-label="Prohodit" title="Prohodit" onClick={() => set(s => ({...s, from: s.to, to: s.from, go: s.to && s.from ? Date.now() : s.go}))}><Ic n="fa-arrow-right-arrow-left" className="fa-rotate-90" /></button>
  </div>
  <div className="od-opts">
   <Chip icon="fa-clock" on={!!wh} onClick={() => setTsOpen(true)}>{wh ? 'Odjezd ' + MG.hm2(wh.t) + (wh.ymd !== C.clk().ymd ? ' · ' + wh.ymd.slice(8) + '. ' + +wh.ymd.slice(5, 7) + '.' : '') : 'Odjezd teď'} <Ic n="fa-chevron-down" /></Chip>
   <span className="sp" />
   <Chip icon="fa-person-walking" on={!!S.walkOnly} onClick={() => set(s => ({...s, walkOnly: !s.walkOnly}))}>Jen pěšky</Chip>
  </div>
  <button className="btn pink wide big" onClick={() => run()} disabled={busy}>{busy ? <span className="spin" /> : <Ic n="fa-route" />} Najít spojení</button>
  <TimeSheet open={tsOpen} onClose={() => setTsOpen(false)} when={wh} setWhen={w => { set(s => ({...s, when: w, go: s.to ? Date.now() : s.go})); }} />
  {msg ? <div className="status">{msg}</div> : null}
  {walk ? <div className="card walkres"><Ic n="fa-person-walking" /><div><b>Pěšky {fmtDist(walk.len)}</b><small>asi {Math.round(walk.time)} min · po chodnících (OpenStreetMap)</small></div><button className="btn sm" onClick={() => nav.openMap({walk: {from: S.from || geo.me, to: S.to, r: walk}})}><Ic n="fa-map" /> Mapa</button></div> : null}
  {R && R.walkOnly && !S.walkOnly ? <div className="card walkres small"><Ic n="fa-person-walking" /><div><b>Pěšky {fmtDist(R.walkOnly.dist)}</b><small>asi {R.walkOnly.dur} min bez MHD</small></div></div> : null}
  {R && R.results.length ? <AnimatedContent distance={24} duration={.5} trigger="mount">
   <div className="results">
    <button className="more-btn" onClick={() => { const d0 = C.connTimes(R, R.results[0]).dep; run({t: Math.max(0, d0 - 75), append: 'before'}); }}><Ic n="fa-angles-up" /> Dřívější spoje</button>
    <div className="filters">
     <Chip icon="fa-arrow-right" on={S.filt.direct} onClick={() => set(s => ({...s, filt: {...s.filt, direct: !s.filt.direct}}))}>Bez přestupu</Chip>
     <Chip icon="fa-bus" on={S.filt.city} onClick={() => set(s => ({...s, filt: {...s.filt, city: !s.filt.city}}))}>Jen MHD</Chip>
     <Chip icon="fa-person-walking" on={S.filt.walk} onClick={() => set(s => ({...s, filt: {...s.filt, walk: !s.filt.walk}}))}>Málo chůze</Chip>
     <Chip icon="fa-share-nodes" onClick={share}>Sdílet</Chip>
    </div>
    <div className="list" ref={listRef}>{shown.map(([c, i]) => <ConnCard key={keyOf(c)} res={R} c={c} onClick={() => nav.openConnDetail(i)} />)}</div>
    {!shown.length ? <Empty icon="fa-filter" title="Filtrům nic neodpovídá">Zkus vypnout filtr nebo načíst další spoje.</Empty> : null}
    <button className="more-btn" onClick={() => { const dl = C.connTimes(R, R.results[R.results.length - 1]).dep; run({t: dl + 1, append: 'after'}); }}><Ic n="fa-angles-down" /> Další spoje</button>
   </div>
  </AnimatedContent> : null}
 </>;
}

function StopSearch() {
 const nav = useNav(), S = nav.search, set = nav.setSearch;
 const [near, setNear] = useState(null);
 const place = S.stopQ;
 useEffect(() => {
  const p = place || (geo.me ? {lat: geo.me.lat, lon: geo.me.lon} : null); if (!p) { setNear(null); return; }
  let ok = true; C.nearestStops(p.lat, p.lon, 8, 2000).then(n => ok && setNear(n)); return () => { ok = false; };
 }, [place && place.lat, place && place.lon, !!geo.me]);
 return <>
  <div className="card">
   <h2 className="card-t">Najít nejbližší zastávky</h2>
   <PlaceInput value={place} me placeholder="Zastávka, adresa nebo místo" onPick={r => { if (r.kind === 'stop' || (r.kind === 'fav' && r.st != null)) { nav.openStop(r.st); return; } set(s => ({...s, stopQ: r})); }} onClear={() => set(s => ({...s, stopQ: null}))} />
  </div>
  <div className="sec-t">{place ? 'U místa ' + place.name : 'V okolí'}</div>
  {!near ? (place || geo.me ? <Spinner label="Hledám zastávky…" /> : <Empty icon="fa-location-crosshairs" title="Napiš místo nebo povol polohu" />) :
   !near.length ? <Empty icon="fa-map-pin" title="Do 2 km tu není zastávka" /> :
   <div className="list">{near.map(([d, s]) => <StopCard key={s.g} s={s} dist={d} onClick={() => nav.openStop(s.g)} />)}</div>}
 </>;
}

export default function Search() {
 const nav = useNav(), S = nav.search;
 return <div className="search">
  <Seg items={[['conn', 'Spojení', 'fa-route'], ['stops', 'Zastávky', 'fa-location-dot']]} value={S.mode} onChange={m => nav.setSearch(s => ({...s, mode: m}))} />
  {S.mode === 'conn' ? <ConnSearch /> : <StopSearch />}
 </div>;
}
