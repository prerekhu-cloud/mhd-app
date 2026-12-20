/* Pan Linka – AI rádce jako Pávek v OpavaGO: funguje automaticky přes worker (klíč je jen na Cloudflare),
   odpovídá z jízdních řádů, živých dat a počasí a pod odpovědí nabídne tlačítka (spojení, odjezdy, trasa…) */
import React, {useEffect, useRef, useState} from 'react';
import {gsap} from 'gsap';
import {MG, AI, C} from '../core.js';
import {Ic, PageHead, Spinner, Brand, Sheet, Empty} from '../ui.jsx';
import {useOffline, useStored} from '../hooks.js';
import {canListen, canSpeak, listen, stopListen, speak, stopSpeak} from '../voice.js';
import {LINKA_IMG} from '../linka-img.js';
import {useNav} from '../App.jsx';
import TextType from '../bits/TextType.jsx';

const NAVRHY = ['Jak se dostanu domů?', 'Co mi jede z nejbližší zastávky?', 'Stihnu přestup, když má spoj zpoždění?', 'Budu dnes potřebovat deštník?', 'Jak daleko je to pěšky na zastávku?'];
const ACT = {conn: ['fa-route', 'Spojení'], deps: ['fa-clock', 'Odjezdy'], walk: ['fa-person-walking', 'Trasa pěšky'], wx: ['fa-cloud-sun', 'Počasí']};

function Acts({acts}) {
 const nav = useNav(), [busy, setBusy] = useState(-1);
 const run = async (a, i) => {
  setBusy(i);
  try {
   if (a.k === 'conn') { const [f, t] = await Promise.all([a.from ? AI.resolve(a.from) : C.mePoint(), AI.resolve(a.to)]); nav.connTo(t, f || undefined); }
   else if (a.k === 'deps') { if (!a.stop || /nejbli|odsud|tady|poloh/i.test(a.stop)) nav.openDeps(); else { const p = await AI.resolve(a.stop); if (p.st != null) nav.openStop(p.st); else { const n = await C.nearestStops(p.lat, p.lon, 1, 2000); n.length ? nav.openStop(n[0][1].g) : nav.openDeps(); } } }
   else if (a.k === 'walk') { const t = await AI.resolve(a.to), f = a.from ? await AI.resolve(a.from) : null; nav.openMap({walk: {from: f, to: t}}); }
   else if (a.k === 'wx') nav.open('wx');
  } catch (e) { MG.toast && MG.toast(e.message || 'Nepodařilo se otevřít'); }
  setBusy(-1);
 };
 const label = a => a.k === 'conn' ? (a.from ? a.from + ' → ' : '') + a.to : a.k === 'deps' ? (a.stop && !/nejbli/i.test(a.stop) ? a.stop : 'Odjezdy z nejbližší zastávky') : a.k === 'walk' ? 'Pěšky: ' + a.to : ACT[a.k][1];
 return <div className="lk-acts">{acts.filter(a => ACT[a.k]).map((a, i) => <button key={i} className="btn sm" onClick={() => run(a, i)} disabled={busy === i}><Ic n={ACT[a.k][0]} />{label(a).slice(0, 42)}</button>)}</div>;
}

const ago = ts => { const d = new Date(ts), n = new Date(), dd = Math.round((new Date(n.toDateString()) - new Date(d.toDateString())) / 864e5), hm = d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0');
 return dd === 0 ? 'dnes ' + hm : dd === 1 ? 'včera ' + hm : d.getDate() + '. ' + (d.getMonth() + 1) + '. ' + hm; };

