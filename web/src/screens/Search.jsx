/* Hledat – stejně jako v OpavaGO: Spojení (odkud/kam, odjezd, jen pěšky, filtry, dřívější/další) a Zastávky */
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {MG, D, C, geo, fmtDist, walkMin, fmtDur, setFocus, ctx, hm, czN} from '../core.js';
import {Ic, LineBadge, DelayPill, Seg, Chip, Empty, Spinner, Sheet, useStagger, VehBadgeIc} from '../ui.jsx';
import PlaceInput from '../PlaceInput.jsx';
import {useNav} from '../App.jsx';
import {useMGEvent, useNow} from '../hooks.js';
import {scrollToEl} from '../ui.jsx';
import {StopCard} from './Home.jsx';
import AnimatedContent from '../bits/AnimatedContent.jsx';
import {TimeSheet} from '../TimeWheel.jsx';
import {BellBtn} from './Alerts.jsx';
import {isFavConn, toggleFavConn} from './FavExtra.jsx';
import {CarrierBtn} from './Trip.jsx';
import {shareSearch, sameRides, rebuildConn} from '../share.js';
import {loadDisrupt, disruptFor} from '../disrupt.js';
import {townStops} from '../towns.js';
import {needsEU, euPlan, euOn, inCZ} from '../eu.js';
import {natPlan, mergeIts} from '../nat.js';
import {EuResults, EuNearby} from './Europe.jsx';

/* souhrn chůze a čekání: „3 min na zastávku • 2 min na přestup + 2 min čekání • 6 min do cíle“ */
export function connSummary(res, c, lv) {
 const toStop = res.from && res.from.stops ? 0 : c.acc[1] > 0 ? c.acc[1] : (c.legs[0].walk ? c.legs[0].dur || 0 : 0);   /* z obce: nastupuje se na její zastávce */
 let xw = 0, xt = 0, ri = -1; const walks = [];
 c.legs.forEach(l => { if (!l.walk) { ri++; walks[ri] = 0; } else if (ri >= 0 && l.from >= 0) walks[ri] += l.dur || 0; });
 for (let k = 1; k < lv.length; k++) { if (lv[k].guar && lv[k].guar.t === 4) continue;   /* vůz pokračuje jako další linka – žádný přestup */
  const w = walks[k - 1] || 0; xw += w; xt += Math.max(0, lv[k].t.dep - lv[k - 1].t.arr - w); }
 const out = [];
 if (toStop > 0) out.push(MG.tf('{0} min na zastávku', toStop));
 xw = Math.round(xw); xt = Math.round(xt);
 if (nX(lv)) out.push(xw > 0 ? (xt > 0 ? MG.tf('{0} min na přestup + {1} min čekání', xw, xt) : MG.tf('{0} min na přestup', xw)) : xt > 0 ? MG.tf('{0} min čekání na přestup', xt) : MG.tf('přestup ihned'));
 if (c.egress > 0) out.push(MG.tf('{0} min do cíle', c.egress));
 return out.join(' • ');
}
/* historie hledání: posledních 10 dotazů i s časem */
const HKEY = 'v2-hist';
const slim = p => p ? (({kind, name, lat, lon, st, town, part, icon}) => ({kind, name, lat, lon, st, town, part, icon}))(p) : null;
export function pushHistory(from, to, when) {
 if (!from || !to) return;
 const e = {from: slim(from), to: slim(to), when: when || null, at: Date.now()}, k = x => x.from.name + '|' + x.to.name;
 const list = [e].concat(MG.store.get(HKEY, []).filter(x => k(x) !== k(e))).slice(0, 10);
 MG.store.set(HKEY, list);
}
const ddm = ymd => +ymd.slice(8) + '. ' + +ymd.slice(5, 7) + '.';
function HistorySheet({open, onClose, onPick}) {
 const [list, setList] = useState([]);
 useEffect(() => { if (open) setList(MG.store.get(HKEY, [])); }, [open]);
 const c = C.clk(), today = new Date().toDateString();
 const when = at => { const d = new Date(at); return (d.toDateString() === today ? 'dnes' : d.getDate() + '. ' + (d.getMonth() + 1) + '.') + ' ' + d.getHours() + ':' + MG.pad(d.getMinutes()); };
 return <Sheet open={open} onClose={onClose} title="Historie hledání">
  {!list.length ? <Empty icon="fa-clock-rotate-left" title="Zatím nic">Posledních 10 hledání se uloží sem.</Empty> :
   <div className="hist">{list.map((h, i) => <button key={i} className="hist-i" onClick={() => onPick(h)}>
    <span className="hist-ic"><Ic n="fa-clock-rotate-left" /></span>
    <span className="hist-tx"><b>{h.from.name} <Ic n="fa-arrow-right" /> {h.to.name}</b>
     <small>hledáno {when(h.at)} · {h.when ? 'odjezd ' + MG.hm2(h.when.t) + (h.when.ymd !== c.ymd ? ' · ' + ddm(h.when.ymd) : '') : 'odjezd hned'}</small></span>
   </button>)}
   <button className="btn ghost wide" onClick={() => { MG.store.set(HKEY, []); setList([]); }}><Ic n="fa-trash-can" /> Smazat historii</button></div>}
 </Sheet>;
}
const ME = () => ({kind: 'me', name: 'Moje poloha', lat: geo.me ? geo.me.lat : undefined, lon: geo.me ? geo.me.lon : undefined});

