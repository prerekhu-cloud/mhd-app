/* Počasí – teď, rada na cestu, 24 hodin, 7 dní s rozbalením dne (sdílené jádro, Open-Meteo) */
import React, {useEffect, useState} from 'react';
import {MG, C, geo, ctx} from '../core.js';
import {Ic, PageHead, Spinner, Empty} from '../ui.jsx';
import PlaceInput from '../PlaceInput.jsx';
import {useNav} from '../App.jsx';

export default function Weather() {
 const nav = useNav();
 /* primárně poloha uživatele; hledané místo platí jen na této stránce */
 const [place, setPlace] = useState(() => geo.me ? {name: 'Moje poloha', lat: geo.me.lat, lon: geo.me.lon, me: true} : C.wxPlace()), [j, setJ] = useState(null), [err, setErr] = useState(false), [open, setOpen] = useState(null);
 const [where, setWhere] = useState(null);
 useEffect(() => { let ok = true; setJ(null); setErr(false); C.weather(place.lat, place.lon).then(r => ok && setJ(r)).catch(() => ok && setErr(true)); return () => { ok = false; }; }, [place.lat, place.lon]);
 /* název místa a malým písmem město (např. Breda – Opava) */
 useEffect(() => { let ok = true; setWhere(null); C.revGeo(place.lat, place.lon).then(r => ok && r && setWhere(r)); return () => { ok = false; }; }, [place.lat, place.lon]);
 const title = place.me ? (where && where.name ? where.name : 'Moje poloha') : place.name;
 const city = where && where.city && where.city !== title ? where.city : place.sub && place.sub !== title ? place.sub.split(', ').pop() : '';
 return <div className="page wx">
  <PageHead eyebrow={place.me ? 'Počasí · moje poloha' : 'Počasí'} title={<>{title}{city ? <small className="wx-city">{city}</small> : null}</>} icon={<Ic n={place.me ? 'fa-location-arrow' : 'fa-cloud-sun'} />} onClose={nav.pop} sub="Open-Meteo · předpověď na 7 dní" />
  <PlaceInput value={null} me placeholder="Počasí jinde – město nebo zastávka" onPick={r => { setPlace(r.kind === 'me' || r.name === 'Moje poloha' ? {name: 'Moje poloha', lat: r.lat, lon: r.lon, me: true} : {name: r.kind === 'fav' ? r.name : r.name, lat: r.lat, lon: r.lon, sub: r.sub}); }} />
  {err ? <Empty icon="fa-cloud" title="Počasí se nepodařilo načíst" /> : !j ? <Spinner label="Načítám počasí…" /> :
   <div className="wxbody" onClick={e => { const b = e.target.closest('[data-wd]'); if (b) { const k = +b.dataset.wd; setOpen(o => o === k ? null : k); } }} dangerouslySetInnerHTML={{__html: C.wxHTML(j, open)}} />}
 </div>;
}
