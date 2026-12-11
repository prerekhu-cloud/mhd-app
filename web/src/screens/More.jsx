/* Více – dlaždice ve stylu jeton.com (barevné čtverečky ikon) */
import React, {useRef} from 'react';
import {Ic, useStagger} from '../ui.jsx';
import {useNav} from '../App.jsx';
import {LINKA_SVG} from '../linka.js';

export default function More() {
 const nav = useNav(), ref = useRef(null);
 useStagger(ref, []);
 const T = [
  ['Odjezdy', 'fa-clock', 'green', () => nav.openDeps()],
  ['Najít zastávku', 'fa-location-dot', 'blue', () => { nav.setSearch(s => ({...s, mode: 'stops'})); nav.setTab('search'); }],
  ['Spojení', 'fa-route', 'red', () => { nav.setSearch(s => ({...s, mode: 'conn'})); nav.setTab('search'); }],
  ['Pan Linka', null, 'linka', () => nav.openAI()],
  ['Jízdné', 'fa-ticket', 'amber', () => nav.open('tix')],
  ['Nastavení', 'fa-sliders', 'gray', () => nav.open('set')],
  ['Návod', 'fa-circle-question', 'gray', () => nav.open('set', {help: true})]
 ];
 return <div className="more">
  <h1 className="big-t">Více</h1>
  <div className="tiles" ref={ref}>{T.map(([t, ic, col, f]) => <button key={t} className={'tile ' + col} onClick={f}><span className="tile-ic">{ic ? <Ic n={ic} /> : <img src={LINKA_SVG} alt="" />}</span><span>{t}</span></button>)}</div>
 </div>;
}
