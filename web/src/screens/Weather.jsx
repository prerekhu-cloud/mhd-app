/* Počasí – teď, rada na cestu, 24 hodin, 7 dní s rozbalením dne (sdílené jádro, Open-Meteo) */
import React, {useEffect, useState} from 'react';
import {MG, C, D, geo, ctx} from '../core.js';
import {Ic, PageHead, Spinner, Empty} from '../ui.jsx';
import PlaceInput from '../PlaceInput.jsx';
import {useNav} from '../App.jsx';
import {townAt} from '../towns.js';

export default function Weather() {
 const nav = useNav();
 /* primárně poloha uživatele; hledané místo platí jen na této stránce */
 const [place, setPlace] = useState(() => geo.me ? {name: 'Moje poloha', lat: geo.me.lat, lon: geo.me.lon, me: true} : C.wxPlace()), [j, setJ] = useState(null), [err, setErr] = useState(false), [open, setOpen] = useState(null);
 const [where, setWhere] = useState(null);
 useEffect(() => { let ok = true; setJ(null); setErr(false); C.weather(place.lat, place.lon).then(r => ok && setJ(r)).catch(() => ok && setErr(true)); return () => { ok = false; }; }, [place.lat, place.lon]);
 /* vždy obec (a případně její část): z vybrané obce, jinak podle nejbližších zastávek, nakonec z mapových dat */
 useEffect(() => {
  let ok = true; setWhere(place.city ? {city: place.city, part: place.part || ''} : null);
  if (place.city) return;
  (async () => { let w = await townAt(place.lat, place.lon).catch(() => null); if (!w) { const r = await C.revGeo(place.lat, place.lon); if (r && r.city) w = {city: r.city, part: r.name && r.name !== r.city ? r.name : ''}; } if (ok && w) setWhere(w); })();
  return () => { ok = false; };
 }, [place.lat, place.lon]);
 const title = where ? where.part || where.city : place.me ? 'Moje poloha' : place.name;
 /* malým písmem vždy okres; u čtvrti i město (u mé polohy tak vždy vidím, v jakém jsem městě) */
 const oi = D.okresAt ? D.okresAt(place.lat, place.lon) : -1, okres = oi >= 0 && D.okresy[oi] ? MG.tf('okres {0}', D.okresy[oi].name) : '';
 const city = place.sub ? place.sub : [where && where.part ? where.city : '', okres].filter(Boolean).join(' · ');
 return <div className="page wx">
  <PageHead eyebrow={place.me ? 'Počasí · moje poloha' : 'Počasí'} title={<>{title}{city ? <small className="wx-city">{city}</small> : null}</>} icon={<Ic n={place.me ? 'fa-location-arrow' : 'fa-cloud-sun'} />} onClose={nav.pop} sub="Open-Meteo · předpověď na 7 dní" />
  <PlaceInput value={null} me towns placeholder="Počasí jinde – město nebo čtvrť" onPick={r => { setPlace(r.kind === 'me' || r.name === 'Moje poloha' ? {name: 'Moje poloha', lat: r.lat, lon: r.lon, me: true} : {name: r.name, lat: r.lat, lon: r.lon, city: r.town || r.name, part: r.kind === 'part' && !r.world ? r.name : '', sub: r.world ? r.sub : ''}); }} />
  {err ? <Empty icon="fa-cloud" title="Počasí se nepodařilo načíst" /> : !j ? <Spinner label="Načítám počasí…" /> :
   <div className="wxbody" onClick={e => { const b = e.target.closest('[data-wd]'); if (b) { const k = +b.dataset.wd; setOpen(o => o === k ? null : k); } }} dangerouslySetInnerHTML={{__html: C.wxHTML(j, open)}} />}
 </div>;
}