function History({open, onClose}) {
 const [, force] = useState(0), list = open ? AI.hist() : [];
 return <Sheet open={open} onClose={onClose} title="Historie konverzací">
  {!list.length ? <Empty icon="fa-clock-rotate-left" title="Zatím žádné konverzace">Každá konverzace s panem Linkou se uloží sem, do tohoto zařízení.</Empty> : <>
   <div className="lk-hist">{list.map(c => <div key={c.id} className={'lk-hi-row' + (c.id === AI.id ? ' on' : '')}>
    <button className="lk-hi-go" onClick={() => { AI.restore(c.id); onClose(); }}><b>{c.title}</b><small>{ago(c.ts)} · {c.n} {c.n === 1 ? 'otázka' : c.n < 5 ? 'otázky' : 'otázek'}</small></button>
    <button className="ib" aria-label="Smazat" title="Smazat" onClick={() => { AI.histDel(c.id); force(x => x + 1); }}><Ic n="fa-trash-can" /></button>
   </div>)}</div>
   <button className="btn sm ghost lk-hi-clr" onClick={() => { AI.histDel(); force(x => x + 1); }}><Ic n="fa-trash-can" /> Smazat celou historii</button>
  </>}
 </Sheet>;
}

/* nahlášení nevhodné nebo chybné odpovědi (pravidla Google Play pro generativní AI) – dotaz a odpověď jdou workeru */
function Report({x, q}) {
 const [st, setSt] = useState(x.rep ? 'ok' : '');
 if (st === 'ok') return <div className="lk-rep done"><Ic n="fa-flag" /> Nahlášeno, díky. Odpověď prověříme.</div>;
 if (st === 'ask') return <div className="lk-rep"><span>Proč ji nahlašujete?</span>
  {[['nevhodna', 'Nevhodná'], ['chybna', 'Chybná'], ['jine', 'Jiný důvod']].map(([k, t]) => <button key={k} className="chip xs" onClick={async () => {
   setSt('send');
   try { const r = await fetch(String(MG.cfg.AI_WORKER).replace(/\/?$/, '/') + 'ai/nahlasit', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({why: k, q: q || '', a: x.t, lang: MG.lang || 'cs'})}); if (!r.ok) throw 0; x.rep = true; setSt('ok'); }
   catch (_) { setSt('err'); }
  }}>{t}</button>)}
  <button className="chip xs" onClick={() => setSt('')}>Zrušit</button></div>;
 return <button className="lk-rep-b" disabled={st === 'send'} onClick={() => setSt('ask')} title="Nahlásit odpověď"><Ic n="fa-flag" />{st === 'err' ? 'Nepodařilo se odeslat – zkusit znovu' : st === 'send' ? 'Odesílám…' : 'Nahlásit'}</button>;
}

