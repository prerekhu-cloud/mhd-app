/* Více – dlaždice jako v OpavaGO */
import React, {useRef} from 'react';
import {Ic} from '../ui.jsx';
import {useNav} from '../App.jsx';
import {LINKA_SVG} from './Home.jsx';
import {useStagger} from '../ui.jsx';
import {C, geo} from '../core.js';

export default function More() {
 const nav = useNav(), ref = useRef(null);
 useStagger(ref, []);
 const T = [
  ['Odjezdy', 'fa-clock', 'pink', async () => { const me = geo.me || await geo.locate(); if (!me) return nav.setTab('search'); const n = await C.nearestStops(me.lat, me.lon, 1, 3000); if (n.length) nav.openStop(n[0][1].g); }],
  ['Najít zastávku', 'fa-location-dot', 'blue', () => { nav.setSearch(s => ({...s, mode: 'stops'})); nav.setTab('search'); }],
  ['Spojení', 'fa-route', 'blue', () => { nav.setSearch(s => ({...s, mode: 'conn'})); nav.setTab('search'); }],
  ['Živé polohy', 'fa-tower-broadcast', 'green', () => nav.openMap(null)],
  ['Rádce Linka', null, 'pink', () => nav.openAI()],
  ['Počasí', 'fa-cloud-sun', 'sky', () => nav.open('wx')],
  ['Jízdné', 'fa-ticket', 'amber', () => nav.open('tix')],
  ['Mapa 3D a jízda', 'fa-cube', 'violet', () => { location.href = 'mhdgo-mapa.html'; }],
  ['Oblíbené', 'fa-star', 'amber', () => nav.setTab('favs')],
  ['Nastavení', 'fa-sliders', 'gray', () => nav.open('set')],
  ['Návod', 'fa-circle-question', 'gray', () => nav.open('set', {help: true})],
  ['Bez mapy (lite)', 'fa-list', 'gray', () => { location.href = 'mhdgo-lite.html'; }]
 ];
 return <div className="more">
  <h1 className="big-t">Více</h1>
  <div className="tiles" ref={ref}>{T.map(([t, ic, col, f]) => <button key={t} className={'tile ' + col} onClick={f}><span className="tile-ic">{ic ? <Ic n={ic} /> : <img src={LINKA_SVG} alt="" />}</span><span>{t}</span></button>)}</div>
 </div>;
}
