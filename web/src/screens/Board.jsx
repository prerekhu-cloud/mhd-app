/* Přehled – „widget“ v aplikaci: oblíbené linky s nejbližšími odjezdy, odjezdy z nejbližších zastávek
   a oblíbené trasy jedním klepnutím. Otevírají ho zkratky ikony mhdGO (?go=linky|okoli|trasy|prehled),
   které jdou na Androidu přetáhnout na plochu jako samostatné ikony. */
import {euOn, inCZ} from '../eu.js';
import {EuNearby} from './Europe.jsx';
import React, {useEffect, useRef, useState} from 'react';
import {MG, C, geo} from '../core.js';
import {Ic, PageHead, Empty, Spinner, scrollToEl} from '../ui.jsx';
import {useNav} from '../App.jsx';
import {useMGEvent, useNow} from '../hooks.js';
import {StopCard} from './Home.jsx';
import {favLines, favConns, FavLineCard, FavConnCard, AddLineSheet} from './FavExtra.jsx';
import {isApp, syncWidgets} from '../native.js';

function NearSec() {
 const nav = useNav(); useMGEvent('me'); useNow(60000);
 const [near, setNear] = useState(null);
 useEffect(() => {
  if (!geo.me) { setNear(null); return; } let ok = true;
  C.nearestStops(geo.me.lat, geo.me.lon, 4, 1200).then(n => ok && setNear(n)); return () => { ok = false; };
 }, [geo.me && Math.round(geo.me.lat * 2000), geo.me && Math.round(geo.me.lon * 2000)]);
 if (!geo.me) return <Empty icon="fa-location-crosshairs" title="Poloha není známá" action={<button className="btn pink" onClick={() => geo.locate()}><Ic n="fa-location-arrow" /> Povolit polohu</button>}>Odjezdy z nejbližších zastávek se ukážou po povolení polohy.</Empty>;
 if (!near) return <Spinner label="Hledám zastávky v okolí…" />;
 if (!near.length) return euOn() && !inCZ(geo.me) ? <EuNearby me={geo.me} /> : <Empty icon="fa-map-pin" title="V okolí není zastávka">Do 1,2 km tu nic nejezdí.</Empty>;
 return <div className="list">{near.map(([d, s]) => <StopCard key={s.g} s={s} dist={d} onClick={() => nav.openStop(s.g)} />)}</div>;
}

function TripsSec() {
 const nav = useNav(); useMGEvent('favs');
 const FC = favConns(), F = C.favs().filter(f => f.label === 'Domů' || f.label === 'Práce');
 if (!FC.length && !F.length) return <Empty icon="fa-route" title="Žádné oblíbené trasy" action={<button className="btn pink" onClick={() => nav.setTab('search')}><Ic n="fa-magnifying-glass" /> Najít spojení</button>}>Ve výsledcích hledání klepněte na hvězdičku Uložit, nebo si v Oblíbených uložte Domů a Práci.</Empty>;
 return <>
  {F.length ? <div className="brd-go">{F.map(f => <button key={f.label} className="btn pink" onClick={async () => nav.connTo({kind: 'fav', name: f.label, lat: f.lat, lon: f.lon, st: f.st}, await C.mePoint())}><Ic n={f.icon || (f.label === 'Domů' ? 'fa-house' : 'fa-briefcase')} /> {f.label === 'Domů' ? 'Domů' : 'Do práce'}</button>)}</div> : null}
  {FC.length ? <div className="list">{FC.map(f => <FavConnCard key={f.id} f={f} />)}</div> : null}
 </>;
}

function LinesSec() {
 useMGEvent('favs');
 const [add, setAdd] = useState(false), FL = favLines();
 return <>
  {FL.length ? <div className="list">{FL.map(f => <FavLineCard key={f.id} f={f} />)}</div> :
   <Empty icon="fa-bus" title="Žádné oblíbené linky" action={<button className="btn pink" onClick={() => setAdd(true)}><Ic n="fa-plus" /> Přidat linku</button>}>Oblíbená linka ukáže nejbližší zastávku a odjezdy oběma směry.</Empty>}
  <AddLineSheet open={add} onClose={() => setAdd(false)} />
 </>;
}

const SECS = {linky: ['Oblíbené linky', 'fa-bus', LinesSec], okoli: ['Odjezdy z nejbližších zastávek', 'fa-signs-post', NearSec], trasy: ['Oblíbené trasy', 'fa-route', TripsSec]};

export default function Board({sec}) {
 const nav = useNav(), ref = useRef(null);
 /* sekce ze zkratky jde první */
 const order = ['linky', 'okoli', 'trasy'].sort((a, b) => (b === sec) - (a === sec));
 const [hint, setHint] = useState(() => !MG.store.get('brd-hint', false)), app = isApp();
 useEffect(() => { if (app) syncWidgets('board'); }, []);
 useEffect(() => { if (sec && ref.current) { const el = ref.current.querySelector('[data-sec="' + sec + '"]'); if (el && order[0] !== sec) setTimeout(() => scrollToEl(el), 200); } }, [sec]);
 return <div className="page prehled" ref={ref}>
  <PageHead eyebrow="Jako widget" title="Přehled" icon={<Ic n="fa-table-cells-large" />} onClose={nav.pop} />
  {order.map(k => { const [t, ic, S] = SECS[k]; return <section key={k} data-sec={k} className="brd-sec">
   <div className="sec-t"><Ic n={ic} /> {t}</div><S />
  </section>; })}
  {app ? <div className="card brd-hint">
   <b><Ic n="fa-mobile-screen" /> Widgety na ploše</b>
   {/* celé věty bez vložených značek – každá se přeloží vcelku */}
   <p>Podržte prst na volném místě plochy a zvolte Widgety → mhdGO.</p>
   <p>Na plochu přetáhněte Oblíbené linky, Odjezdy z okolí nebo Oblíbené trasy.</p>
   <p>Velikost widgetu jde změnit podržením.</p>
   <p>Widgety ukazují odjezdy podle jízdního řádu na 30 hodin dopředu; obnoví se pokaždé, když otevřete mhdGO.</p>
  </div> : hint ? <div className="card brd-hint">
   <b><Ic n="fa-mobile-screen" /> Widgety na plochu telefonu</b>
   <p>Skutečné widgety s odjezdy přímo na ploše umí aplikace <b>mhdGO pro Android</b> – je to stejné mhdGO, jen nainstalované jako aplikace.</p>
   <a className="btn pink" href="mhdgo.apk" download><Ic n="fa-android" s="brands" /> Stáhnout aplikaci pro Android</a>
   <p>Bez aplikace: podržte prst na ikoně mhdGO – zkratky <i>Oblíbené linky</i>, <i>Odjezdy z okolí</i>, <i>Oblíbené trasy</i> jdou přetáhnout na plochu jako samostatné ikony.</p>
   <button className="btn sm ghost" onClick={() => { MG.store.set('brd-hint', true); setHint(false); }}><Ic n="fa-check" /> Rozumím</button>
  </div> : null}
 </div>;
}
