/* Uložit, kde právě jsem (hotel, auto, sraz…) – jedním klepnutím nahoře v liště; zpátky pak „Spojení sem“ nebo pěšky.
   Místa se ukládají mezi Moje místa (pin: 1), takže jsou i v Oblíbených. */
import React, {useEffect, useState} from 'react';
import {MG, C, geo, fmtDist} from '../core.js';
import {Ic, Sheet, Spinner} from '../ui.jsx';
import {useNav} from '../App.jsx';
import {useMGEvent} from '../hooks.js';
import {t} from '../i18n.js';

const KINDS = [['Hotel', 'fa-bed'], ['Auto', 'fa-square-parking'], ['Sraz', 'fa-people-group'], ['Uložené místo', 'fa-location-dot']];
export default function PinSheet({open, onClose}) {
 const nav = useNav(); useMGEvent(['favs', 'me']);
 const [me, setMe] = useState(undefined), [name, setName] = useState('');
 useEffect(() => { if (!open) return; let ok = true; setMe(undefined); setName(''); C.mePoint().then(p => ok && setMe(p)); return () => { ok = false; }; }, [open]);
 if (!open) return null;
 const F = C.favs(), pins = F.map((f, i) => ({f, i})).filter(x => x.f.pin).reverse(), pos = geo.me || me;
 const save = (label, icon) => {
  const p = geo.me || me; if (!p) return;
  /* stejný název: další dostane číslo, dřívější místo se nepřepíše */
  let l = label.trim(); for (let n = 2; C.favs().some(f => f.label === l); n++) l = label.trim() + ' ' + n;
  C.addFav({name: new Date().toLocaleString(MG.lang || 'cs', {day: 'numeric', month: 'numeric', hour: 'numeric', minute: '2-digit'}), lat: p.lat, lon: p.lon, icon}, l);
  const G = C.favs(), f = G.find(x => x.label === l); if (f) { f.pin = 1; f.icon = icon; C.saveFavs(G); } setName('');
 };
 return <Sheet open onClose={onClose} title="Uložit moji polohu">
  {me === undefined ? <Spinner label="Zjišťuji polohu…" /> : !pos ? <p className="mut">Poloha není dostupná. Povolte ji v nastavení telefonu.</p> : <>
   <div className="pin-k">{KINDS.map(([n, ic]) => <button key={n} className="chip" onClick={() => save(t(n), ic)}><Ic n={ic} /> {n}</button>)}</div>
   <form className="pin-f" onSubmit={e => { e.preventDefault(); if (name.trim()) save(name, 'fa-location-dot'); }}><input className="inp" value={name} maxLength={30} placeholder="Vlastní název" onChange={e => setName(e.target.value)} /><button className="btn pink" disabled={!name.trim()}>Uložit</button></form></>}
  {pins.length ? <><div className="lab">Místa</div><div className="pin-l" data-lenis-prevent>{pins.map(({f, i}) => <div key={i} className="pin-r"><Ic n={f.icon || 'fa-location-dot'} />
   <span className="notranslate"><b>{f.label}</b><small>{f.name}{pos ? ' · ' + fmtDist(MG.dist(pos.lat, pos.lon, f.lat, f.lon)) : ''}</small></span>
   <button className="ib sm" title="Spojení sem" aria-label="Spojení sem" onClick={async () => { onClose(); nav.connTo({kind: 'fav', name: f.label, lat: f.lat, lon: f.lon}, await C.mePoint()); }}><Ic n="fa-route" /></button>
   <button className="ib sm" title="Pěšky" aria-label="Pěšky" onClick={() => { onClose(); nav.openMap({walk: {from: pos, to: {name: f.label, lat: f.lat, lon: f.lon}}}); }}><Ic n="fa-person-walking" /></button>
   <button className="ib sm" title="Smazat" aria-label="Smazat" onClick={() => { const G = C.favs(); G.splice(i, 1); C.saveFavs(G); }}><Ic n="fa-trash" /></button></div>)}</div></> : null}
 </Sheet>;
}
