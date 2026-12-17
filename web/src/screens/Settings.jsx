/* Nastavení, návod a o aplikaci */
import React from 'react';
import {MG, D} from '../core.js';
import {Ic, PageHead, Brand} from '../ui.jsx';
import {useNav} from '../App.jsx';
import {useStored, useMGEvent} from '../hooks.js';
import {offState, offJob, offDownload, offRemoveAll, offStop, offSupported, manifest, suggestAreas, offUsage} from '../offline.js';

const HELP = [
 ['fa-bus-simple', 'Jízda', 'Na úvodní obrazovce zadáte do pole „Kam?“ cíl cesty. Pod ním jsou zastávky ve vašem okolí s nejbližšími odjezdy.'],
 ['fa-clock', 'Odjezdy', 'Ukážou odjezdy z nejbližší zastávky. Jinou zastávku v okolí vyberete jedním klepnutím, kteroukoli další najdete přes Najít zastávku.'],
 ['fa-magnifying-glass', 'Hledat', 'Zadejte, odkud a kam chcete jet, a čas odjezdu. Výsledky zúžíte filtry Bez přestupu, Jen MHD a Málo chůze, další možnosti najdete pod Dřívější a Další spoje. V detailu spojení přepnete šipkami « » na předchozí nebo další spoj.'],
 ['fa-map', 'Mapa a 3D', 'Mapa ukazuje všechna vozidla v reálném čase. Po klepnutí na vozidlo se přímo u něj objeví linka, zpoždění a nejbližší zastávky, tlačítko Celý spoj ukáže celou jízdu s časy. Po klepnutí na zastávku uvidíte její odjezdy. Tlačítkem 3D přepnete na prostorovou mapu.'],
 ['fa-bell', 'Upozornění', 'U spojení klepněte na zvoneček a zvolte, kolik minut předem vás má aplikace upozornit, případně i na výstup. Oznámení se průběžně mění podle skutečného zpoždění a přijde i při zavřené aplikaci. Přehled upozornění najdete pod zvonečkem nahoře.'],
 ['fa-share-nodes', 'Sdílení', 'Tlačítko Sdílet ve výsledcích pošle celé hledání (místo „Moje poloha“ se doplní adresa). V detailu spojení sdílíte jednu konkrétní cestu – příjemce ji uvidí v mhdGO i s polohou vozidla a zpožděním.'],
 ['fa-triangle-exclamation', 'Výluky a mimořádnosti', 'Ukazují se ve výsledcích hledání a v detailu spojení – u linek PID a DÚK a u vlaků podle hlášení ČD.'],
 ['fa-cloud-arrow-down', 'Offline režim', 'V Nastavení pod Offline režim stáhnete jízdní řády celé ČR a adresy vybraných oblastí (okresů). Odjezdy a hledání spojení pak fungují i bez internetu, jen bez živého zpoždění. Mapa potřebuje internet.'],
 ['fa-mobile-screen', 'Zkratky a widgety', 'Po podržení ikony mhdGO na ploše se nabídnou zkratky: Oblíbené linky, Odjezdy z okolí, Oblíbené trasy, Domů a Práce. Aplikace pro Android má navíc widgety na plochu.'],
 ['fa-tower-broadcast', 'Živé zpoždění', 'Zelená znamená včas, oranžová a červená zpoždění. „asi“ označuje zpoždění odhadnuté z polohy vozidla, „plán“ znamená, že o spoji nemáme živá data a počítá se s jízdním řádem.'],
 ['fa-wand-magic-sparkles', 'Pan Linka', 'Rádce odpovídá podle jízdních řádů, živých dat a počasí a pod odpovědí nabídne tlačítka (spojení, odjezdy, trasa). Důležité časy si raději ověřte v odjezdech.']
];
const MB = b => (b / 1e6 < 10 ? (b / 1e6).toFixed(1).replace('.', ',') : Math.round(b / 1e6)) + ' MB';
const dmy = ymd => ymd.split('-').reverse().map(Number).join('. ');

