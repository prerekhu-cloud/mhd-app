/* Celý spoj (jako v OpavaGO) a dopravce spoje („D“) s odkazem na nákup jízdenky přímo u dopravce */
import React, {useState} from 'react';
import {MG, D, C, TK, hm} from '../core.js';
import {Ic, LineBadge, Sheet} from '../ui.jsx';
import {useNav} from '../App.jsx';
import {useNow} from '../hooks.js';

/* dopravce spoje a kde koupit jízdenku – sdílené s rádcem (app/js/tickets.js) */
export const carrierOf = (L, p) => TK.carrierOf(L, p);
export const buyLink = (L, p) => TK.buyLink(L, p);

const DOW = ['ne', 'po', 'út', 'st', 'čt', 'pá', 'so'];
const dayOf = (ymd, t) => { const d = new Date(ymd + 'T12:00:00'); d.setDate(d.getDate() + Math.floor(t / 1440)); return d; };
const dTxt = d => DOW[d.getDay()] + ' ' + d.getDate() + '. ' + (d.getMonth() + 1) + '. ' + d.getFullYear();
const lineTxt = (L, p, j) => L.k === 'vlak' ? D.trainLabel(L, p.n && p.n[j]) : (L.k === 'mezi' ? 'spoj ' : 'linka ') + L.n;
const stOf = (l, k) => { const pl = D.pl.get(l.p.s[k]); return pl ? D.stName(pl.st) : '?'; };

async function copyTxt(txt, msg) {
 let ok = false;
 try { await navigator.clipboard.writeText(txt); ok = true; } catch (_) {
  const ta = document.createElement('textarea'); ta.value = txt; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;opacity:0;top:0';
  document.body.appendChild(ta); ta.select(); try { ok = document.execCommand('copy'); } catch (e) {} ta.remove();
 }
 if (MG.toast) MG.toast(ok ? msg : 'Kopírování se nepovedlo – opište: ' + txt, 4000);
}

/* jízdy seskupené podle místa nákupu: navazující vlaky ČD = jedna jízdenka od prvního nástupu po poslední výstup */
export function ticketGroups(res, rides) {
 const out = [];
 for (const l of rides) {
  const L = D.ln.get(l.p.l); if (!L) continue;
  const b = buyLink(L, l.p), t = C.legTimes(res, l), last = out[out.length - 1];
  if (last && b && last.b && last.b.label === b.label) { last.rides.push(l); last.arr = t.arr; continue; }
  out.push({b, rides: [l], dep: t.dep, arr: t.arr});
 }
 return out;
}

function CopyBtn({txt, what}) {
 return <button type="button" className="tk-cp" title={'Zkopírovat ' + what} aria-label={'Zkopírovat ' + what} onClick={() => copyTxt(txt, 'Zkopírováno: ' + txt)}><Ic n="fa-copy" s="regular" /></button>;
}

/* nákup jízdenky: přesně co zadat v e-shopu (stanice, datum, čas, vlak) a tlačítko přímo do e-shopu */
/* platba kartou ve voze (jen kde je ověřená); u více linek s různým údajem i s číslem linky */
function cardInfo(rides) {
 const r = rides.map(l => { const L = D.ln.get(l.p.l); return [L, TK.cardOnBoard(L, l.p)]; });
 const uniq = [...new Set(r.map(x => x[1]))];
 if (uniq.length === 1) return uniq[0] ? [uniq[0]] : [];
 return r.filter(x => x[1]).map(x => D.lineText(x[0]) + ': ' + x[1]).filter((t, i, A) => A.indexOf(t) === i);
}
export function TicketSheet({open, onClose, res, rides}) {
 if (!open || !res || !rides || !rides.length) return null;
 const groups = ticketGroups(res, rides);
 return <Sheet open={open} onClose={onClose} title="Jízdenka">
  <div className="tk">{groups.map((g, gi) => {
   const l0 = g.rides[0], lN = g.rides[g.rides.length - 1], from = stOf(l0, l0.bi), to = stOf(lN, lN.ai);
   const day = dayOf(res.ymd, g.dep), dur = Math.round(g.arr - g.dep), b = g.b;
   const lines = g.rides.map(l => { const L = D.ln.get(l.p.l); return lineTxt(L, l.p, l.j) + ' ' + hm(C.legTimes(res, l).dep); }).join(', ');
   const pr = b && b.sys && b.sys.prices;
   return <div key={gi} className="tk-g">
    <div className="tk-h">{g.rides.map((l, i) => <LineBadge key={i} L={D.ln.get(l.p.l)} p={l.p} j={l.j} icon />)}
     <span className="tk-ht"><b>{b ? b.label : 'Jízdenka u řidiče'}</b>{b && !b.carrier ? <small>{b.how}</small> : null}</span></div>
    {cardInfo(g.rides).map((t, i) => <div key={'c' + i} className="tk-card"><Ic n="fa-credit-card" /><span>{t}</span></div>)}
    {b ? <>
     <ol className="tk-steps">
      <li><span>Odkud</span><b>{from}</b><CopyBtn txt={from} what="odkud" /></li>
      <li><span>Kam</span><b>{to}</b><CopyBtn txt={to} what="kam" /></li>
      <li><span>Kdy</span><b>{dTxt(day)} · {hm(g.dep)}</b></li>
      <li><span>{b.carrier ? 'Spoj' : 'Na cestě'}</span><b>{b.carrier ? lines : dur + ' min · ' + lines}</b></li>
     </ol>
     {pr ? <div className="tk-pr"><small>{pr.title} · {pr.valid}</small>{pr.rows.map((r, i) => <span key={i}>{r[0]} <b>{r[1]} Kč</b></span>)}</div> : null}
     <a className="btn acc wide tk-go" href={b.url} target="_blank" rel="noopener" onClick={() => copyTxt(from, 'Zkopírováno „' + from + '“ – v e-shopu vložte do pole Odkud')}>
      <Ic n="fa-ticket" /> Koupit – {b.short || b.label} <Ic n="fa-arrow-up-right-from-square" /></a>
    </> : null}
   </div>;
  })}</div>
 </Sheet>;
}

