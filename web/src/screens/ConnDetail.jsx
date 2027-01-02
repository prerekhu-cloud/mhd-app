/* Detail spojení – časová osa jako v OpavaGO, « » posun jízdy na předchozí/další spoj, návaznost přestupů, mapa */
import React, {useEffect, useRef, useState} from 'react';
import {MG, D, C, fmtDist, fmtDur, hm, KIND_CZ} from '../core.js';
import {Ic, Info, LineBadge, DelayPill, Plat, PageHead, Empty, useStagger, VehBadgeIc} from '../ui.jsx';
import {useNav} from '../App.jsx';
import {useMGEvent, useNow} from '../hooks.js';
import {walkTotal, nX} from './Search.jsx';
import {BellBtn} from './Alerts.jsx';
import {CarrierBtn, TripSheet} from './Trip.jsx';
import {shareConn} from '../share.js';
import {loadDisrupt, disruptFor} from '../disrupt.js';

const czMid = n => !n ? MG.tf('bez mezizastávek') : MG.tf(n === 1 ? '{0} mezizastávka' : n < 5 ? '{0} mezizastávky' : '{0} mezizastávek', n);

/* skutečné pěší úseky (Valhalla po chodnících, 1,1 m/s): na první zastávku, přestupy, do cíle */
function useRealWalks(S, c) {
 const [w, setW] = useState({});
 useEffect(() => {
  if (!c || !S.from || !S.to) return; let ok = true;
  const rides = c.legs.filter(l => !l.walk), pl = g => D.pl.get(g), jobs = [];
  /* z obce (zadané jen názvem) se nastupuje přímo na její zastávce – žádná chůze ze středu obce */
  const town = S.from.kind === 'town' || S.from.kind === 'part';
  const f0 = pl(rides[0].p.s[rides[0].bi]); if (!town && (S.from.st !== f0.st || S.from.kind === 'me' || S.from.kind === 'addr')) jobs.push(['in', S.from, f0]);
  for (let k = 1; k < rides.length; k++) { const a = pl(rides[k - 1].p.s[rides[k - 1].ai]), b = pl(rides[k].p.s[rides[k].bi]); if (MG.dist(a.lat, a.lon, b.lat, b.lon) > 40) jobs.push(['x' + k, a, b]); }
  const lr = rides[rides.length - 1], fN = pl(lr.p.s[lr.ai]); if (c.egress > 0) jobs.push(['out', fN, S.to]);
  (async () => { for (const [k, a, b] of jobs) { try { const r = await C.walkRoute(a, b); if (!ok) return; setW(x => ({...x, [k]: {min: r.time, len: r.len}})); } catch (_) {} } })();
  return () => { ok = false; };
 }, [c && c.legs.map(l => l.walk ? 'w' : l.p.i + ':' + l.j).join('|')]);
 return w;
}