const CITY = new Set(['metro', 'tram', 'trol', 'mhd', 'lan', 'lod']);
/* počet přestupů – když vůz pokračuje jako další linka (zůstává se sedět), přestup to není */
export const nX = lv => lv.filter((x, i) => i > 0 && !(x.guar && x.guar.t === 4)).length;
export const walkTotal = (c) => (c.acc[1] > 0 ? c.acc[1] : (c.legs[0].walk ? c.legs[0].dur : 0)) + c.legs.filter((l, i) => l.walk && i > 0 && l.from >= 0).reduce((s, l) => s + (l.dur || 0), 0) + (c.egress || 0);
const keyOf = c => c.legs.filter(l => !l.walk).map(l => l.p.i + ':' + l.j + ':' + l.day).join('|');

/* karta spojení jako v OpavaGO */
export function ConnCard({res, c, onClick, sel}) {
 useMGEvent(['live', 'disrupt']); useNow(30000);
 const {dep, arr, rides} = C.connTimes(res, c), lv = C.connLive(res, c), now = C.clk();
 const d0 = lv[0] && lv[0].x && lv[0].x.d > 0 ? lv[0].x.d : 0, dN = lv[lv.length - 1] && lv[lv.length - 1].x && lv[lv.length - 1].x.d > 0 ? lv[lv.length - 1].x.d : 0;
 const today = res.ymd === now.ymd, mins = Math.round(dep + d0 - now.m), risk = lv.some(x => x.risk);
 const nd = Math.floor((dep + d0) / 1440), tag = today && mins <= 0 ? 'teď' : today && mins < 90 ? 'za ' + mins + ' min' : nd >= 1 ? (today ? 'zítra' : '+' + nd + ' d') : '';
 const sm = connSummary(res, c, lv);
 return <div role="button" tabIndex={0} className={'ccard' + (sel ? ' sel' : '') + (risk ? ' risk' : '')} onClick={onClick} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(); } }}>
  <div className="cc-top">
   <div className="cc-t">{tag ? <small className="cc-tag">{tag}</small> : null}<b>{MG.hm(dep + d0)}</b><i>–</i><b>{MG.hm(arr + dN)}</b></div>
   <div className="cc-d"><b>{fmtDur(arr + dN - dep - d0)}</b><small>{nX(lv) ? MG.tf('{0}× přestup', nX(lv)) : 'přímo'}</small></div>
  </div>
  <div className="cc-legs">
   {lv.map((x, i) => <div key={i} className="cc-leg">
    {i > 0 ? <div className="cc-xfer"><Ic n={x.guar && x.guar.t === 4 ? 'fa-couch' : 'fa-arrow-right-arrow-left'} /> {x.guar && x.guar.t === 4 ? 'vůz pokračuje – zůstat sedět' : 'přestup'} {x.risk ? <b className="bad">– ohrožen zpožděním</b> : x.guar && x.guar.t !== 4 ? <span className="xg">– spoj počká</span> : null}</div> : null}
    <div className="cc-ride"><VehBadgeIc k={(D.ln.get(x.l.p.l) || {}).k} size="sm" /><LineBadge L={D.ln.get(x.l.p.l)} p={x.l.p} j={x.l.j} bare /><span className="cc-rt">{hm(x.t.dep)} {D.stName(D.pl.get(x.l.p.s[x.l.bi]).st)} <Ic n="fa-arrow-right" /> {hm(x.t.arr)} {D.stName(D.pl.get(x.l.p.s[x.l.ai]).st)}</span><DelayPill x={x.x} plan /></div>
    {disruptFor(res, x.l).slice(0, 2).map((a, k) => <div key={'d' + k} className={'cc-al' + (a.type === 'výluka' ? ' plan' : '')}><Ic n="fa-triangle-exclamation" /><span><b>{a.type === 'výluka' ? 'Výluka' : 'Mimořádnost'}</b> {a.title}</span></div>)}
   </div>)}
   <div className="cc-foot">{sm ? <span className="cc-walk"><Ic n="fa-person-walking" /> {sm}</span> : <span />}<span className="cc-btns"><CarrierBtn rides={rides} res={res} /><BellBtn R={res} c={c} /></span></div>
  </div>
 </div>;
}

