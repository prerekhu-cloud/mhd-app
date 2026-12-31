/* Oblíbené linky a spojení (jako v OpavaGO): vždy ukazují nejbližší odjezd z nejbližší zastávky */
import {needsEU, hmTz, minsTo} from '../eu.js';
import {natFirst} from '../nat.js';
import React, {useEffect, useMemo, useState} from 'react';
import {MG, D, C, geo, walkMin, KIND_CZ} from '../core.js';
import {Ic, LineBadge, Sheet, until, Marquee} from '../ui.jsx';
import {useNav} from '../App.jsx';
import {useMGEvent, useNow} from '../hooks.js';

export const favLines = () => MG.store.get('fav-linky', []) || [];
export const favConns = () => MG.store.get('fav-spojeni', []) || [];
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const saveL = L => { MG.store.set('fav-linky', L); MG.emit('favs'); };
const saveC = L => { MG.store.set('fav-spojeni', L); MG.emit('favs'); };

/* linka se po změně jízdních řádů může přečíslovat – dohledá se podle čísla, druhu a města/systému */
export const resolveLine = (f) => {
 const L = D.ln.get(f.li); if (L && String(L.n) === String(f.n) && L.k === f.k) return L;
 for (const x of D.ln.values()) if (String(x.n) === String(f.n) && x.k === f.k && (x.city || '') === (f.city || '') && (x.sys || '') === (f.sys || '')) return x;
 return null;
};
export const isFavLine = (L) => favLines().some(f => f.li === L.i || (String(f.n) === String(L.n) && f.k === L.k && (f.city || '') === (L.city || '')));
export const toggleFavLine = (L) => {
 const F = favLines(), i = F.findIndex(f => f.li === L.i || (String(f.n) === String(L.n) && f.k === L.k && (f.city || '') === (L.city || '')));
 if (i >= 0) { F.splice(i, 1); saveL(F); MG.toast && MG.toast('Linka odebrána z oblíbených'); return false; }
 F.push({id: 'L' + L.i, li: L.i, n: String(L.n), k: L.k, city: L.city || '', sys: L.sys || ''}); saveL(F); MG.toast && MG.toast(MG.tf('Linka {0} je v oblíbených', D.lineText(L))); return true;
};
const ptOf = p => p ? {name: p.name, lat: +(+p.lat).toFixed(6), lon: +(+p.lon).toFixed(6), st: p.st, kind: p.kind === 'me' ? 'me' : p.kind} : null;
export const connKey = (a, b) => (a && a.kind === 'me' ? 'me' : a ? a.name : '') + '→' + (b ? b.name : '');
export const isFavConn = (a, b) => favConns().some(f => f.id === connKey(a, b));
export const toggleFavConn = (a, b) => {
 const F = favConns(), id = connKey(a, b), i = F.findIndex(f => f.id === id);
 if (i >= 0) { F.splice(i, 1); saveC(F); MG.toast && MG.toast('Spojení odebráno z oblíbených'); return false; }
 F.push({id, from: ptOf(a), to: ptOf(b)}); saveC(F); MG.toast && MG.toast('Spojení uloženo do oblíbených'); return true;
};

/* nejbližší zastávka linky v daném směru k poloze uživatele (nebo k ref. bodu) */
export function nearestOnLine(L, dir, ref) {
 let best = null, bd = 1e12;
 for (const p of L.pats) {
  if ((p.d ? 1 : 0) !== dir) continue;
  for (let k = 0; k < p.s.length - 1; k++) {
   const pl = D.pl.get(p.s[k]); if (!pl || !D.canBoard(p, k)) continue;
   const d = MG.dist(ref.lat, ref.lon, pl.lat, pl.lon); if (d < bd) { bd = d; best = pl.st; }
  }
 }
 return best == null ? null : {g: best, d: bd};
}