/* tlačítko „Jízdenka“ (detail spojení) */
export function TicketBtn({res, rides, className, label}) {
 const [open, setOpen] = useState(false);
 return <>
  <button type="button" className={'btn xs ghost' + (className ? ' ' + className : '')} onClick={e => { e.stopPropagation(); setOpen(true); }}><Ic n="fa-ticket" /> {label || 'Jízdenka'}</button>
  <TicketSheet open={open} onClose={() => setOpen(false)} res={res} rides={rides} />
 </>;
}

/* tlačítko „D“: kdo spoj provozuje a kde koupit jízdenku */
export function CarrierBtn({rides, res, className}) {
 const [open, setOpen] = useState(false), [tix, setTix] = useState(null);
 return <>
  <button type="button" className={'ib sm dbtn' + (className ? ' ' + className : '')} title="Dopravce" aria-label="Dopravce spoje" onClick={e => { e.stopPropagation(); setOpen(true); }}>D</button>
  <Sheet open={open} onClose={() => setOpen(false)} title="Dopravce">
   <div className="carr">{rides.map((l, i) => {
    const L = D.ln.get(l.p.l), cr = carrierOf(L, l.p), b = buyLink(L, l.p);
    return <div key={i} className="carr-r">
     <LineBadge L={L} p={l.p} j={l.j} icon />
     <div className="carr-tx"><b>{cr.names.length ? (cr.sure ? cr.names[0] : cr.names.join(', ')) : 'Dopravce neuveden'}</b>
      {!cr.sure && cr.names.length > 1 ? <small>linku provozuje jeden z uvedených dopravců</small> : null}
      {L.sys && L.sys !== 'vlak' ? <small>{L.sys}</small> : null}</div>
     {b ? (res ? <button type="button" className="btn xs" onClick={e => { e.stopPropagation(); setOpen(false); setTix(rides); }}><Ic n="fa-ticket" /> Jízdenka</button>
       : <a className="btn xs" href={b.url} target="_blank" rel="noopener" onClick={e => e.stopPropagation()}><Ic n="fa-ticket" /> Jízdenka</a>) : <small className="mut">u řidiče</small>}
    </div>;
   })}</div>
  </Sheet>
  <TicketSheet open={!!tix} onClose={() => setTix(null)} res={res} rides={tix} />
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
     <span className="ta-dot" /><span className="ta-n">{pl ? D.stName(pl.st) : '?'}{D.isRequest(p, k) ? <Ic n="fa-hand" className="req" /> : null}{k === l.bi ? <em>nástup</em> : k === l.ai ? <em>výstup</em> : null}</span>
     <b className="num">{d >= 1 && !past ? <><s>{hm(t)}</s> {hm(t + d)}</> : hm(t)}</b>
    </div>
    {moving && k === at ? <div className="ta veh" style={{'--lc': L.c}}><span className="ta-dot" /><span className="ta-n">{today ? 'vozidlo je teď tady' : ''}</span></div> : null}
   </React.Fragment>;
  })}</div>
  <button className="btn wide" onClick={() => { onClose(); nav.openMap({trip: {pi: p.i, j: l.j, day: l.day, from: l.bi}}); }}><Ic n="fa-map" /> Trasa na mapě</button>
 </Sheet>;
}
