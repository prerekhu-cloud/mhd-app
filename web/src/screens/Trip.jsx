/* Celý spoj (jako v OpavaGO) a dopravce spoje („D“) */
import React, {useState} from 'react';
import {D, C, hm} from '../core.js';
import {Ic, LineBadge, Plat, Sheet} from '../ui.jsx';
import {useNav} from '../App.jsx';
import {useNow} from '../hooks.js';

/* dopravce spoje: vzor patří k jedné licenci, takže jeho dopravce je jistý (pole „a“ vzoru);
   ve starších datech bez něj: jediný dopravce linky, jinak všichni dopravci linky */
export const carrierOf = (L, p) => {
 const a = (L && L.a) || [];
 if (p && p.a != null && a[p.a]) return {names: [a[p.a]], sure: true};
 return {names: a, sure: a.length === 1};
};

/* tlačítko „D“: kdo spoj provozuje */
export function CarrierBtn({rides, className}) {
 const [open, setOpen] = useState(false);
 return <>
  <button type="button" className={'ib sm dbtn' + (className ? ' ' + className : '')} title="Dopravce" aria-label="Dopravce spoje" onClick={e => { e.stopPropagation(); setOpen(true); }}>D</button>
  <Sheet open={open} onClose={() => setOpen(false)} title="Dopravce">
   <div className="carr">{rides.map((l, i) => {
    const L = D.ln.get(l.p.l), cr = carrierOf(L, l.p);
    return <div key={i} className="carr-r">
     <LineBadge L={L} p={l.p} j={l.j} icon />
     <div className="carr-tx"><b>{cr.names.length ? (cr.sure ? cr.names[0] : cr.names.join(', ')) : 'Dopravce neuveden'}</b>
      {!cr.sure && cr.names.length > 1 ? <small>linku provozuje jeden z uvedených dopravců</small> : null}
      {L.sys && L.sys !== 'vlak' ? <small>{L.sys}</small> : null}</div>
    </div>;
   })}</div>
  </Sheet>
 </>;
}

/* celý spoj: všechny zastávky od výchozí po konečnou, úsek jízdy zvýrazněný, kde je vozidlo teď */
export function TripSheet({open, onClose, res, l, dl}) {
 const nav = useNav(); useNow(20000);
 if (!open || !l) return null;
 const p = l.p, L = D.ln.get(p.l), dep = p.dep[l.prof], arr = p.arr[l.prof], n = p.s.length;
 const st0 = p.T[3 * l.j] + (l.day - res.qday) * 1440, now = C.clk(), today = res.ymd === now.ymd, d = dl || 0;
 const tNow = today ? now.m - d : -1e9;                       /* poloha podle jízdního řádu posunutého o zpoždění */
 let at = -1; for (let k = 0; k < n; k++) if (st0 + dep[k] <= tNow) at = k;
 const moving = at >= 0 && at < n - 1 && st0 + dep[at] < tNow;
 const cr = carrierOf(L, p);
 return <Sheet open={open} onClose={onClose} title="Celý spoj">
  <div className="trip-h"><LineBadge L={L} p={p} j={l.j} big icon /><div><b>→ {D.headsign(p, l.j)}</b><small>{cr.names.length ? (cr.sure ? cr.names[0] : cr.names.join(', ')) : ''}{d >= 1 ? ' · zpoždění ' + Math.round(d) + ' min' : ''}</small></div></div>
  <div className="trip-all">{p.s.map((pg, k) => {
   const pl = D.pl.get(pg), t = st0 + (k === 0 ? dep[k] : arr[k]), ride = k >= l.bi && k <= l.ai, past = today && k <= at && !(k === at && !moving);
   return <React.Fragment key={k}>
    <div className={'ta' + (ride ? ' ride' : '') + (past ? ' past' : '') + (k === l.bi ? ' on' : '') + (k === l.ai ? ' off' : '')} style={{'--lc': L.c}}>
     <span className="ta-dot" /><span className="ta-n">{pl ? D.stName(pl.st) : '?'}{D.isRequest(p, k) ? <Ic n="fa-hand" className="req" /> : null}{k === l.bi ? <em>nástup</em> : k === l.ai ? <em>výstup</em> : null}<Plat p={p} j={l.j} day={l.day} k={k} /></span>
     <b className="num">{d >= 1 && !past ? <><s>{hm(t)}</s> {hm(t + d)}</> : hm(t)}</b>
    </div>
    {moving && k === at ? <div className="ta veh" style={{'--lc': L.c}}><span className="ta-dot" /><span className="ta-n">{today ? 'vozidlo je teď tady' : ''}</span></div> : null}
   </React.Fragment>;
  })}</div>
  <button className="btn wide" onClick={() => { onClose(); nav.openMap({trip: {pi: p.i, j: l.j, day: l.day, from: l.bi}}); }}><Ic n="fa-map" /> Trasa na mapě</button>
 </Sheet>;
}