/* směry oblíbené linky k zobrazení: na konečné zastávce jen ten, který z ní odjíždí */
export function termDirs(L, g, nd) {
 const term = L.pats.some(p => { const pl = D.pl.get(p.s[p.s.length - 1]); return pl && pl.st === g; });
 if (!term) return [0, 1];
 const from = [0, 1].filter(dir => nd[dir] && nd[dir].g === g);
 return from.length ? from : [0, 1];
}
/* „za 6 min“; čas (16:38) jen u odjezdu za víc než hodinu */
export const inMin = (t, nowM) => { const x = Math.round(t - nowM); return x <= 0 ? 'teď' : x <= 60 ? 'za ' + x + ' min' : MG.hm2(t); };

/* oblíbená linka: „Linka 219 ze zastávky Městský hřbitov“ a nejbližší odjezd z ní do obou směrů
   (je-li zastávka pro jeden směr konečná, vezme se pro něj jeho nejbližší zastávka) */
export function FavLineCard({f}) {
 const nav = useNav(); useMGEvent(['live', 'me']); useNow(15000);
 const L = resolveLine(f);
 const info = useMemo(() => {
  if (!L) return null;
  const ref = geo.me || C.refPt();
  const nd = [nearestOnLine(L, 0, ref), nearestOnLine(L, 1, ref)], best = nd.filter(Boolean).sort((a, b) => a.d - b.d)[0];
  if (!best) return null;
  const depsAt = g => C.depItems(g, {limit: 80, horizon: 300}).filter(x => x.d.L === L);
  const dep0 = depsAt(best.g), rows = [];
  /* nejbližší zastávka je konečná → jen směr, který z ní odjíždí */
  const dirs = termDirs(L, best.g, nd);
  for (const dir of dirs) {
   let g = best.g, items = dep0.filter(x => (x.d.p.d ? 1 : 0) === dir);
   if (!items.length && nd[dir] && nd[dir].g !== best.g) { g = nd[dir].g; items = depsAt(g).filter(x => (x.d.p.d ? 1 : 0) === dir); }
   if (!nd[dir] && !items.length) continue;
   const p = L.pats.find(q => (q.d ? 1 : 0) === dir), end = p ? D.pl.get(p.s[p.s.length - 1]) : null;
   rows.push({g, x: items[0], nx: items[1], head: D.shortName(items[0] ? D.headsign(items[0].d.p, items[0].d.j) : end ? D.stName(end.st) : 'směr ' + (dir + 1), L.city || '')});
  }
  rows.sort((a, b) => (a.x ? a.x.exp : 1e9) - (b.x ? b.x.exp : 1e9));
  return {g: best.g, d: best.d, rows};
 }, [L, geo.me && Math.round(geo.me.lat * 1000), geo.me && Math.round(geo.me.lon * 1000), Math.floor(Date.now() / 30000)]);
 if (!L) return <div className="fcard"><span className="fcard-tx"><b>Linka {f.n}</b><small>v aktuálních jízdních řádech není</small></span><button className="ib sm" aria-label="Odebrat" onClick={() => saveL(favLines().filter(x => x.id !== f.id))}><Ic n="fa-trash" /></button></div>;
 const c = C.clk(), sn = g => D.shortName(D.stName(g), L.city || '');
 return <div className="fcard big flc">
  <div className="flc-top">
   <button className="flc-b" onClick={() => info && nav.openStop(info.g)} aria-label={'Odjezdy linky ' + D.lineText(L)}><LineBadge L={L} big /></button>
   <button className="fcard-tx" onClick={() => info && nav.openStop(info.g)} style={{textAlign: 'left'}}><b>{L.k === 'vlak' ? 'Vlak' : 'Linka'} {D.lineText(L)}</b><small>{info ? 'ze zastávky ' + sn(info.g) : 'v okolí nejede'}</small></button>
   <button className="ib sm" aria-label="Odebrat z oblíbených" title="Odebrat z oblíbených" onClick={() => toggleFavLine(L)}><Ic n="fa-xmark" /></button>
  </div>
  {info ? <div className="flc-rows">{info.rows.map((r, i) => <button key={i} className="flc-row" onClick={() => nav.openStop(r.g)}>
    <Ic n="fa-arrow-right" className="flc-ar" /><span className="flc-h"><Marquee><b>{r.head}</b>{r.g !== info.g ? <small> · ze zastávky {sn(r.g)}</small> : null}</Marquee></span>
    {r.x ? <DepTimes x={r.x} nx={r.nx} c={c} /> : <small className="mut">teď nejede</small>}
   </button>)}</div> : null}
 </div>;
}

