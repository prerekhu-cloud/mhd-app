/* Nastavení, návod a o aplikaci */
import React from 'react';
import {MG, D} from '../core.js';
import {Ic, PageHead} from '../ui.jsx';
import {useNav} from '../App.jsx';
import {useStored, useMGEvent} from '../hooks.js';

const HELP = [
 ['fa-bus-simple', 'Jízda', 'Úvodní obrazovka: „Kam jedete?“, rychlé volby Odjezdy, Mapa a pan Linka a zastávky v okolí s nejbližšími odjezdy.'],
 ['fa-clock', 'Odjezdy', 'Otevřou nejbližší zastávku podle polohy; další zastávky v okolí přepnete jedním klepnutím a jakoukoli jinou najdete v poli Najít zastávku.'],
 ['fa-magnifying-glass', 'Hledat', 'Spojení (odkud, kam, čas odjezdu, jen pěšky, filtry Bez přestupu / Jen MHD / Málo chůze, dřívější a další spoje) a Zastávky. V detailu spojení šipkami « » posuneš jízdu na předchozí nebo další spoj.'],
 ['fa-map', 'Mapa a 3D', 'Mapa ukazuje všechna vozidla naživo. Klepnutím na zastávku se ukáže její název a tlačítko Odjezdy. Tlačítkem 3D se přepne na 3D mapu s budovami (joystick a +/−). Trasa spojení se kreslí ze skutečných tras linek; panel s trasou zasunete zobáčkem.'],
 ['fa-bell', 'Upozornění', 'U spojení klepněte na zvoneček, zvolte, kolik minut předem upozornit, a případně i výstup. Oznámení se každou minutu přepisuje („za 8 min odjezd včas“, po nástupu „za 20 min příjezd včas“) včetně zpoždění a chodí i při zavřené aplikaci. Všechna upozornění najdete pod zvonečkem nahoře.'],
 ['fa-tower-broadcast', 'Živé zpoždění', 'Zelená = včas, oranžová/červená = zpoždění, „~“ = odhad z polohy vozidla, „v plánu“ = spoj ještě nevyjel. Zdroje: Správa železnic, PID, IDS JMK, ODIS, Oběhy (IDOL, JIKORD, IDZK, DÚK…), IREDO a MHD Hradec Králové.'],
 ['fa-wand-magic-sparkles', 'Pan Linka', 'AI rádce odpovídá z jízdních řádů, živých dat, počasí a jízdného a pod odpovědí nabídne tlačítka (spojení, odjezdy, trasa). Funguje automaticky, bez klíčů. Časy vždy ověřte v odjezdech.']
];
export default function Settings({help}) {
 const nav = useNav(); useMGEvent(['live', 'mapbox']);
 const [theme, setTheme] = useStored('v2-theme2', 'auto');
 return <div className="page settings">
  <PageHead eyebrow="mhdGO" title={help ? 'Návod' : 'Nastavení'} icon={<Ic n={help ? 'fa-circle-question' : 'fa-sliders'} />} onClose={nav.pop} />
  {!help ? <div className="card">
   <div className="set-row"><span><b>Vzhled</b><small>tmavý se řídí nastavením telefonu, nebo si ho vyberte</small></span><div className="seg2">{[['auto', 'Podle systému'], ['light', 'Světlý'], ['dark', 'Tmavý']].map(([k, l]) => <button key={k} className={theme === k ? 'on' : ''} onClick={() => setTheme(k)}>{l}</button>)}</div></div>
   <div className="set-row"><span><b>Živé polohy a zpoždění</b><small>stále zapnuté – vlaky SŽ, PID, IDS JMK, ODIS, Oběhy, IREDO, MHD Hradec Králové</small></span><Ic n="fa-tower-broadcast" /></div>
   <button className="set-row" style={{width: '100%', textAlign: 'left'}} onClick={() => nav.open('alerts')}><span><b>Upozornění</b><small>oznámení na odjezd, přestup a výstup – i při zavřené aplikaci</small></span><Ic n="fa-bell" /></button>
   <button className="set-row" style={{width: '100%', textAlign: 'left'}} onClick={() => nav.open('acct')}><span><b>Účet</b><small>{MG.store.get('ucet', null) ? 'přihlášeno – oblíbené na všech zařízeních' : 'přihlaste se a mějte oblíbené na všech zařízeních'}</small></span><Ic n="fa-user" /></button>
  </div> : null}
  <div className="sec-t">{help ? 'Jak na to' : 'Návod'}</div>
  {HELP.map(([ic, t, d]) => <div key={t} className="card help"><Ic n={ic} /><div><b>{t}</b><p>{d}</p></div></div>)}
  <div className="sec-t">O aplikaci</div>
  <div className="card about">
   <p><b>mhdGO</b> – spojení a více. Vytvořil PŘ, s využitím AI.</p>
   <p><b>Zdroje:</b> jízdní řády CIS JŘ (Ministerstvo dopravy, data se obnovují každý týden{D.core ? ', aktuální do ' + MG.ymdAdd(D.core.d0, D.core.nd - 1).split('-').reverse().map(Number).join('. ') : ''}); živé polohy a zpoždění Správa železnic, PID (Golemio), IDS JMK, ODIS, celostátní GTFS-RT (IDOL, JIKORD, IDZK, DÚK…), IREDO a MHD Hradec Králové.</p>
   <p>Mapy © Mapbox, © OpenStreetMap (ODbL), Powered by Esri; trasy linek OpenStreetMap; pěší trasy Valhalla (FOSSGIS); počasí Open-Meteo; hledání adres Photon (komoot). Pan Linka: Cloudflare Workers AI. Animace GSAP, posouvání Lenis, komponenty React Bits (© David Haz, MIT + Commons Clause).</p>
  </div>
 </div>;
}