export default function ConnDetail({i}) {
 const nav = useNav(), S = nav.search, R = S.res;
 useMGEvent(['live', 'disrupt']); useNow(30000);
 useEffect(() => { loadDisrupt(); }, []);
 const ref = useRef(null);
 const [flash, setFlash] = useState(null), [tripOf, setTripOf] = useState(null);
 const c = R && R.results[S.sel != null ? S.sel : i];
 useStagger(ref, [c && c.legs.length]);
 const real = useRealWalks(S, c);
 if (!c) return <div className="page"><PageHead eyebrow="Spojení" title="Detail" onClose={nav.pop} /><Empty icon="fa-route" title="Spojení už není k dispozici" /></div>;
 const {dep, arr, rides} = C.connTimes(R, c), lv = C.connLive(R, c), byL = new Map(lv.map(x => [x.l, x]));
 const ok = C.connOk(R, c), nm = k => D.stName(R.n.stArr[k]);
 const shift = (li, dir) => {
  const n = C.shiftLeg(R, c, li, dir);
  if (!n) { setFlash(li + ':' + dir); setTimeout(() => setFlash(null), 900); return; }
  nav.setSearch(s => { const results = s.res.results.slice(); results[s.sel != null ? s.sel : i] = n; return {...s, res: Object.assign(s.res, {results})}; });
 };
 const first = rides[0], pb0 = D.pl.get(first.p.s[first.bi]);
 const fromTown = S.from.kind === 'town' || S.from.kind === 'part';
 const walkIn0 = fromTown ? 0 : c.acc[1] > 0 ? c.acc[1] : (c.legs[0].walk ? c.legs[0].dur : 0), walkIn = real.in ? real.in.min : walkIn0;
 const tDep1 = C.legTimes(R, first).dep, lv0 = lv[0] && lv[0].x && lv[0].x.d > 0 ? lv[0].x.d : 0, leaveAt = tDep1 - walkIn - (walkIn > 0 ? 1 : 0), nowC = C.clk(), today = R.ymd === nowC.ymd, leaveIn = Math.floor(leaveAt - nowC.m);
 let prev = null, walkBetween = 0;
 return <div className="page conn">
  <PageHead eyebrow={S.from.name + ' → ' + S.to.name} title={MG.hm(dep) + ' – ' + MG.hm(arr)} onClose={nav.pop}
   sub={fmtDur(arr - dep) + ' · ' + (nX(lv) ? MG.tf('{0}× přestup', nX(lv)) : MG.tf('přímo')) + (c.shifted ? ' · ' + MG.tf('upraveno') : '')}
   actions={<><button className="ib" title="Sdílet cestu" aria-label="Sdílet cestu" onClick={() => shareConn(R, c)}><Ic n="fa-share-nodes" /></button><BellBtn R={R} c={c} className="big" /><button className="ib" title="Na mapě" aria-label="Na mapě" onClick={() => nav.openMap({conn: true})}><Ic n="fa-map" /></button></>} />
  {S.shared ? (() => { const xN = lv[lv.length - 1] && lv[lv.length - 1].x, dN = xN && xN.d >= 1 ? Math.round(xN.d) : 0, lr = rides[rides.length - 1]; return <div className="shared-b"><Ic n="fa-share-nodes" /><span>Sdílená cesta · příjezd do <b>{D.stName(D.pl.get(lr.p.s[lr.ai]).st)}</b> v <b>{MG.hm(arr + dN)}</b>{dN ? ' (zpoždění ' + dN + ' min)' : xN ? ' · včas' : ''}</span></div>; })() : null}
  <div className="map-btns"><button className="btn pink" onClick={() => nav.openMap({conn: true})}><Ic n="fa-map-location-dot" /> Ukázat trasu na mapě</button><button className="btn fly-b" onClick={() => nav.openMap({conn: true, fly: 1})} title="Průlet trasou: pěšky na zastávku, jízda a pěšky do cíle"><Ic n="fa-play" /> Průlet</button></div>
  {walkIn > 0 ? <div className="leave"><Ic n="fa-person-walking" /><span>Vyjděte v <b>{MG.hm(leaveAt)}</b>{today && leaveIn >= 0 && leaveIn < 120 ? (leaveIn === 0 ? ' – teď' : ' – za ' + leaveIn + ' min') : ''}{today && leaveIn < 0 && leaveIn > -walkIn ? ' – už je čas vyrazit' : ''}{lv0 >= 1 ? ' · spoj má zpoždění ' + Math.round(lv0) + ' min' : ''}</span></div> : null}
  {!ok ? <div className="warn"><Ic n="fa-triangle-exclamation" /> Po posunu některý přestup nenavazuje – posuň jízdu šipkami « ».</div> : null}
  <div className="tl" ref={ref}>
   {walkIn > 0 ? <div className="st walk"><span className="st-rail" /><div className="st-b"><Ic n="fa-person-walking" /> Pěšky {walkIn} min{real.in ? ' · ' + fmtDist(real.in.len) : ''} na zastávku <b>{D.stName(pb0.st)}</b>
    <button className="btn xs" onClick={() => nav.openMap({walk: {from: S.from, to: {name: D.stName(pb0.st), lat: pb0.lat, lon: pb0.lon, st: pb0.st}}})}><Ic n="fa-diamond-turn-right" /> Navigovat</button></div></div> : null}
   {c.legs.map((l, li) => {
    if (l.walk) { if (l.from >= 0 && l.dur > 0) { const rk = 'x' + c.legs.slice(0, li).filter(x => !x.walk).length, rw = real[rk], dur = rw ? rw.min : l.dur; walkBetween += dur; return <div key={li} className="st xfer"><span className="st-rail" /><div className="st-b"><Ic n="fa-person-walking" /> Přestup pěšky {dur} min · {nm(l.from)} → {nm(l.to)} · {fmtDist(rw ? rw.len : l.dist * 1.3)}</div></div>; } return null; }
    const L = D.ln.get(l.p.l), info = byL.get(l) || {}, t = info.t || C.legTimes(R, l), pb = D.pl.get(l.p.s[l.bi]), pa = D.pl.get(l.p.s[l.ai]);
    const dl = info.x && info.x.d > 0 ? info.x.d : 0;
    let xfer = null;
    if (prev) { const g = C.xferOf(prev, l), pa0 = C.legTimes(R, prev).arr, wait = Math.round(t.dep - pa0 - walkBetween), bad = t.dep < pa0 + walkBetween + (g ? 0 : 1) - .01; xfer = <div className={'st xfer' + (bad || info.risk ? ' bad' : g ? ' guar' : '')}><span className="st-rail" /><div className="st-b"><Ic n={g && g.t === 4 ? 'fa-couch' : 'fa-arrow-right-arrow-left'} /> {g && g.t === 4 ? 'Bez přestupu' : 'Přestup'} – {D.stName(pb.st)}{wait > 0 ? ' · čekání ' + wait + ' min' : ''}{bad ? <span className="xbad">Přestup nenavazuje</span> : info.risk ? <span className="xbad">Ohrožen zpožděním (rezerva {Math.round(info.slack)} min)</span> : g ? <span className="xok">{C.xferTxt(g, l)}</span> : null}</div></div>; }
    walkBetween = 0; prev = l;
    const mids = l.p.s.slice(l.bi + 1, l.ai).map((pg, i) => { const pl = D.pl.get(pg); return {n: pl ? D.stName(pl.st) : '', req: D.isRequest(l.p, l.bi + 1 + i)}; });
    return <React.Fragment key={li}>{xfer}
     <div className="st ride" style={{'--lc': L.c}}><span className="st-rail" /><div className="st-b">
      <div className="st-top"><VehBadgeIc k={L.k} /><LineBadge L={L} p={l.p} j={l.j} big bare /><span className="st-dir">→ {D.headsign(l.p, l.j)}</span><DelayPill x={info.x} />
       <span className="sh"><button className={'sh-b' + (flash === li + ':-1' ? ' none' : '')} title="Předchozí spoj odsud" aria-label="Předchozí spoj" onClick={() => shift(li, -1)}><Ic n="fa-angles-left" /></button><button className={'sh-b' + (flash === li + ':1' ? ' none' : '')} title="Následující spoj odsud" aria-label="Následující spoj" onClick={() => shift(li, 1)}><Ic n="fa-angles-right" /></button></span></div>
      <div className="st-stop"><span className="tm">{dl >= 1 ? <><s>{hm(t.dep)}</s> {hm(t.dep + dl)}</> : hm(t.dep)}</span><b>{D.stName(pb.st)} <Plat p={l.p} j={l.j} day={l.day} k={l.bi} /></b><button className="btn xs ghost" onClick={() => nav.openStop(pb.st)}><Ic n="fa-clock" s="regular" /> odjezdy</button></div>
      {mids.length ? <details className="st-mid"><summary>{czMid(mids.length)} · {fmtDur(t.arr - t.dep)}</summary>{mids.map((x, k) => <div key={k}>{x.n}{x.req ? <Ic n="fa-hand" className="req" title="na znamení" /> : null}</div>)}</details> : <div className="st-mid plain">{czMid(0)} · {fmtDur(t.arr - t.dep)}</div>}
      <div className="st-stop"><span className="tm">{dl >= 1 ? <><s>{hm(t.arr)}</s> {hm(t.arr + dl)}</> : hm(t.arr)}</span><b>{D.stName(pa.st)} <Plat p={l.p} j={l.j} day={l.day} k={l.ai} /></b></div>
      {disruptFor(R, l).map((a, k) => <a key={'d' + k} className={'dis' + (a.type === 'výluka' ? ' plan' : '')} href={a.url || undefined} target="_blank" rel="noopener"><Ic n="fa-triangle-exclamation" /><span><b>{a.type === 'výluka' ? 'Výluka' : 'Mimořádnost'}: {a.title}</b>{a.text ? <small>{a.text}</small> : null}</span>{a.url ? <Ic n="fa-arrow-up-right-from-square" /> : null}</a>)}
      <div className="st-acts"><button className="btn xs" onClick={() => setTripOf({l, dl})}><Ic n="fa-list-ol" /> Celý spoj</button><CarrierBtn rides={[l]} /></div>
     </div></div>
    </React.Fragment>;
   })}
   {c.egress > 0 ? <div className="st walk"><span className="st-rail" /><div className="st-b"><Ic n="fa-flag-checkered" /> Pěšky {real.out ? real.out.min : c.egress} min{real.out ? ' · ' + fmtDist(real.out.len) : ''} do cíle {S.to.name}
    <button className="btn xs" onClick={() => { const lr = rides[rides.length - 1], pa = D.pl.get(lr.p.s[lr.ai]); nav.openMap({walk: {from: {name: D.stName(pa.st), lat: pa.lat, lon: pa.lon}, to: S.to}}); }}><Ic n="fa-diamond-turn-right" /> Navigovat</button></div></div> : null}
  </div>
  <TripSheet open={!!tripOf} onClose={() => setTripOf(null)} res={R} l={tripOf && tripOf.l} dl={tripOf && tripOf.dl} />
  <Info label="Odkud jsou data">Podle jízdního řádu CIS JŘ; zpoždění ze živých poloh („asi“ = odhad z polohy). Chůze podle skutečné trasy po chodnících (asi 4 km/h).</Info>
 </div>;
}