/* nejbližší a další odjezd v minutách („za 6 min“, „za 18 min“); čas jen u odjezdu za víc než hodinu */
function DepTimes({x, nx, c}) {
 const m = Math.round(x.exp - c.m);
 return <span className="flc-t"><b className={m <= 1 ? 'now' : x.x && x.x.d > .5 ? 'late' : ''}>{inMin(x.exp, c.m)}</b>{nx ? <span title="další odjezd">{inMin(nx.exp, c.m)}</span> : null}</span>;
}

/* odjezdy z oblíbené zastávky: po lince a směru nejbližší odjezd a další; chybějící data okresu se dočtou */
export function StopDepRows({g, lat, lon, n}) {
 const nav = useNav(); useMGEvent(['live', 'pack']); useNow(15000);
 const has = D.st.has(g), [, bump] = useState(0);
 useEffect(() => {
  if (has) return; let ok = true;
  const oi = isFinite(lat) ? D.okresAt(lat, lon) : -1;
  if (oi >= 0) D.loadOkres(oi).then(() => ok && bump(x => x + 1)).catch(() => {});
  return () => { ok = false; };
 }, [g, has]);
 if (!has) return <small className="mut">Načítám odjezdy…</small>;
 const c = C.clk(), groups = new Map();
 for (const it of C.depItems(g, {limit: 60, horizon: 240})) {
  const L = it.d.L, head = D.shortName(D.headsign(it.d.p, it.d.j), L.city || ''), k = L.i + '|' + head;
  const e = groups.get(k); if (e) { if (!e.nx) e.nx = it; } else groups.set(k, {L, head, x: it, nx: null});
 }
 const rows = [...groups.values()].slice(0, n || 4);
 if (!rows.length) return <small className="mut">Teď odsud nic nejede.</small>;
 return <div className="flc-rows">{rows.map((r, i) => <button key={i} className="flc-row" onClick={() => nav.openStop(g)}>
  <LineBadge L={r.L} p={r.x.d.p} j={r.x.d.j} /><span className="flc-h"><Marquee><b>{r.head}</b></Marquee></span><DepTimes x={r.x} nx={r.nx} c={c} />
 </button>)}</div>;
}

