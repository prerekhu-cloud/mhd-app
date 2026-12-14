/* Více – dlaždice (barevné kroužky ikon) */
import React, {useRef} from 'react';
import {Ic, useStagger} from '../ui.jsx';
import {useNav} from '../App.jsx';

export default function More() {
 const nav = useNav(), ref = useRef(null);
 useStagger(ref, []);
 const T = [
  ['Odjezdy', 'fa-clock', 'green', () => nav.openDeps()],
  ['Přehled', 'fa-table-cells-large', 'warm', () => nav.open('board')],
  ['Najít zastávku', 'fa-location-dot', 'blue', () => { nav.setSearch(s => ({...s, mode: 'stops'})); nav.setTab('search'); }],
  ['Pan Linka', 'fa-lightbulb', 'linka', () => nav.openAI()],
  ['Účet', 'fa-user', 'violet', () => nav.open('acct')],
  ['Nastavení', 'fa-sliders', 'gray show-sm', () => nav.open('set')],   /* jen na úzkých telefonech, kde nahoře tlačítko není */
  ['Návod', 'fa-circle-question', 'gray', () => nav.open('set', {help: true})]
 ];
 return <div className="more">
  <h1 className="big-t">Více</h1>
  <div className="home-scroll" data-lenis-prevent>
   <div className="tiles" ref={ref}>{T.map(([t, ic, col, f]) => <button key={t} className={'tile ' + col} onClick={f}><span className="tile-ic"><Ic n={ic} /></span><span>{t}</span></button>)}</div>
  </div>
 </div>;
}
