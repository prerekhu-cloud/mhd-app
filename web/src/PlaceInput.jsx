/* našeptávač míst jako v OpavaGO: moje poloha, Moje místa, zastávky celé ČR s linkami, adresy (Photon).
   Návrhy jsou seřazené i podle vzdálenosti od druhého konce cesty (near), jinak od polohy uživatele,
   a v prázdném poli nabízí zastávky poblíž. */
import React, {useEffect, useRef, useState} from 'react';
import {D, C, MG, stIcon, geo} from './core.js';
import {Ic, LineBadge} from './ui.jsx';
import {useDebounced} from './hooks.js';

const refOf = (opt) => opt.near && isFinite(opt.near.lat) ? opt.near : geo.me;
export async function suggestPlaces(q, opt) {
 opt = opt || {}; const out = [], f = MG.fold(q), F = C.favs(), ref = refOf(opt);
 const dd = r => ref && isFinite(r.lat) ? MG.dist(ref.lat, ref.lon, r.lat, r.lon) : null;
 if (!f) {
  if (opt.me) out.push({kind: 'me', name: 'Moje poloha', sub: geo.me ? 'aktuální poloha' : 'zjistit polohu'});
  for (const x of F) out.push({kind: 'fav', icon: x.icon, name: x.label, sub: x.name, lat: x.lat, lon: x.lon, st: x.st});
  if (ref) for (const [d, s] of await C.nearestStops(ref.lat, ref.lon, 4, 1200)) out.push({kind: 'stop', name: s.name, sub: 'poblíž', lat: s.lat, lon: s.lon, st: s.g, ok: s.ok, m: s.m, d});
  return out;
 }
 if (opt.me && 'moje poloha'.startsWith(f)) out.push({kind: 'me', name: 'Moje poloha', sub: 'aktuální poloha'});
 for (const x of F) if (MG.fold(x.label + ' ' + x.name).includes(f)) out.push({kind: 'fav', icon: x.icon, name: x.label, sub: x.name, lat: x.lat, lon: x.lon, st: x.st});
 for (const s of await C.findStops(q, 7, ref || undefined)) out.push({kind: 'stop', name: s.name, sub: D.okresy[s.ok] ? 'okres ' + D.okresy[s.ok].name : '', lat: s.lat, lon: s.lon, st: s.g, ok: s.ok, m: s.m, d: dd(s)});
 return out;
}
/* adresy z Photonu: pořadí podle shody, ale bližší k druhému konci cesty dopředu */
export async function suggestAddr(q, opt) {
 const ref = refOf(opt || {}), r = await C.geocode(q, 6, ref || undefined);
 if (!ref) return r.slice(0, 4);
 return r.map((x, i) => ({...x, d: MG.dist(ref.lat, ref.lon, x.lat, x.lon)})).map((x, i) => [i * .35 + Math.log10(1 + x.d / 2000), x]).sort((a, b) => a[0] - b[0]).slice(0, 4).map(x => x[1]);
}

export function SugList({items, onPick, hi}) {
 return <div className="sug" data-lenis-prevent>
  {items.map((r, i) => {
   const ic = r.kind === 'me' ? 'fa-location-crosshairs' : r.kind === 'fav' ? (r.icon || 'fa-star') : r.kind === 'addr' ? 'fa-location-dot' : stIcon(r.m);
   const lines = r.kind === 'stop' ? D.stLines(r.st).slice(0, 9) : [];
   return <button key={i} className={'sg' + (i === hi ? ' hi' : '')} onPointerDown={e => e.preventDefault()} onClick={() => onPick(r)}>
    <span className={'sg-ic ' + r.kind}><Ic n={ic} /></span>
    <span className="sg-tx"><b>{r.name}</b>{r.sub === 'poblíž' ? <small>zastávka poblíž</small> : null}{lines.length ? <span className="sg-ln">{lines.map(L => <LineBadge key={L.i} L={L} />)}{D.stLines(r.st).length > 9 ? <span className="ln more">+{D.stLines(r.st).length - 9}</span> : null}</span> : <small>{r.sub || (r.kind === 'addr' ? 'adresa' : '')}</small>}</span>
    {r.d != null && r.kind !== 'fav' ? <span className="sg-d">{r.d < 950 ? Math.round(r.d / 10) * 10 + ' m' : r.d < 9500 ? (r.d / 1000).toFixed(1).replace('.', ',') + ' km' : Math.round(r.d / 1000) + ' km'}</span> : null}
   </button>;
  })}
 </div>;
}

