/* Nastavení, návod a o aplikaci */
import React from 'react';
import {MG, D} from '../core.js';
import {Ic, PageHead, Brand} from '../ui.jsx';
import {useNav} from '../App.jsx';
import {useStored, useMGEvent} from '../hooks.js';
import {LANGS, lang as curLang, setLang} from '../i18n.js';
import {offState, offJob, offDownload, offRemoveAll, offStop, offSupported, manifest, suggestAreas, offUsage} from '../offline.js';

/* původní (oficiální) zdroje dat s odkazy – Google Play je vyžaduje u aplikací, které zobrazují údaje státu a krajů */
const SRC_LINKS = [
 ['CIS JŘ', 'https://portal.cisjr.cz/pub/'],
 ['Ministerstvo dopravy', 'https://md.gov.cz/'],
 ['Správa železnic', 'https://www.spravazeleznic.cz/'],
 ['PID', 'https://pid.cz/o-systemu/opendata/'],
 ['Golemio (Praha)', 'https://golemio.cz/'],
 ['IDS JMK', 'https://www.idsjmk.cz/'],
 ['ODIS', 'https://www.odis.cz/'],
 ['IDOL', 'https://www.iidol.cz/'],
 ['JIKORD', 'https://www.jikord.cz/'],
 ['IDZK', 'https://www.idzk.cz/'],
 ['DÚK', 'https://www.dopravaustecka.cz/'],
 ['IREDO', 'https://www.oredo.cz/'],
 ['CestujOK', 'https://www.cestujok.cz/'],
 ['MHD Hradec Králové', 'https://www.dpmhk.cz/'],
 ['Transitous', 'https://transitous.org/sources/'],
 ['Entur (NO)', 'https://entur.no/'],
 ['TfL Open Data (UK)', 'https://tfl.gov.uk/info-for/open-data-users/'],
 ['transport.opendata.ch (CH)', 'https://transport.opendata.ch/'],
 ['iRail (BE)', 'https://irail.be/'],
 ['OpenStreetMap', 'https://www.openstreetmap.org/copyright'],
 ['Open-Meteo', 'https://open-meteo.com/']];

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
 ['fa-clock', 'Hodinky', 'Aplikace mhdGO pro hodinky s Wear OS ukáže odjezdy z okolí a oblíbené linky a trasy. Při prvním spuštění ukáže kód – zadejte ho v telefonu v Nastavení pod Připojit zařízení.'],
 ['fa-tower-broadcast', 'Živé zpoždění', 'Zelená znamená včas, oranžová a červená zpoždění. „asi“ označuje zpoždění odhadnuté z polohy vozidla, „plán“ znamená, že o spoji nemáme živá data a počítá se s jízdním řádem.'],
 ['fa-wand-magic-sparkles', 'Pan Linka', 'Rádce odpovídá podle jízdních řádů, živých dat a počasí a pod odpovědí nabídne tlačítka (spojení, odjezdy, trasa). Důležité časy si raději ověřte v odjezdech.']
];
/* další aplikace autora; 3D mapa zatím na současné adrese */
const MORE = [
 ['OpavaGO', 'MHD v Opavě', 'https://opavago.vercel.app', 'fa-bus-simple'],
 ['OpavaGO 3D', '3D mapa Opavy', 'https://prerekhu-cloud.github.io/Mhd/opavago/', 'fa-cube']];
const MB = b => (b / 1e6 < 10 ? (b / 1e6).toFixed(1).replace('.', ',') : Math.round(b / 1e6)) + ' MB';
const dmy = ymd => ymd.split('-').reverse().map(Number).join('. ');

