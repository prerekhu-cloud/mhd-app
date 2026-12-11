/* Nastavení, návod a o aplikaci */
import React from 'react';
import {MG, D, AI, mbToken} from '../core.js';
import {Ic, PageHead} from '../ui.jsx';
import {useNav} from '../App.jsx';
import {useStored, useMGEvent} from '../hooks.js';

const HELP = [
 ['fa-bus-simple', 'Jízda', 'Úvodní obrazovka: „Kam jedete?“, rychlé volby Odjezdy, Mapa a pan Linka a zastávky v okolí s nejbližšími odjezdy.'],
 ['fa-clock', 'Odjezdy', 'Otevřou nejbližší zastávku podle polohy; další zastávky v okolí přepnete jedním klepnutím a jakoukoli jinou najdete v poli Najít zastávku.'],
 ['fa-magnifying-glass', 'Hledat', 'Spojení (odkud, kam, čas odjezdu, jen pěšky, filtry Bez přestupu / Jen MHD / Málo chůze, dřívější a další spoje) a Zastávky. V detailu spojení šipkami « » posuneš jízdu na předchozí nebo další spoj.'],
 ['fa-map', 'Mapa a 3D', 'Mapa jede přes Mapbox jako v OpavaGO (Mapa, Základní, Satelit) a tlačítkem 3D se přepne na 3D mapu s budovami. Trasa se kreslí ze skutečných tras linek v OpenStreetMap, jinak po silnicích nebo kolejích; zastávky jsou na svých místech.'],
 ['fa-tower-broadcast', 'Živé zpoždění', 'Zelená = včas, oranžová/červená = zpoždění, „~“ = odhad z polohy vozidla, „v plánu“ = spoj ještě nevyjel. Zdroje: Správa železnic, PID, IDS JMK, ODIS, Oběhy (IDOL, JIKORD, IDZK, DÚK…), IREDO a MHD Hradec Králové.'],
 ['fa-wand-magic-sparkles', 'Pan Linka', 'AI rádce odpovídá z jízdních řádů, živých dat, počasí a jízdného a pod odpovědí nabídne tlačítka (spojení, odjezdy, trasa). Funguje automaticky, bez klíčů. Časy vždy ověřte v odjezdech.']
];
export default function Settings({help}) {
 const nav = useNav(); useMGEvent(['live', 'mapbox']);
 const [theme, setTheme] = useStored('v2-theme2', 'auto');
 const cfg = MG.store.get('config', {}) || {};
 const [tok, setTok] = React.useState(cfg.mapbox || ''), [aiw, setAiw] = React.useState(cfg.aiWorker || '');
 const saveAdv = () => { const c = MG.store.get('config', {}) || {}; c.mapbox = /^pk\./.test(tok.trim()) ? tok.trim() : undefined; c.aiWorker = aiw.trim() || undefined; MG.store.set('config', c); location.reload(); };
 return <div className="page settings">
  <PageHead eyebrow="mhdGO 2" title={help ? 'Návod' : 'Nastavení'} icon={<Ic n={help ? 'fa-circle-question' : 'fa-sliders'} />} onClose={nav.pop} />
  {!help ? <div className="card">
   <div className="set-row"><span><b>Vzhled</b><small>tmavý se řídí nastavením telefonu, nebo si ho vyberte</small></span><div className="seg2">{[['auto', 'Podle systému'], ['light', 'Světlý'], ['dark', 'Tmavý']].map(([k, l]) => <button key={k} className={theme === k ? 'on' : ''} onClick={() => setTheme(k)}>{l}</button>)}</div></div>
   <div className="set-row"><span><b>Živé polohy a zpoždění</b><small>stále zapnuté – vlaky SŽ, PID, IDS JMK, ODIS, Oběhy, IREDO, MHD Hradec Králové</small></span><Ic n="fa-tower-broadcast" /></div>
   <div className="set-row"><span><b>Mapa</b><small>{mbToken() ? 'Mapbox (jako v OpavaGO) – 2D i 3D' : 'Esri (bez klíče) – pro Mapbox jako v OpavaGO a 3D mapu zadejte token níže'}</small></span></div>
   <details className="adv"><summary>Pokročilé</summary>
    <div className="lab">Mapbox token (pk.…)</div>
    <div className="set-in"><input className="inp" value={tok} onChange={e => setTok(e.target.value)} placeholder="pk.eyJ…" autoComplete="off" /></div>
    <div className="lab">Adresa workeru pana Linky</div>
    <div className="set-in"><input className="inp" value={aiw} onChange={e => setAiw(e.target.value)} placeholder={MG.cfg.AI_WORKER} autoComplete="off" /></div>
    <button className="btn sm" style={{marginTop: 10}} onClick={saveAdv}><Ic n="fa-check" /> Uložit a načíst znovu</button>
   </details>
  </div> : null}
  <div className="sec-t">{help ? 'Jak na to' : 'Návod'}</div>
  {HELP.map(([ic, t, d]) => <div key={t} className="card help"><Ic n={ic} /><div><b>{t}</b><p>{d}</p></div></div>)}
  <div className="sec-t">O aplikaci</div>
  <div className="card about">
   <p><b>mhdGO 2</b> – doprava v celé České republice. Jízdní řády CIS JŘ platné od {D.core ? D.core.d0.split('-').reverse().join('. ') : ''} na {D.core ? D.core.nd : ''} dní.</p>
   <p>Mapy: © Mapbox, © OpenStreetMap (ODbL), Powered by Esri; trasy linek z OpenStreetMap, pěší trasy Valhalla, počasí Open-Meteo, hledání adres Photon. AI rádce: Claude (Anthropic). Animace: GSAP, plynulé posouvání: Lenis, komponenty React Bits (© David Haz, MIT + Commons Clause).</p>
  </div>
 </div>;
}