/* běžící hledání (jedno pro celou aplikaci): nové hledání (jiný cíl, čas, Další spoje) to předchozí zruší.
   Po odchodu z obrazovky doběhne a výsledky uloží; kolečko se ukáže i po návratu na obrazovku. */
let JOB = null;
const BUSY = new Set();
const setBusyAll = b => BUSY.forEach(f => f(b));

function ConnSearch() {
 const nav = useNav(), S = nav.search, set = nav.setSearch;
 const [eu, setEu] = useState(null), [euBusy, setEuBusy] = useState(false);
 const [busy, setBusy] = useState(() => !!JOB), [msg, setMsg] = useState(''), [tsOpen, setTsOpen] = useState(false), [walk, setWalk] = useState(null), [hOpen, setHOpen] = useState(false);
 const listRef = useRef(null);
 useEffect(() => { loadDisrupt(); BUSY.add(setBusy); setBusy(!!JOB); return () => { BUSY.delete(setBusy); }; }, []);
 const run = async (opt) => {
  opt = opt || {};
  if (!S.to) { setMsg('Vyber, kam jedete.'); return; }
  if (JOB) JOB.abort();
  const job = JOB = new AbortController(), sig = job.signal;
  const stale = () => sig.aborted || JOB !== job;
  const end = () => { if (JOB === job) { JOB = null; setBusyAll(false); setBusy(false); } };
  /* točící se kolečko hned – i když se ještě čeká na polohu */
  setBusyAll(true); setBusy(true); setMsg('');
  const from = S.from && isFinite(S.from.lat) ? S.from : await C.mePoint();
  if (stale()) return;
  if (!from) { end(); setMsg('Poloha není dostupná – napište, odkud jedete.'); return; }
  if (MG.dist(from.lat, from.lon, S.to.lat, S.to.lon) < 120) { end(); setMsg('Cíl je hned vedle – jsi na místě.'); return; }
  const now = C.clk(), ymd = S.when ? S.when.ymd : now.ymd, t = opt.t != null ? opt.t : S.when ? S.when.t : Math.ceil(now.m);
  setWalk(null);
  try {
   if (S.walkOnly) {
    const r = await C.walkRoute(from, S.to); if (stale()) return; setWalk(r); end(); return;
   }
   /* cesta mimo ČR: evropské jízdní řády (Transitous) */
   if (needsEU(from, S.to)) {
    setEu(null); set(s => ({...s, from, res: null}));
    /* Transitous + oficiální národní zdroj země (Švýcarsko, Norsko, Belgie, Londýn) najednou */
    const [r0, nat] = await Promise.all([euPlan(from, S.to, ymd, t).catch(e => ({its: [], next: null, prev: null, err: e})), natPlan(from, S.to, ymd, t).catch(() => null)]);
    if (stale()) return;
    if (r0.err && !(nat && nat.its.length)) throw r0.err;
    const r = {...r0, its: mergeIts(r0.its, nat && nat.its), nat: nat && nat.its.length ? nat.src : null};
    if (!opt.append && !S.pick) pushHistory(from, S.to, S.when);
    setEu({...r, from, to: S.to}); ctx.conn = {from, to: S.to}; end();
    if (!r.its.length) setMsg('Spojení nenalezeno. Zkus jiný čas nebo bližší místo.');
    setTimeout(() => scrollToEl(document.querySelector('.search .results') || document.querySelector('.search .status')), 120);
    return;
   }
   setEu(null);
   /* obec / část obce: všechny její zastávky */
   const withStops = async p => { const gs = await townStops(p); return gs ? {...p, stops: gs} : p; };
   const fromS = await withStops(from), toS = await withStops(S.to);
   if (stale()) return;
   const r = await C.planTrip(fromS, toS, ymd, t, 10, {signal: sig});
   if (stale()) return;
   if (!opt.append && !S.pick) pushHistory(from, S.to, S.when);
   if (r.err) { setMsg(r.err); end(); return; }
   /* sdílená cesta: přesně ten spoj (složený ze sdílených jízd, jinak nalezený mezi výsledky) */
   let pickI = -1;
   if (S.pick && !opt.append) {
    pickI = r.results.findIndex(c => sameRides(r, c, S.pick.r));
    if (pickI < 0) { const c = rebuildConn(r, S.pick.r, S.pick.x); if (c) { r.results = [c].concat(r.results.filter(x => x.key !== c.key)); pickI = 0; } }
   }
   set(s => {
    let results = r.results;
    if (opt.append && s.res && s.res.ymd === r.ymd) { const have = new Set(s.res.results.map(keyOf)); results = opt.append === 'before' ? r.results.filter(c => !have.has(keyOf(c))).concat(s.res.results) : s.res.results.concat(r.results.filter(c => !have.has(keyOf(c)))); results.sort((a, b) => C.connTimes(r, a).dep - C.connTimes(r, b).dep); }
    return {...s, from, res: Object.assign(r, {results, qt: opt.append && s.res && s.res.qt != null ? s.res.qt : t}), sel: 0, pick: null, shared: S.pick ? s.shared : false};
   });
   /* sdílená cesta: otevřít přímo ten spoj */
   if (S.pick && !opt.append) { if (pickI >= 0) setTimeout(() => nav.openConnDetail(pickI), 0); else MG.toast && MG.toast('Sdílený spoj se nenašel – ukazuji spojení ve stejný čas', 4500); }
   loadDisrupt();
   ctx.conn = {from, to: S.to};
   const pts = []; for (const c of r.results) for (const l of c.legs) if (!l.walk) { const pl = D.pl.get(l.p.s[l.bi]); if (pl) pts.push([pl.lat, pl.lon]); }
   setFocus(pts); MG.live.tick();
   if (!r.results.length && !r.walkOnly) setMsg('Spojení nenalezeno. Zkus jiný čas nebo bližší zastávku.');
  } catch (e) {
   /* zrušené hledání (začalo novější) nic nehlásí */
   if (stale()) return;
   if (e && e.name === 'AbortError' && /zrušeno/.test(e.message || '')) { end(); return; }
   MG.err('raptor', e); setMsg(/Transitous|abort/i.test(String(e && (e.message || e.name))) ? 'Evropské spojení se nepodařilo načíst – zkuste to za chvíli.' : 'Při hledání nastala chyba.');
  }
  if (stale()) return;
  end();
  /* po hledání (Enter, výběr cíle, tlačítko) posunout na výsledky */
  if (!opt.append) setTimeout(() => scrollToEl(document.querySelector('.search .results') || document.querySelector('.search .status')), 120);
 };
 useEffect(() => { if (S.go && S.to) run(); }, [S.go]);
 const R = S.res;
 const shown = useMemo(() => {
  if (!R) return [];
  return R.results.map((c, i) => [c, i]).filter(([c]) => {
   const rides = c.legs.filter(l => !l.walk);
   if (S.filt.direct && rides.some((l, i) => i > 0 && (C.xferOf(rides[i - 1], l) || {}).t !== 4)) return false;   /* „vůz pokračuje“ se nepočítá */
   if (S.filt.city && !rides.every(l => CITY.has((D.ln.get(l.p.l) || {}).k))) return false;
   if (S.filt.walk && walkTotal(c) > 6) return false;
   return true;
  });
 }, [R, S.filt.direct, S.filt.city, S.filt.walk]);
 useStagger(listRef, [R && R.results.length, shown.length]);
 /* sdílí se celé hledání (odkud, kam, kdy) – příjemci se otevře stejný seznam spojení */
 const share = () => shareSearch(S, R);
 const wh = S.when;
 return <div className="s-body" data-lenis-prevent={R && (R.results.length || R.walkOnly) ? undefined : true}>
  <div className="card od">
   <PlaceInput value={S.from || ME()} me near={S.to} placeholder="Odkud – obec, zastávka nebo adresa" icon={<span className="od-dot a" />} onPick={r => set(s => ({...s, from: r, go: s.to ? Date.now() : s.go}))} />
   <PlaceInput value={S.to} near={S.from} placeholder="Kam – obec, zastávka nebo adresa" icon={<span className="od-dot b" />} onPick={r => { set(s => ({...s, to: r, go: s.from || geo.me ? Date.now() : s.go})); }} onEnterEmpty={() => run()} />
   <button className="swap" aria-label="Prohodit" title="Prohodit" onClick={() => set(s => ({...s, from: s.to, to: s.from, go: s.to && s.from ? Date.now() : s.go}))}><Ic n="fa-arrow-right-arrow-left" className="fa-rotate-90" /></button>
  </div>
  <div className="od-opts">
   <Chip icon="fa-clock" on={!!wh} onClick={() => setTsOpen(true)}>{wh ? 'Odjezd ' + MG.hm2(wh.t) + (wh.ymd !== C.clk().ymd ? ' · ' + +wh.ymd.slice(8) + '. ' + +wh.ymd.slice(5, 7) + '.' : '') : 'Odjezd teď'} <Ic n="fa-chevron-down" /></Chip>
   <Chip icon="fa-eraser" onClick={() => { set(s => ({...s, from: null, to: null, when: null, res: null, walkOnly: false, filt: {}})); setMsg(''); setWalk(null); setEu(null); if (nav.mapOverlay && nav.mapOverlay.conn) nav.clearMap(); }}>Vymazat</Chip>
   <span className="sp" />
   <Chip icon="fa-clock-rotate-left" className="ico" onClick={() => setHOpen(true)}><span className="vh">Historie</span></Chip>
   <Chip icon="fa-person-walking" on={!!S.walkOnly} onClick={() => set(s => ({...s, walkOnly: !s.walkOnly}))}>Jen pěšky</Chip>
  </div>
  <HistorySheet open={hOpen} onClose={() => setHOpen(false)} onPick={h => { setHOpen(false); const c = C.clk(), w = h.when && (h.when.ymd > c.ymd || (h.when.ymd === c.ymd && h.when.t >= c.m - 5)) ? h.when : null; set(s => ({...s, mode: 'conn', from: h.from.kind === 'me' ? null : h.from, to: h.to, when: w, res: null, go: Date.now()})); }} />
  <button className="btn pink wide big" onClick={() => run()} disabled={busy}>{busy ? <span className="spin" /> : <Ic n="fa-route" />} Najít spojení</button>
  <TimeSheet open={tsOpen} onClose={() => setTsOpen(false)} when={wh} onSet={w => { set(s => ({...s, when: w, go: s.to ? Date.now() : s.go})); }} />
  {msg ? <div className="status">{msg}</div> : null}
  {walk ? <div className="card walkres"><Ic n="fa-person-walking" /><div><b>Pěšky {fmtDist(walk.len)}</b><small>asi {Math.ceil(walk.time)} min · po chodnících a přechodech</small></div><button className="btn sm" onClick={() => nav.openMap({walk: {from: S.from || geo.me, to: S.to, r: walk}})}><Ic n="fa-map" /> Mapa</button></div> : null}
  {R && R.walkOnly && !S.walkOnly ? <div className="card walkres small"><Ic n="fa-person-walking" /><div><b>Pěšky {fmtDist(R.walkOnly.dist)}</b><small>asi {R.walkOnly.dur} min bez MHD</small></div></div> : null}
  {eu && !S.walkOnly ? <>
   {eu.its.length ? <div className="filters">
    <Chip icon="fa-arrow-right" on={S.filt.direct} onClick={() => set(s => ({...s, filt: {...s.filt, direct: !s.filt.direct}}))}>Bez přestupu</Chip>
    <Chip icon="fa-person-walking" on={S.filt.walk} onClick={() => set(s => ({...s, filt: {...s.filt, walk: !s.filt.walk}}))}>Málo chůze</Chip>
    <Chip icon="fa-star" on={isFavConn(eu.from, eu.to)} onClick={() => { toggleFavConn(eu.from, eu.to); set(s => ({...s})); }}>{isFavConn(eu.from, eu.to) ? 'V oblíbených' : 'Uložit'}</Chip>
    <Chip icon="fa-share-nodes" onClick={share}>Sdílet</Chip>
   </div> : null}
   <EuResults r={eu} busy={euBusy} filt={S.filt} onMore={async (cur, dir) => { setEuBusy(true); try { const nx = await euPlan(eu.from, eu.to, null, 0, cur); setEu(e => { const add = nx.its.filter(x => !e.its.some(y => y.key === x.key)); return dir === 'before' ? {...e, its: add.concat(e.its), prev: nx.prev} : {...e, its: e.its.concat(add), next: nx.next}; }); } catch (_) { MG.toast && MG.toast('Další spoje se nepodařilo načíst'); } setEuBusy(false); }} />
  </> : null}
  {R && R.results.length ? <AnimatedContent distance={24} duration={.5} trigger="mount">
   <div className="results">
    <button className="more-btn" onClick={() => { const d0 = C.connTimes(R, R.results[0]).dep; run({t: Math.max(0, d0 - 75), append: 'before'}); }}><Ic n="fa-angles-up" /> Dřívější spoje</button>
    <div className="filters">
     <Chip icon="fa-arrow-right" on={S.filt.direct} onClick={() => set(s => ({...s, filt: {...s.filt, direct: !s.filt.direct}}))}>Bez přestupu</Chip>
     <Chip icon="fa-bus" on={S.filt.city} onClick={() => set(s => ({...s, filt: {...s.filt, city: !s.filt.city}}))}>Jen MHD</Chip>
     <Chip icon="fa-person-walking" on={S.filt.walk} onClick={() => set(s => ({...s, filt: {...s.filt, walk: !s.filt.walk}}))}>Málo chůze</Chip>
     <Chip icon="fa-star" on={isFavConn(S.from, S.to)} onClick={() => { toggleFavConn(S.from, S.to); set(s => ({...s})); }}>{isFavConn(S.from, S.to) ? 'V oblíbených' : 'Uložit'}</Chip>
     <Chip icon="fa-share-nodes" onClick={share}>Sdílet</Chip>
    </div>
    <div className="list" ref={listRef}>{shown.map(([c, i]) => <ConnCard key={keyOf(c)} res={R} c={c} onClick={() => nav.openConnDetail(i)} />)}</div>
    {!shown.length ? <Empty icon="fa-filter" title="Filtrům nic neodpovídá">Zkus vypnout filtr nebo načíst další spoje.</Empty> : null}
    <button className="more-btn" onClick={() => { const dl = C.connTimes(R, R.results[R.results.length - 1]).dep; run({t: dl + 1, append: 'after'}); }}><Ic n="fa-angles-down" /> Další spoje</button>
   </div>
  </AnimatedContent> : null}
 </div>;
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
  <div className="home-scroll" data-lenis-prevent={place ? undefined : true}>
  <div className="sec-t">{place ? 'U místa ' + place.name : 'V okolí'}</div>
  {!near ? (place || geo.me ? <Spinner label="Hledám zastávky…" /> : <Empty icon="fa-location-crosshairs" title="Napiš místo nebo povol polohu" />) :
   !near.length ? (euOn() && !inCZ(place || geo.me) ? <EuNearby me={place || geo.me} n={8} /> : <Empty icon="fa-map-pin" title="Do 2 km tu není zastávka" />) :
   <div className="list">{near.map(([d, s]) => <StopCard key={s.g} s={s} dist={d} onClick={() => nav.openStop(s.g)} />)}</div>}
  </div>
 </>;
}

export default function Search() {
 const nav = useNav(), S = nav.search;
 return <div className="search">
  <Seg items={[['conn', 'Spojení', 'fa-route'], ['stops', 'Zastávky', 'fa-location-dot']]} value={S.mode} onChange={m => nav.setSearch(s => ({...s, mode: m}))} />
  {S.mode === 'conn' ? <ConnSearch /> : <StopSearch />}
 </div>;
}
