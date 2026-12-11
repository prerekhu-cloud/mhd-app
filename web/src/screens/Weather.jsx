/* Počasí – teď, rada na cestu, 24 hodin, 7 dní s rozbalením dne (sdílené jádro, Open-Meteo) */
import React, {useEffect, useState} from 'react';
import {MG, C, geo, ctx} from '../core.js';
import {Ic, PageHead, Spinner, Empty} from '../ui.jsx';
import PlaceInput from '../PlaceInput.jsx';
import {useNav} from '../App.jsx';

export default function Weather() {
 const nav = useNav();
 const [place, setPlace] = useState(() => C.wxPlace()), [j, setJ] = useState(null), [err, setErr] = useState(false), [open, setOpen] = useState(null);
 useEffect(() => { let ok = true; setJ(null); setErr(false); C.weather(place.lat, place.lon).then(r => ok && setJ(r)).catch(() => ok && setErr(true)); return () => { ok = false; }; }, [place.lat, place.lon]);
 return <div className="page wx">
  <PageHead eyebrow="Počasí" title={place.name} icon={<Ic n="fa-cloud-sun" />} onClose={nav.pop} sub="Open-Meteo · předpověď na 7 dní" />
  <PlaceInput value={null} me placeholder="Počasí jinde – město nebo zastávka" onPick={r => { const p = {name: r.name, lat: r.lat, lon: r.lon}; ctx.wxPlace = r.kind === 'me' ? null : p; setPlace(p); }} />
  {err ? <Empty icon="fa-cloud" title="Počasí se nepodařilo načíst" /> : !j ? <Spinner label="Načítám počasí…" /> :
   <div className="wxbody" onClick={e => { const b = e.target.closest('[data-wd]'); if (b) { const k = +b.dataset.wd; setOpen(o => o === k ? null : k); } }} dangerouslySetInnerHTML={{__html: C.wxHTML(j, open)}} />}
 </div>;
}