/* offline režim: výběr oblastí (okresy po krajích) jako u offline map, stažení do mezipaměti */
function OfflineCard() {
 useMGEvent(['offline']);
 const st = offState(), job = offJob();
 const [m, setM] = React.useState(null), [sel, setSel] = React.useState(null), [open, setOpen] = React.useState(false), [err, setErr] = React.useState(''), [use, setUse] = React.useState(null);
 React.useEffect(() => { manifest().then(setM).catch(() => setErr('Seznam oblastí se nepodařilo načíst – zkontrolujte připojení.')); offUsage().then(setUse); }, [st.base && st.base.at, (st.areas || []).join()]);
 const cur = sel || (st.areas && st.areas.length ? st.areas : suggestAreas());
 if (!offSupported()) return <div className="card"><div className="set-row"><span><b>Offline režim</b><small>V tomto prohlížeči nejde – otevřete mhdGO z webové adresy nebo v aplikaci.</small></span></div></div>;
 const sug = new Set(suggestAreas());
 const toggle = i => setSel(cur.includes(i) ? cur.filter(x => x !== i) : [...cur, i]);
 const baseS = m ? m.base.reduce((x, b) => x + b.s, 0) : 0, areaS = m ? cur.reduce((x, a) => x + ((m.ok[a] && m.ok[a].s) || 0), 0) : 0;
 const fresh = st.base && m && st.base.built === m.built && cur.every(a => st.got[a] === m.built) && (st.areas || []).length === cur.length;
 const go = async (refresh) => { setErr(''); try { await offDownload(cur, {refresh}); setSel(null); } catch (e) { setErr(String(e.message || e)); } };
 const pct = job ? Math.min(100, Math.round(job.done / job.total * 100)) : 0;
 const kraje = D.kraje || [], okresy = D.okresy || [];
 return <div className="card off-card">
  <div className="set-row"><span><b>Offline režim</b><small>{st.base ? 'Staženo: jízdní řády celé ČR' + (D.core ? ' (platné do ' + dmy(MG.ymdAdd(st.base.d0, st.base.nd - 1)) + ')' : '') + (st.areas.length ? ' + adresy v ' + st.areas.length + (st.areas.length === 1 ? ' oblasti' : ' oblastech') : '') + (use ? ' · v zařízení ' + MB(use) : '') : 'Odjezdy a hledání spojení i bez internetu'}</small></span>
   {st.base && !job ? <button className="btn ghost sm" onClick={() => { if (confirm('Smazat stažená offline data?')) offRemoveAll(); }}><Ic n="fa-trash-can" /> Smazat</button> : null}</div>
  <p className="off-note">Bez připojení pak fungují odjezdy ze zastávek a hledání spojení podle jízdního řádu (bez zpoždění a poloh vozidel) a hledání adres ve vybraných oblastech. Mapa potřebuje internet. Novější jízdní řády se stáhnou samy.</p>
  <button className="btn ghost sm off-pick" onClick={() => setOpen(!open)}><Ic n="fa-map-location-dot" /> Oblasti ({cur.length ? cur.map(a => okresy[a] && okresy[a].name).filter(Boolean).join(', ') : 'jen jízdní řády'}) <Ic n={open ? 'fa-chevron-up' : 'fa-chevron-down'} /></button>
  {open ? <div className="off-list">{kraje.map((k, ki) => { const ok = okresy.filter(o => o.kraj === ki); if (!ok.length) return null; return <div key={ki} className="off-kraj"><div className="off-kt">{k.name}</div>
   {ok.map(o => <label key={o.id} className={'off-ok' + (cur.includes(o.id) ? ' on' : '')}><input type="checkbox" checked={cur.includes(o.id)} onChange={() => toggle(o.id)} /><span>{o.name}{sug.has(o.id) ? <em> · tady</em> : null}</span><small>{m && m.ok[o.id] ? MB(m.ok[o.id].s) : ''}{st.got[o.id] ? ' ✓' : ''}</small></label>)}</div>; })}</div> : null}
  {job ? <div className="off-prog"><div className="rd-bar"><i style={{width: pct + '%'}} /></div><span>Stahuji… {pct} %</span><button className="btn ghost sm" onClick={offStop}>Zastavit</button></div>
   : <div className="off-acts">
    {!fresh || !st.base ? <button className="btn sm" disabled={!m} onClick={() => go(false)}><Ic n="fa-cloud-arrow-down" /> {st.base ? 'Uložit změny' : 'Stáhnout'}{m ? ' (' + MB((st.base && st.base.built === m.built ? 0 : baseS) + areaS) + ')' : ''}</button>
     : <button className="btn ghost sm" onClick={() => go(true)}><Ic n="fa-rotate" /> Stáhnout znovu</button>}
   </div>}
  {err ? <p className="off-err">{err}</p> : null}
 </div>;
}

