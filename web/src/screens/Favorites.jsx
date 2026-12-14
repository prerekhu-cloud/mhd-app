/* Oblíbené – Moje místa (sdílená se starší verzí): přidání, spojení sem, odjezdy */
import React, {useRef, useState} from 'react';
import {MG, C, geo} from '../core.js';
import {Ic, Empty, Sheet, useStagger} from '../ui.jsx';
import PlaceInput from '../PlaceInput.jsx';
import {useNav} from '../App.jsx';
import {useMGEvent} from '../hooks.js';
import {favLines, favConns, FavLineCard, FavConnCard, AddLineSheet, StopDepRows} from './FavExtra.jsx';

const ICONS = ['fa-house', 'fa-briefcase', 'fa-graduation-cap', 'fa-heart', 'fa-dumbbell', 'fa-cart-shopping', 'fa-hospital', 'fa-star', 'fa-bus-simple'];
export function AddFav({open, onClose, preset}) {
 const [label, setLabel] = useState(preset || ''), [pl, setPl] = useState(null), [icon, setIcon] = useState(C.FAV_IC[preset] || 'fa-star');
 return <Sheet open={open} onClose={onClose} title="Uložit místo">
  <div className="lab">Název</div><input className="inp" value={label} maxLength={30} placeholder="např. Domů, Babička, Gym" onChange={e => setLabel(e.target.value)} />
  <div className="lab">Místo</div><PlaceInput value={pl} me placeholder="Adresa nebo zastávka" onPick={r => { setPl(r); if (!label) setLabel(r.name); }} />
  <div className="lab">Ikona</div><div className="icons">{ICONS.map(i => <button key={i} className={'icb' + (icon === i ? ' on' : '')} onClick={() => setIcon(i)} aria-label={i}><Ic n={i} /></button>)}</div>
  <button className="btn pink wide" onClick={() => { if (!pl || !label.trim()) return; C.addFav({name: pl.kind === 'me' || pl.name === 'Moje poloha' ? 'Uložená poloha' : pl.name, lat: pl.lat, lon: pl.lon, st: pl.st, icon}, label.trim()); const F = C.favs(), f = F.find(x => x.label === label.trim()); if (f) { f.icon = icon; C.saveFavs(F); } onClose(); }}><Ic n="fa-check" /> Uložit</button>
 </Sheet>;
}
export default function Favorites() {
 const nav = useNav(); useMGEvent('favs');
 const [add, setAdd] = useState(null), [addLine, setAddLine] = useState(false), ref = useRef(null);
 const F = C.favs(), FL = favLines(), FC = favConns(), has = n => F.some(f => f.label === n);
 useStagger(ref, [F.length]);
 return <div className="favs">
  <h1 className="big-t">Oblíbené</h1>
  <div className="fav-quick">
   {!has('Domů') ? <button className="chip dashed" onClick={() => setAdd('Domů')}><Ic n="fa-house" /> Domů <Ic n="fa-plus" /></button> : null}
   {!has('Práce') ? <button className="chip dashed" onClick={() => setAdd('Práce')}><Ic n="fa-briefcase" /> Práce <Ic n="fa-plus" /></button> : null}
   <button className="chip dashed" onClick={() => setAdd('')}><Ic n="fa-plus" /> Přidat místo</button>
   <button className="chip dashed" onClick={() => setAddLine(true)}><Ic n="fa-bus" /> Přidat linku</button>
  </div>
  <div className="home-scroll" data-lenis-prevent>
  {FC.length ? <><div className="sec-t">Spojení</div><div className="list">{FC.map(f => <FavConnCard key={f.id} f={f} />)}</div></> : null}
  {FL.length ? <><div className="sec-t">Linky</div><div className="list">{FL.map(f => <FavLineCard key={f.id} f={f} />)}</div></> : null}
  {(FC.length || FL.length) && F.length ? <div className="sec-t">Místa</div> : null}
  {!F.length ? (FC.length || FL.length ? null : <Empty icon="fa-star" title="Zatím nic">Ulož si Domů, Práci, zastávku, linku (Přidat linku) nebo spojení (hvězdička ve výsledcích hledání). Na úvodní obrazovce pak hned uvidíš nejbližší odjezd.</Empty>) :
   <div className="list" ref={ref}>{F.map((f, i) => <div key={i} className="fcard big">
    <div className="fcard-top"><span className="fcard-ic"><Ic n={f.icon || 'fa-star'} /></span><span className="fcard-tx"><b>{f.label}</b><small>{f.name}</small></span>
     <button className="ib sm" title="Posunout nahoru" aria-label="Nahoru" disabled={!i} onClick={() => { const G = C.favs(); [G[i - 1], G[i]] = [G[i], G[i - 1]]; C.saveFavs(G); }}><Ic n="fa-arrow-up" /></button>
     <button className="ib sm" title="Smazat" aria-label="Smazat" onClick={() => { const G = C.favs(); G.splice(i, 1); C.saveFavs(G); }}><Ic n="fa-trash" /></button></div>
    {f.st != null ? <StopDepRows g={f.st} lat={f.lat} lon={f.lon} /> : null}
    <div className="fcard-acts"><button className="btn sm pink" onClick={async () => nav.connTo({kind: 'fav', name: f.label, lat: f.lat, lon: f.lon, st: f.st}, await C.mePoint())}><Ic n="fa-route" /> Spojení sem</button>
     {f.st != null ? <button className="btn sm ghost" onClick={() => nav.openStop(f.st)}><Ic n="fa-clock" s="regular" /> Odjezdy</button> : <button className="btn sm ghost" onClick={() => C.nearestStops(f.lat, f.lon, 1, 1500).then(n => n.length && nav.openStop(n[0][1].g))}><Ic n="fa-signs-post" /> Nejbližší zastávka</button>}
     <button className="btn sm ghost" onClick={() => nav.openMap({walk: {from: geo.me, to: {name: f.label, lat: f.lat, lon: f.lon}}})}><Ic n="fa-person-walking" /> Pěšky</button></div>
   </div>)}</div>}
  </div>
  <AddFav key={add} open={add != null} preset={add || ''} onClose={() => setAdd(null)} />
  <AddLineSheet open={addLine} onClose={() => setAddLine(false)} />
 </div>;
}
