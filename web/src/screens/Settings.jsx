/* Nastavení, návod a o aplikaci */
import React from 'react';
import {MG, D, LV} from '../core.js';
import {Ic, PageHead} from '../ui.jsx';
import {useNav} from '../App.jsx';
import {useStored, useMGEvent} from '../hooks.js';

const HELP = [
 ['fa-bus-simple', 'Jízda', 'Úvodní obrazovka: hodiny, počasí, „Kam jedete?“ a zastávky v okolí s nejbližšími odjezdy. Mapa se otevře jen na vyžádání.'],
 ['fa-magnifying-glass', 'Hledat', 'Spojení (odkud, kam, čas odjezdu, jen pěšky, filtry Bez přestupu / Jen MHD / Málo chůze, dřívější a další spoje) a Zastávky. V detailu spojení šipkami « » posuneš jízdu na předchozí nebo další spoj.'],
 ['fa-map', 'Trasy na mapě', 'Trasa se kreslí ze skutečných mapových dat: linka zmapovaná v OpenStreetMap, jinak trasa dopočítaná po silnicích nebo kolejích. Zastávky jsou na svých místech, pěší úseky vedou po chodnících.'],
 ['fa-tower-broadcast', 'Živé zpoždění', 'Zelená = včas, oranžová/červená = zpoždění, „~“ = odhad z polohy vozidla, „v plánu“ = spoj ještě nevyjel. Zdroje: Správa železnic, PID, IDS JMK, ODIS, Oběhy (IDOL, JIKORD, IDZK, DÚK…), IREDO a MHD Hradec Králové.'],
 ['fa-wand-magic-sparkles', 'Rádce Linka', 'AI rádce odpovídá z jízdních řádů, živých dat, počasí a jízdného. Časy vždy ověř v odjezdech.']
];
export default function Settings({help}) {
 const nav = useNav(); useMGEvent('live');
 const [theme, setTheme] = useStored('v2-theme', 'blue');
 const setT = t => { setTheme(t); document.documentElement.dataset.theme = t; };
 return <div className="page settings">
  <PageHead eyebrow="mhdGO 2" title={help ? 'Návod' : 'Nastavení'} icon={<Ic n={help ? 'fa-circle-question' : 'fa-sliders'} />} onClose={nav.pop} />
  {!help ? <div className="card">
   <div className="set-row"><span><b>Živé polohy a zpoždění</b><small>vlaky SŽ, PID, IDS JMK, ODIS, Oběhy, IREDO</small></span><label className="sw"><input type="checkbox" checked={LV.on} onChange={e => LV.toggle(e.target.checked)} /><i /></label></div>
   <div className="set-row"><span><b>Vzhled</b></span><div className="seg2">{[['blue', 'Modrý'], ['light', 'Světlý']].map(([k, l]) => <button key={k} className={theme === k ? 'on' : ''} onClick={() => setT(k)}>{l}</button>)}</div></div>
  </div> : null}
  <div className="sec-t">{help ? 'Jak na to' : 'Návod'}</div>
  {HELP.map(([ic, t, d]) => <div key={t} className="card help"><Ic n={ic} /><div><b>{t}</b><p>{d}</p></div></div>)}
  <div className="sec-t">O aplikaci</div>
  <div className="card about">
   <p><b>mhdGO 2</b> – doprava v celé České republice. Jízdní řády CIS JŘ platné od {D.core ? D.core.d0.split('-').reverse().join('. ') : ''} na {D.core ? D.core.nd : ''} dní.</p>
   <p>Mapy a trasy: © OpenStreetMap (ODbL), pěší trasy Valhalla, počasí Open-Meteo, hledání adres Photon. Animace: GSAP, plynulé posouvání: Lenis, komponenty React Bits (© David Haz, MIT + Commons Clause).</p>
   <p><a href="mhdgo-mapa.html">Mapa 3D a jízda vozidlem</a> · <a href="mhdgo-lite.html">Verze bez mapy</a></p>
  </div>
 </div>;
}