export function FavConnCard({f}) {
 const nav = useNav(); useMGEvent(['me']); const now = useNow(30000);
 const [r, setR] = useState(null);
 const from = f.from && f.from.kind === 'me' ? (geo.me ? {kind: 'me', name: 'Moje poloha', lat: geo.me.lat, lon: geo.me.lon} : null) : f.from;
 useEffect(() => {
  if (!from || !f.to) return; let ok = true; const c = C.clk(), ac = new AbortController();
  /* oblíbené spojení mimo ČR: nejbližší spojení z evropských jízdních řádů */
  if (needsEU(from, f.to)) natFirst(from, f.to, c.ymd, Math.ceil(c.m)).then(x => { if (ok) setR(x && x.its.length ? {eu: x.its.find(it => minsTo(it.dep) >= 0) || x.its[0]} : null); }).catch(() => ok && setR(null));
  else C.planTrip(from, f.to, c.ymd, Math.ceil(c.m), 2, {signal: ac.signal, budget: 3000}).then(x => { if (ok) setR(x && !x.err ? x : null); }).catch(() => ok && setR(null));
  return () => { ok = false; ac.abort(); };
 }, [f.id, from && Math.round(from.lat * 500), from && Math.round(from.lon * 500), Math.floor(now / 120000)]);
 const c = C.clk(), first = r && r.results && r.results[0];
 let info = null;
 if (first) {
  const {dep, arr, rides} = C.connTimes(r, first), lv = C.connLive(r, first), d0 = lv[0] && lv[0].x && lv[0].x.d > 0 ? lv[0].x.d : 0;
  const l0 = rides[0], st0 = D.stName(D.pl.get(l0.p.s[l0.bi]).st), t0 = C.legTimes(r, l0).dep + d0;
  info = <div className="fs-row"><span className="fs-t">{MG.hm(dep + d0)}</span><span className="mut" style={{fontSize: 13}}>{until(t0, c.m) === 'teď' ? 'odjezd teď' : 'odjezd ' + until(t0, c.m)} z {st0} · {C.fmtDur(arr - dep)}</span><span className="fs-l">{rides.map((l, i) => <LineBadge key={i} L={D.ln.get(l.p.l)} p={l.p} j={l.j} />)}</span></div>;
 }
 return <div className="fcard big">
  <div className="fcard-top"><span className="fcard-ic"><Ic n="fa-route" /></span><span className="fcard-tx"><b>{f.from ? f.from.name : '?'} → {f.to ? f.to.name : '?'}</b><small>oblíbené spojení</small></span>
   <button className="ib sm" aria-label="Odebrat z oblíbených" title="Odebrat" onClick={() => saveC(favConns().filter(x => x.id !== f.id))}><Ic n="fa-star" /></button></div>
  {!from ? <small className="mut">Povolte polohu pro spojení odsud.</small> : info || <small className="mut">{r === null ? 'Hledám nejbližší spojení…' : 'Dnes už nic nejede'}</small>}
  <div className="fcard-acts"><button className="btn sm pink" onClick={() => nav.connTo(f.to, from || undefined)}><Ic n="fa-magnifying-glass" /> Všechna spojení</button></div>
 </div>;
}

/* výběr linky do oblíbených: zastávky v okolí → jejich linky, nebo hledání čísla linky */
export function AddLineSheet({open, onClose}) {
 useMGEvent('favs');
 const [q, setQ] = useState('');
 const lines = useMemo(() => {
  if (!open) return [];
  const ref = geo.me || C.refPt(), seen = new Set(), out = [];
  const qq = q.trim().toLowerCase();
  const near = [...D.st.values()].map(s => [MG.dist(ref.lat, ref.lon, s.lat, s.lon), s]).filter(x => x[0] < (qq ? 30000 : 2500)).sort((a, b) => a[0] - b[0]).slice(0, qq ? 400 : 60);
  for (const [, s] of near) for (const L of D.stLines(s.g)) {
   const k = D.lineText(L) + '|' + L.k + '|' + (L.city || ''); if (seen.has(k)) continue;
   if (qq && !String(D.lineText(L)).toLowerCase().startsWith(qq)) continue;
   seen.add(k); out.push(L);
  }
  return out.sort((a, b) => D.kindOrder.indexOf(a.k) - D.kindOrder.indexOf(b.k) || String(D.lineText(a)).localeCompare(String(D.lineText(b)), 'cs', {numeric: true})).slice(0, 120);
 }, [open, q]);
 return <Sheet open={open} onClose={onClose} title="Oblíbená linka">
  <input className="inp" placeholder="Číslo linky, např. 204" value={q} onChange={e => setQ(e.target.value)} inputMode="search" style={{marginBottom: 12}} />
  <div className="lab">{q ? 'Linky v okolí s tímto číslem' : 'Linky v okolí'}</div>
  <div className="fl-pick">{lines.map(L => <span key={L.i} className={'ln' + (L.k === 'vlak' ? ' train' : '')} style={{'--lc': L.c || '#777', '--lt': L.tc || '#fff', outline: isFavLine(L) ? '3px solid var(--warm)' : 'none'}} role="button" tabIndex={0} onClick={() => toggleFavLine(L)}>{D.lineText(L)}</span>)}</div>
  {!lines.length ? <p className="mut">Nic nenalezeno.</p> : null}
  <button className="btn pink wide" onClick={onClose}><Ic n="fa-check" /> Hotovo</button>
 </Sheet>;
}