/* pole s našeptávačem; value = vybrané místo {name, lat, lon, st?} */
export default function PlaceInput({value, onPick, placeholder, icon, me, autoFocus, onClear, onEnterEmpty, className, near}) {
 const [text, setText] = useState(value ? value.name : '');
 const [focus, setFocus] = useState(false);
 const [items, setItems] = useState([]);
 const [hi, setHi] = useState(-1);
 const q = useDebounced(text, 140), inp = useRef(null), seq = useRef(0);
 useEffect(() => { setText(value ? value.name : ''); }, [value && value.name, value && value.lat]);
 useEffect(() => { if (autoFocus && inp.current) setTimeout(() => inp.current && inp.current.focus(), 250); }, [autoFocus]);
 useEffect(() => {
  if (!focus) return; const my = ++seq.current;
  const v = q.trim();
  if (value && v === value.name) { suggestPlaces('', {me, near}).then(r => my === seq.current && setItems(r)); return; }
  suggestPlaces(v, {me, near}).then(async r => {
   if (my !== seq.current) return; setItems(r); setHi(-1);
   if (v.length >= 3) { const ad = await suggestAddr(v, {near}); if (my !== seq.current) return; setItems(x => x.concat(ad).slice(0, 12)); }
  });
 }, [q, focus, near && Math.round(near.lat * 200), near && Math.round(near.lon * 200)]);
 const pick = async (r) => {
  if (r.kind === 'me') { const p = await C.mePoint(); if (!p) { MG.toast && MG.toast('Poloha není dostupná'); return; } r = p; }
  setFocus(false); setText(r.name); inp.current && inp.current.blur(); onPick(r);
 };
 return <div className={'pin' + (focus ? ' focus' : '') + (className ? ' ' + className : '')}>
  <div className="pin-row">
   {icon || <Ic n="fa-magnifying-glass" />}
   <input ref={inp} value={text} placeholder={placeholder} autoComplete="off" enterKeyHint="search"
    onFocus={() => setFocus(true)} onBlur={() => setTimeout(() => setFocus(false), 160)}
    onChange={e => { setText(e.target.value); }}
    onKeyDown={e => {
     if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setHi(h => Math.max(0, Math.min(items.length - 1, h + (e.key === 'ArrowDown' ? 1 : -1)))); }
     else if (e.key === 'Enter') { e.preventDefault(); const r = items[hi >= 0 ? hi : 0]; if (r) pick(r); else onEnterEmpty && onEnterEmpty(text); }
     else if (e.key === 'Escape') { setFocus(false); inp.current.blur(); }
    }} />
   {text ? <button className="ib sm" onPointerDown={e => e.preventDefault()} onClick={() => { setText(''); onClear && onClear(); inp.current.focus(); }} aria-label="Vymazat"><Ic n="fa-xmark" /></button> : null}
   {me ? <button className="ib sm" onPointerDown={e => e.preventDefault()} onClick={() => pick({kind: 'me'})} title="Moje poloha" aria-label="Moje poloha"><Ic n="fa-location-crosshairs" /></button> : null}
  </div>
  {focus && items.length ? <SugList items={items} onPick={pick} hi={hi} /> : focus && text.trim().length > 1 ? <div className="sug"><div className="sg-empty">Hledám…</div></div> : null}
 </div>;
}