export default function Settings({help}) {
 const nav = useNav(); useMGEvent(['live', 'mapbox']);
 const [theme, setTheme] = useStored('v2-theme2', 'auto');
 const [src, setSrc] = React.useState(false);
 return <div className="page settings">
  <PageHead eyebrow={<Brand />} title={help ? 'Návod' : 'Nastavení'} icon={<Ic n={help ? 'fa-circle-question' : 'fa-sliders'} />} onClose={nav.pop} />
  {!help ? <div className="card">
   <div className="set-row"><span><b>Vzhled</b></span><div className="seg2">{[['auto', 'Podle systému'], ['light', 'Světlý'], ['dark', 'Tmavý']].map(([k, l]) => <button key={k} className={theme === k ? 'on' : ''} onClick={() => setTheme(k)}>{l}</button>)}</div></div>
  </div> : null}
  {!help ? <OfflineCard /> : null}
  <div className="sec-t">{help ? 'Jak na to' : 'Návod'}</div>
  {HELP.map(([ic, t, d]) => <div key={t} className="card help"><Ic n={ic} /><div><b>{t}</b><p>{d}</p></div></div>)}
  <div className="sec-t">O aplikaci</div>
  <div className="card about">
   <p><Brand /> – spojení a více. Vytvořil PŘ, s využitím AI.</p>
   {typeof __MHDGO_BUILD__ !== 'undefined' ? <p className="ver">Verze ze dne {__MHDGO_BUILD__}</p> : null}
   <button className="btn ghost sm src-btn" onClick={() => setSrc(!src)}><Ic n="fa-database" /> Zdroje <Ic n={src ? 'fa-chevron-up' : 'fa-chevron-down'} /></button>
   {src ? <div className="src-list">
    <p><b>Jízdní řády:</b> CIS JŘ (Ministerstvo dopravy), obnovují se každý týden{D.core ? ', aktuální do ' + MG.ymdAdd(D.core.d0, D.core.nd - 1).split('-').reverse().map(Number).join('. ') : ''}.</p>
    <p><b>Živé polohy a zpoždění:</b> Správa železnic, PID (Golemio), IDS JMK, ODIS, celostátní GTFS-RT (IDOL, JIKORD, IDZK, DÚK…), IREDO, CestujOK a MHD Hradec Králové.</p>
    <p><b>Mapy a trasy:</b> © Mapbox, © OpenStreetMap (ODbL); pěší trasy Mapbox a Valhalla (FOSSGIS); hledání adres Photon (komoot).</p>
    <p><b>Další:</b> počasí Open-Meteo; pan Linka Cloudflare Workers AI; 3D modely vozidel ze Sketchfabu pod licencí CC BY 4.0, pro mapu zmenšené a upravené: „Solaris Urbino 12 - Bus Simulator: Original“ a „Mercedes-Benz Citaro - Bus Simulator: Original“ (Villanueva-Jonatan-32621), „2025 Solaris Trollino 12“ (tonielpro520), „Tatra T3“ (SimonStrikesBack), „EJ 675 Ukrzaliznytsia train“ (deriuhin); animace GSAP, posouvání Lenis, komponenty React Bits (© David Haz, MIT + Commons Clause).</p>
   </div> : null}
  </div>
 </div>;
}