export default function Advisor({q}) {
 const nav = useNav(), off = useOffline();
 /* konverzace přetrvá, dokud se aplikace úplně nezavře (stav žije v paměti); po novém spuštění je pan Linka čistý */
 const [, force] = useState(0), [ready, setReady] = useState(null), [text, setText] = useState(''), [tries, setTries] = useState(0);
 const [hist, setHist] = useState(false), [loud, setLoud] = useStored('ai-loud', false), [mic, setMic] = useState(false), [talk, setTalk] = useState(false);
 const logRef = useRef(null), mascot = useRef(null), inp = useRef(null), asked = useRef(false), spokenQ = useRef(false), lastSaid = useRef(-1);
 const lang = (MG.lang || 'cs');
 useEffect(() => { AI.onChange = () => force(x => x + 1); return () => { AI.onChange = null; stopSpeak(); stopListen(); }; }, []);
 /* v mhdGO 2 žádné klíče: vždy přes worker (pan Linka) */
 useEffect(() => { if (off) { setReady(false); return; } (async () => { if (AI.cfg.mode !== 'key') AI.cfg.mode = 'worker'; await AI.workerStatus(true); const r = AI.ready(); setReady(r); if (r && q && !asked.current) { asked.current = true; AI.send(q); } })(); }, [tries, off]);
 useEffect(() => { if (mascot.current) gsap.fromTo(mascot.current, {y: 18, scale: .9, opacity: 0}, {y: 0, scale: 1, opacity: 1, duration: .8, ease: 'back.out(1.6)', onComplete: () => mascot.current && gsap.to(mascot.current, {y: -8, duration: 1.8, ease: 'sine.inOut', yoyo: true, repeat: -1})}); }, [ready, AI.log.length === 0]);
 useEffect(() => () => document.body.classList.remove('kb'), []);
 /* posouvá se jen seznam zpráv (stránka stojí); na nízké obrazovce bez zámku celé okno */
 const toEnd = (smooth) => { const el = logRef.current; if (!el) return; if (el.scrollHeight > el.clientHeight + 2 && getComputedStyle(el).overflowY !== 'visible') el.scrollTo({top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto'}); else window.scrollTo({top: document.body.scrollHeight, behavior: smooth ? 'smooth' : 'auto'}); };
 useEffect(() => { if (AI.log.length) toEnd(true); }, [AI.log.length, AI.log.length && AI.log[AI.log.length - 1].t]);
 useEffect(() => { requestAnimationFrame(() => toEnd(false)); }, []);
 /* odpověď nahlas: když je zapnuté čtení, nebo když se uživatel ptal hlasem */
 const last = AI.log[AI.log.length - 1];
 useEffect(() => {
  if (AI.busy || !last || last.r !== 'a' || !last.t || lastSaid.current === AI.log.length) return;
  if (!(loud || spokenQ.current)) return;
  lastSaid.current = AI.log.length; spokenQ.current = false; setTalk(true); speak(last.t, lang, () => setTalk(false));
 }, [AI.busy, AI.log.length]);
 const send = (t, byVoice) => { t = (t || text).trim(); if (!t || off) return; if (AI.busy) return; stopSpeak(); setTalk(false); spokenQ.current = !!byVoice; setText(''); if (inp.current) inp.current.style.height = 'auto'; AI.send(t); };
 const dictate = async () => {
  if (mic) { stopListen(); return; }
  stopSpeak(); setTalk(false); setMic(true);
  try { const t = await listen(lang, part => setText(part)); setMic(false); if (t && t.trim()) send(t, true); else setText(''); }
  catch (e) { setMic(false); MG.toast && MG.toast(e.message || 'Hlas se nepodařilo rozpoznat'); }
 };
 const empty = !AI.log.length;
 return <div className="page advisor">
  <PageHead icon={<img className="lk-av" src={LINKA_IMG} alt="" />} title="Pan Linka" eyebrow={<>AI rádce <Brand /></>} onClose={nav.pop}
   actions={<>
    {canSpeak() ? <button className={'ib' + (loud ? ' on' : '')} title={loud ? 'Odpovědi nahlas: zapnuto' : 'Odpovědi nahlas: vypnuto'} aria-label="Odpovědi nahlas" aria-pressed={!!loud} onClick={() => { if (loud || talk) { stopSpeak(); setTalk(false); } setLoud(!loud); }}><Ic n={loud ? 'fa-volume-high' : 'fa-volume-xmark'} /></button> : null}
    <button className="ib" title="Historie konverzací" aria-label="Historie konverzací" onClick={() => setHist(true)}><Ic n="fa-clock-rotate-left" /></button>
    <button className="ib" title="Nová konverzace" aria-label="Nová konverzace" onClick={() => { stopSpeak(); setTalk(false); AI.reset(); }}><Ic n="fa-pen-to-square" /></button>
   </>} />
  {off ? <div className="ai-off" role="status"><Ic n="fa-cloud" /> Jste offline. Pan Linka bude fungovat, až budete zase online.</div> : null}
  {ready === null ? <Spinner label="Připojuji pana Linku…" /> : <>
   {empty ? <div className="lk-hello lk-scroll" ref={logRef} data-lenis-prevent>
    <span ref={mascot} className="lk-big lk-face" role="img" aria-label="Pan Linka"><img src={LINKA_IMG} alt="" /></span>
    <TextType as="h2" className="lk-hi" text={['Dobrý den, jsem pan Linka!']} loop={false} typingSpeed={50} showCursor cursorCharacter="▍" />
    <p>Poradím se spojením, zpožděním, cestou pěšky na zastávku i počasím – kdekoli v Česku.</p>
    <p className="mut">Vidím jízdní řády celé ČR, živé polohy vozidel, vaše Moje místa a počasí. Časy vždy ověřte v odjezdech.{canListen() ? ' Ptát se můžete i hlasem.' : ''}</p>
    {off ? null : !ready ? <div className="card lk-off"><p><Ic n="fa-plug-circle-xmark" /> Pan Linka se teď nemůže připojit. Zkuste to prosím za chvíli.</p><button className="btn sm" onClick={() => { setReady(null); setTries(x => x + 1); }}><Ic n="fa-rotate" /> Zkusit znovu</button></div>
     : <div className="lk-sug">{NAVRHY.map(s => <button key={s} className="chip" onClick={() => send(s)}>{s}</button>)}</div>}
   </div> : <div className="lk-log lk-scroll" ref={logRef} data-lenis-prevent>
    {AI.log.map((x, i) => x.r === 'u' ? <div key={i} className="msg u"><div className="bb" translate="no">{x.t}</div></div>
     : x.r === 'err' ? <div key={i} className="msg a"><span className="av lk-face"><img src={LINKA_IMG} alt="" /></span><div className="bb err">{x.t}</div></div>
     : <div key={i} className="msg a"><span className="av lk-face"><img src={LINKA_IMG} alt="" /></span><div className="bb">
      {x.t ? <div className="md" translate="no" dangerouslySetInnerHTML={{__html: AI.md(x.t)}} /> : null}
      {x.st ? <div className="st-l"><span className="spin" />{x.st}</div> : null}
      {x.err ? <div className="err">{x.err}</div> : null}
      {!x.st && x.act && x.act.length ? <Acts acts={x.act} /> : null}
      {x.src && x.src.length ? <div className="srcs"><small>Zdroje</small>{x.src.slice(0, 6).map((s, k) => <a key={k} href={s.url} target="_blank" rel="noopener">{s.title.slice(0, 60)}</a>)}</div> : null}
      {!x.st && x.t && !AI.busy ? <Report x={x} q={(AI.log.slice(0, i).reverse().find(y => y.r === 'u') || {}).t} /> : null}
      {!x.st && x.t && canSpeak() && i === AI.log.length - 1 && !AI.busy ? <button className="lk-say" onClick={() => { if (talk) { stopSpeak(); setTalk(false); } else { setTalk(true); speak(x.t, lang, () => setTalk(false)); } }}><Ic n={talk ? 'fa-stop' : 'fa-volume-high'} />{talk ? 'Zastavit čtení' : 'Přečíst nahlas'}</button> : null}
     </div></div>)}
   </div>}
   <div className={'lk-bar' + (mic ? ' rec' : '')}>
    <textarea ref={inp} rows={1} value={text} disabled={off} placeholder={off ? 'Pan Linka je offline' : mic ? 'Poslouchám…' : 'Zeptejte se pana Linky…'} onFocus={() => { if (matchMedia('(pointer: coarse)').matches) document.body.classList.add('kb'); }} onBlur={() => document.body.classList.remove('kb')} onChange={e => { setText(e.target.value); e.target.style.height = 'auto'; e.target.style.height = Math.min(140, e.target.scrollHeight) + 'px'; }} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} enterKeyHint="send" />
    {canListen() && !AI.busy && !text.trim() || mic ? <button className={'micb' + (mic ? ' on' : '')} disabled={off} onClick={dictate} aria-label={mic ? 'Ukončit diktování' : 'Zeptat se hlasem'} title={mic ? 'Ukončit diktování' : 'Zeptat se hlasem'}><Ic n={mic ? 'fa-stop' : 'fa-microphone'} /></button>
     : <button className={'sendb' + (AI.busy ? ' busy' : '')} disabled={off && !AI.busy} onClick={() => AI.busy ? AI.stop() : send()} aria-label={AI.busy ? 'Zastavit' : 'Odeslat'}><Ic n={AI.busy ? 'fa-stop' : 'fa-arrow-up'} /></button>}
   </div>
  </>}
  <History open={hist} onClose={() => setHist(false)} />
 </div>;
}