/* offline režim: výběr oblastí (okresy po krajích) jako u offline map, stažení do mezipaměti */
function OfflineCard() {
 useMGEvent(['offline']);
 const st = offState(), job = offJob();
 const [m, setM] = React.useState(null), [sel, setSel] = React.useState(null), [open, setOpen] = React.useState(false), [err, setErr] = React.useState(''), [use, setUse] = React.useState(null);
 React.useEffect(() => { manifest().then(setM).catch(() => setErr('Seznam oblastí se nepodařilo načíst – zkontrolujte připojení.')); offUsage().then(setUse); }, [st.base && st.base.at, (st.areas || []).join()]);
 /* vybrané oblasti: jen to, co si uživatel sám zvolil (nebo už stáhl) – okres podle polohy se jen zvýrazní a nabídne */
 const cur = sel || st.areas || [];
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
  <div className="off-sel">
   <div className="off-sel-t"><b>Adresy a místa offline</b><small>Jízdní řády celé ČR se stahují vždy. Navíc si vyberte okresy, ve kterých chcete hledat adresy i bez internetu.</small></div>
   <div className="off-chips">{cur.length ? cur.map(a => okresy[a] ? <span key={a} className="off-chip"><Ic n="fa-location-dot" />{okresy[a].name}{st.got[a] ? <Ic n="fa-circle-check" className="ok" /> : null}<button aria-label={'Odebrat ' + okresy[a].name} title="Odebrat" onClick={() => toggle(a)}><Ic n="fa-xmark" /></button></span> : null)
    : <span className="off-none">Zatím žádný okres – jen jízdní řády</span>}</div>
   {[...sug].filter(a => !cur.includes(a) && okresy[a]).map(a => <button key={a} className="off-here" onClick={() => toggle(a)}><Ic n="fa-location-crosshairs" /><span>Jste v okrese <b>{okresy[a].name}</b>{m && m.ok[a] ? ' · ' + MB(m.ok[a].s) : ''}</span><em><Ic n="fa-plus" /> Přidat</em></button>)}
  </div>
  <button className="btn ghost sm off-pick" onClick={() => setOpen(!open)}><Ic n="fa-map-location-dot" /> {open ? 'Skrýt seznam okresů' : 'Vybrat další okresy'} <Ic n={open ? 'fa-chevron-up' : 'fa-chevron-down'} /></button>
  {open ? <div className="off-list">{kraje.map((k, ki) => { const ok = okresy.filter(o => o.kraj === ki); if (!ok.length) return null; return <div key={ki} className="off-kraj"><div className="off-kt">{k.name}</div>
   {ok.map(o => <label key={o.id} className={'off-ok' + (cur.includes(o.id) ? ' on' : '') + (sug.has(o.id) ? ' here' : '')}><input type="checkbox" checked={cur.includes(o.id)} onChange={() => toggle(o.id)} /><span>{o.name}{sug.has(o.id) ? <em className="off-here-b"><Ic n="fa-location-crosshairs" /> vaše poloha</em> : null}</span><small>{m && m.ok[o.id] ? MB(m.ok[o.id].s) : ''}{st.got[o.id] ? ' ✓' : ''}</small></label>)}</div>; })}</div> : null}
  {job ? <div className="off-prog"><div className="rd-bar"><i style={{width: pct + '%'}} /></div><span>Stahuji… {pct} %</span><button className="btn ghost sm" onClick={offStop}>Zastavit</button></div>
   : <div className="off-acts">
    {!fresh || !st.base ? <button className="btn sm" disabled={!m} onClick={() => go(false)}><Ic n="fa-cloud-arrow-down" /> {st.base ? 'Uložit změny' : 'Stáhnout'}{m ? ' (' + MB((st.base && st.base.built === m.built ? 0 : baseS) + areaS) + ')' : ''}</button>
     : <button className="btn ghost sm" onClick={() => go(true)}><Ic n="fa-rotate" /> Stáhnout znovu</button>}
   </div>}
  {err ? <p className="off-err">{err}</p> : null}
 </div>;
}

/* Připojit zařízení: hodinky s Wear OS ukážou 6místný kód, ten se zadá tady (jen v aplikaci mhdGO pro Android) */
function DeviceCard() {
 const A = window.MhdGoAndroid, can = !!(A && A.watchPair);
 const [code, setCode] = React.useState(''), [busy, setBusy] = React.useState(false), [msg, setMsg] = React.useState(''), [paired, setPaired] = React.useState(() => { try { return can ? A.watchPaired() || '' : ''; } catch (_) { return ''; } });
 const [open, setOpen] = React.useState(false);
 const go = () => {
  const k = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (k.length < 6) { setMsg('Kód má 6 znaků – opište ho z hodinek.'); return; }
  setBusy(true); setMsg('');
  window.mhdgoPaired = (ok, why) => { setBusy(false); if (ok) { setPaired(k); setCode(''); setOpen(false); setMsg(''); MG.toast && MG.toast('Hodinky jsou připojené', 3000); } else setMsg(why || 'Připojení se nepovedlo.'); };
  try { A.watchPair(k); } catch (e) { setBusy(false); setMsg('Připojení se nepovedlo.'); }
 };
 return <div className="card dev-card">
  <div className="set-row"><span><b>Připojit zařízení</b><small>{paired ? 'Hodinky připojené – dostávají odjezdy z okolí a oblíbené' : 'Hodinky s Wear OS'}</small></span>
   {paired ? <button className="btn ghost sm" onClick={() => { if (confirm('Odpojit hodinky?')) { try { A.watchUnpair(); } catch (_) {} setPaired(''); } }}><Ic n="fa-link-slash" /> Odpojit</button>
    : <button className="btn ghost sm" onClick={() => setOpen(!open)}><Ic n="fa-clock" s="regular" /> {open ? 'Zavřít' : 'Připojit'}</button>}</div>
  {open && !paired ? (can ? <div className="dev-pair">
   <p className="off-note">Otevřete mhdGO na hodinkách – ukáže se kód. Opište ho sem:</p>
   <div className="dev-row"><input className="dev-code" value={code} maxLength={7} autoCapitalize="characters" autoComplete="off" spellCheck={false} inputMode="text" placeholder="ABC 123" onChange={e => setCode(e.target.value.toUpperCase())} onKeyDown={e => { if (e.key === 'Enter') go(); }} />
    <button className="btn sm" disabled={busy} onClick={go}>{busy ? <span className="spin" /> : <Ic n="fa-link" />} Připojit</button></div>
   {msg ? <p className="off-err">{msg}</p> : null}
  </div> : <p className="off-note">Hodinky se připojují v aplikaci mhdGO pro Android (s hodinkami spárovanými přes Wear OS). Na webu to nejde.</p>) : null}
 </div>;
}

