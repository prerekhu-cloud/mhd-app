/* Celý spoj (jako v OpavaGO) a dopravce spoje („D“) s odkazem na nákup jízdenky přímo u dopravce */
import React, {useState} from 'react';
import {MG, D, C, TK, hm} from '../core.js';
import {Ic, LineBadge, Sheet} from '../ui.jsx';
import {useNav} from '../App.jsx';
import {useNow} from '../hooks.js';

/* dopravce spoje: vzor patří k jedné licenci, takže jeho dopravce je jistý (pole „a“ vzoru);
   ve starších datech bez něj: jediný dopravce linky, jinak všichni dopravci linky */
export function carrierOf(L, p) {
 const a = (L && L.a) || [];
 if (p && p.a != null && a[p.a]) return {names: [a[p.a]], sure: true};
 return {names: a, sure: a.length === 1};
}

/* e-shopy dopravců (veřejné stránky nákupu; odkaz přímo na jeden spoj dopravci veřejně nenabízejí) */
const SHOPS = [
 [/České dráhy/i, 'České dráhy', 'https://www.cd.cz/eshop/'],
 [/RegioJet|Student Agency/i, 'RegioJet', 'https://regiojet.cz/'],
 [/Leo Express/i, 'Leo Express', 'https://www.leoexpress.com/cs'],
 [/FlixBus|Flix/i, 'FlixBus', 'https://shop.flixbus.cz/'],
 [/GW ?Train|GW BUS/i, 'GW Train Regio', 'https://www.gwtr.cz/'],
 [/Arriva/i, 'Arriva', 'https://shop.arriva.cz/']
];
/* přímo nákup (e-shop), ne úvodní stránka systému; kde web jízdenky na jednu cestu neprodává, je v popisu aplikace */
const SYS_SHOP = {
 PID: ['https://www.pidlitacka.cz/', 'e-shop PID Lítačka (jednotlivé jízdenky v aplikaci PID Lítačka)'],
 IDSJMK: ['https://eshop.idsjmk.cz/', 'e-shop IDS JMK'],
 ODIS: ['https://www.odiska.cz/', 'e-shop ODIS (ODISka)'],
 IDSOK: ['https://eshop.idsok.cz/', 'e-shop IDSOK'],
 IDPK: ['https://www.cd.cz/eshop/jizdenky-IDPK/default.htm', 'jízdenky IDPK v e-shopu ČD'],
 IDZK: ['https://www.cd.cz/eshop/', 'jízdné IDZK ve vlaku v e-shopu ČD, v autobusu u řidiče'],
 DUK: ['https://www.cd.cz/eshop/', 'jízdenky DÚK v aplikaci DÚKapka nebo Můj vlak'],
 IREDO: ['https://www.cd.cz/eshop/', 'jízdenky IREDO v aplikaci IREDO, ve vlaku i v e-shopu ČD'],
 IDOL: ['https://www.cd.cz/eshop/', 'jízdenky IDOL v aplikaci Idolka, ve vlaku i v e-shopu ČD']
};
const fold = s => MG.fold(String(s || '')).replace(/\s+/g, '');
/* odkaz na jízdenku: vlak a dálkový autobus u dopravce, MHD a regionální doprava v e-shopu integrovaného systému */
export function buyLink(L, p) {
 if (!L) return null;
 const names = carrierOf(L, p).names;
 const shop = () => { for (const n of names) for (const [re, label, url] of SHOPS) if (re.test(n)) return {label, url, how: 'e-shop dopravce'}; return null; };
 const sysLink = () => {
  const s = L.sys && TK && TK.SYS ? TK.SYS.find(x => fold(x.name) === fold(L.sys) || fold(x.id) === fold(L.sys)) : null; if (!s) return null;
  const d = SYS_SHOP[s.id]; if (d) return {label: s.name, url: d[0], how: d[1]};
  const l = (s.links || []).find(x => /e-shop|eshop|elektronick|aplikac/i.test(x[0]));
  return {label: s.name, url: l ? l[1] : s.web, how: l ? l[0] : 'jízdné ' + s.name};
 };
 if (L.k === 'vlak' || L.k === 'mezi') return shop() || sysLink();
 return sysLink() || shop();
}

/* tlačítko „D“: kdo spoj provozuje a kde koupit jízdenku */
export function CarrierBtn({rides, className}) {
 const [open, setOpen] = useState(false);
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
     {b ? <a className="btn xs" href={b.url} target="_blank" rel="noopener" onClick={e => e.stopPropagation()}><Ic n="fa-ticket" /> Jízdenka</a> : <small className="mut">u řidiče</small>}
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
     <span className="ta-dot" /><span className="ta-n">{pl ? D.stName(pl.st) : '?'}{D.isRequest(p, k) ? <Ic n="fa-hand" className="req" /> : null}{k === l.bi ? <em>nástup</em> : k === l.ai ? <em>výstup</em> : null}</span>
     <b className="num">{d >= 1 && !past ? <><s>{hm(t)}</s> {hm(t + d)}</> : hm(t)}</b>
    </div>
    {moving && k === at ? <div className="ta veh" style={{'--lc': L.c}}><span className="ta-dot" /><span className="ta-n">{today ? 'vozidlo je teď tady' : ''}</span></div> : null}
   </React.Fragment>;
  })}</div>
  <button className="btn wide" onClick={() => { onClose(); nav.openMap({trip: {pi: p.i, j: l.j, day: l.day, from: l.bi}}); }}><Ic n="fa-map" /> Trasa na mapě</button>
 </Sheet>;
}