/* jazyk aplikace: ruční slovník + strojový překlad přes worker pana Linky */
function LangCard() {
 const [l, setL] = React.useState(curLang());
 return <div className="card lang-card">
  <div className="set-row"><span><b>Jazyk</b><small translate="no">{l === 'cs' ? 'Language · Sprache · Język · Мова' : ''}</small></span>
   <label className="lang-sel" translate="no"><Ic n="fa-globe" /><select value={l} aria-label="Language" onChange={e => setL(setLang(e.target.value))}>{LANGS.map(([c, n]) => <option key={c} value={c}>{n}</option>)}</select><Ic n="fa-chevron-down" /></label></div>
  {l !== 'cs' ? <p className="off-note">Celé rozhraní je přeložené přímo v aplikaci a funguje i offline. Názvy zastávek, linek a obcí zůstávají česky. Pan Linka odpovídá ve zvoleném jazyce.</p> : null}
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
  {!help ? <LangCard /> : null}
  {!help ? <OfflineCard /> : null}
  {!help ? <DeviceCard /> : null}
  <div className="sec-t">{help ? 'Jak na to' : 'Návod'}</div>
  {HELP.map(([ic, t, d]) => <div key={t} className="card help"><Ic n={ic} /><div><b>{t}</b><p>{d}</p></div></div>)}
  <div className="sec-t">Další od PŘ</div>
  <div className="card more-pr">{MORE.map(([n, d, h, ic]) => <a key={h} className="set-row" href={h} target="_blank" rel="noopener"><span><b className="notranslate">{n}</b><small>{d}</small></span><Ic n={ic} /></a>)}</div>
  <div className="sec-t">O aplikaci</div>
  <div className="card about">
   <p><Brand /> – spojení a více. Vytvořil PŘ, s využitím AI.</p>
   {typeof __MHDGO_BUILD__ !== 'undefined' ? <p className="ver">Verze ze dne {__MHDGO_BUILD__}</p> : null}
   <p className="ver"><a href="https://mhdgo.vercel.app/soukromi.html" target="_blank" rel="noopener">Ochrana soukromí</a> · <a href="https://github.com/prerekhu-cloud/mhd-app" target="_blank" rel="noopener">Kód (MIT) a kontakt</a></p>
   <p className="disc"><b>mhdGO není aplikací státu, ministerstva, kraje ani dopravce a nezastupuje žádný úřad.</b> Jízdní řády a provozní údaje přebírá z veřejných zdrojů uvedených v části Zdroje. Závazné jsou informace dopravců a organizátorů dopravy.</p>
   <button className="btn ghost sm src-btn" onClick={() => setSrc(!src)}><Ic n="fa-database" /> Zdroje <Ic n={src ? 'fa-chevron-up' : 'fa-chevron-down'} /></button>
   {src ? <div className="src-list">
    <p><b>Jízdní řády:</b> CIS JŘ (Ministerstvo dopravy), obnovují se každý týden{D.core ? ', aktuální do ' + MG.ymdAdd(D.core.d0, D.core.nd - 1).split('-').reverse().map(Number).join('. ') : ''}.</p>
    <p><b>Živé polohy a zpoždění:</b> Správa železnic, PID (Golemio), IDS JMK, ODIS, celostátní GTFS-RT (IDOL, JIKORD, IDZK, DÚK…), IREDO, CestujOK a MHD Hradec Králové.</p>
    <p><b>Evropa (mimo ČR):</b> spojení a odjezdy <a href="https://transitous.org/" target="_blank" rel="noopener">Transitous</a> – komunitní služba nad otevřenými jízdními řády (<a href="https://transitous.org/sources/" target="_blank" rel="noopener">zdroje dat</a>).</p>
    <p><b>Mapy a trasy:</b> © Mapbox, © OpenStreetMap (ODbL); pěší trasy Mapbox a Valhalla (FOSSGIS); hledání adres Photon (komoot).</p>
    <p><b>Odkazy na původní zdroje:</b></p>
    <ul className="src-links">{SRC_LINKS.map(([n, h]) => <li key={h}>{n}: <a href={h} target="_blank" rel="noopener">{h.replace(/^https:\/\/(www\.)?/, '').replace(/\/$/, '')}</a></li>)}</ul>
    <p><b>Další:</b> počasí Open-Meteo; pan Linka Cloudflare Workers AI; 3D modely vozidel jsou vlastní, ilustrační – generované v aplikaci podle typu vozidla, počtu článků či vozů a barev dopravce; neodpovídají přesně skutečným vozům; animace GSAP, posouvání Lenis, komponenty React Bits (© David Haz, MIT + Commons Clause).</p>
   </div> : null}
  </div>
 </div>;
}
