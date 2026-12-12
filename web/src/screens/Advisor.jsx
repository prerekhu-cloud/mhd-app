/* Pan Linka – AI rádce jako Pávek v OpavaGO: funguje automaticky přes worker (klíč je jen na Cloudflare),
   odpovídá z jízdních řádů, živých dat, počasí a jízdného a pod odpovědí nabídne tlačítka (spojení, odjezdy, trasa…) */
import React, {useEffect, useRef, useState} from 'react';
import {gsap} from 'gsap';
import {MG, AI, C} from '../core.js';
import {Ic, PageHead, Spinner, Brand} from '../ui.jsx';
import {LINKA_IMG} from '../linka-img.js';
import {useNav} from '../App.jsx';
import TextType from '../bits/TextType.jsx';

const NAVRHY = ['Jak se dostanu domů?', 'Co mi jede z nejbližší zastávky?', 'Stihnu přestup, když má spoj zpoždění?', 'Budu dnes potřebovat deštník?', 'Kolik stojí jízdenka a kde ji koupím?'];
const ACT = {conn: ['fa-route', 'Spojení'], deps: ['fa-clock', 'Odjezdy'], walk: ['fa-person-walking', 'Trasa pěšky'], wx: ['fa-cloud-sun', 'Počasí'], tix: ['fa-ticket', 'Jízdné']};

function Acts({acts}) {
 const nav = useNav(), [busy, setBusy] = useState(-1);
 const run = async (a, i) => {
  setBusy(i);
  try {
   if (a.k === 'conn') { const [f, t] = await Promise.all([a.from ? AI.resolve(a.from) : C.mePoint(), AI.resolve(a.to)]); nav.connTo(t, f || undefined); }
   else if (a.k === 'deps') { if (!a.stop || /nejbli|odsud|tady|poloh/i.test(a.stop)) nav.openDeps(); else { const p = await AI.resolve(a.stop); if (p.st != null) nav.openStop(p.st); else { const n = await C.nearestStops(p.lat, p.lon, 1, 2000); n.length ? nav.openStop(n[0][1].g) : nav.openDeps(); } } }
   else if (a.k === 'walk') { const t = await AI.resolve(a.to), f = a.from ? await AI.resolve(a.from) : null; nav.openMap({walk: {from: f, to: t}}); }
   else if (a.k === 'wx') nav.open('wx');
   else if (a.k === 'tix') nav.open('tix');
  } catch (e) { MG.toast && MG.toast(e.message || 'Nepodařilo se otevřít'); }
  setBusy(-1);
 };
 const label = a => a.k === 'conn' ? (a.from ? a.from + ' → ' : '') + a.to : a.k === 'deps' ? (a.stop && !/nejbli/i.test(a.stop) ? a.stop : 'Odjezdy z nejbližší zastávky') : a.k === 'walk' ? 'Pěšky: ' + a.to : ACT[a.k][1];
 return <div className="lk-acts">{acts.map((a, i) => <button key={i} className="btn sm" onClick={() => run(a, i)} disabled={busy === i}><Ic n={ACT[a.k][0]} />{label(a).slice(0, 42)}</button>)}</div>;
}

export default function Advisor({q}) {
 const nav = useNav();
 const [, force] = useState(0), [ready, setReady] = useState(null), [text, setText] = useState(''), [tries, setTries] = useState(0);
 const logRef = useRef(null), mascot = useRef(null), inp = useRef(null), asked = useRef(false);
 useEffect(() => { AI.onChange = () => force(x => x + 1); return () => { AI.onChange = null; }; }, []);
 /* v mhdGO 2 žádné klíče: vždy přes worker (pan Linka) */
 useEffect(() => { (async () => { if (AI.cfg.mode !== 'key') AI.cfg.mode = 'worker'; await AI.workerStatus(true); const r = AI.ready(); setReady(r); if (r && q && !asked.current) { asked.current = true; AI.send(q); } })(); }, [tries]);
 useEffect(() => { if (mascot.current) gsap.fromTo(mascot.current, {y: 18, scale: .9, opacity: 0}, {y: 0, scale: 1, opacity: 1, duration: .8, ease: 'back.out(1.6)', onComplete: () => mascot.current && gsap.to(mascot.current, {y: -8, duration: 1.8, ease: 'sine.inOut', yoyo: true, repeat: -1})}); }, [ready, AI.log.length === 0]);
 useEffect(() => () => document.body.classList.remove('kb'), []);
 useEffect(() => { if (AI.log.length && logRef.current) window.scrollTo({top: document.body.scrollHeight, behavior: 'smooth'}); }, [AI.log.length, AI.log.length && AI.log[AI.log.length - 1].t]);
 const send = (t) => { t = (t || text).trim(); if (!t) return; if (AI.busy) return; setText(''); if (inp.current) inp.current.style.height = 'auto'; AI.send(t); };
 const empty = !AI.log.length;
 return <div className="page advisor">
  <PageHead icon={<img className="lk-av" src={LINKA_IMG} alt="" />} title="Pan Linka" eyebrow={<>AI rádce <Brand /></>} onClose={nav.pop}
   actions={<button className="ib" title="Nová konverzace" aria-label="Nová konverzace" onClick={() => AI.reset()}><Ic n="fa-rotate-left" /></button>} />
  {ready === null ? <Spinner label="Připojuji pana Linku…" /> : <>
   {empty ? <div className="lk-hello">
    <span ref={mascot} className="lk-big lk-face" role="img" aria-label="Pan Linka"><img src={LINKA_IMG} alt="" /></span>
    <TextType as="h2" className="lk-hi" text={['Dobrý den, jsem pan Linka!']} loop={false} typingSpeed={50} showCursor cursorCharacter="▍" />
    <p>Poradím se spojením, zpožděním, cestou pěšky na zastávku, počasím i jízdným – kdekoli v Česku.</p>
    <p className="mut">Vidím jízdní řády celé ČR, živé polohy vozidel, vaše Moje místa a počasí. Časy vždy ověřte v odjezdech.</p>
    {!ready ? <div className="card lk-off"><p><Ic n="fa-plug-circle-xmark" /> Pan Linka se teď nemůže připojit. Zkuste to prosím za chvíli.</p><button className="btn sm" onClick={() => { setReady(null); setTries(x => x + 1); }}><Ic n="fa-rotate" /> Zkusit znovu</button></div>
     : <div className="lk-sug">{NAVRHY.map(s => <button key={s} className="chip" onClick={() => send(s)}>{s}</button>)}</div>}
   </div> : <div className="lk-log" ref={logRef}>
    {AI.log.map((x, i) => x.r === 'u' ? <div key={i} className="msg u"><div className="bb">{x.t}</div></div>
     : x.r === 'err' ? <div key={i} className="msg a"><span className="av lk-face"><img src={LINKA_IMG} alt="" /></span><div className="bb err">{x.t}</div></div>
     : <div key={i} className="msg a"><span className="av lk-face"><img src={LINKA_IMG} alt="" /></span><div className="bb">
      {x.t ? <div className="md" dangerouslySetInnerHTML={{__html: AI.md(x.t)}} /> : null}
      {x.st ? <div className="st-l"><span className="spin" />{x.st}</div> : null}
      {x.err ? <div className="err">{x.err}</div> : null}
      {!x.st && x.act && x.act.length ? <Acts acts={x.act} /> : null}
      {x.src && x.src.length ? <div className="srcs"><small>Zdroje</small>{x.src.slice(0, 6).map((s, k) => <a key={k} href={s.url} target="_blank" rel="noopener">{s.title.slice(0, 60)}</a>)}</div> : null}
     </div></div>)}
   </div>}
   <div className="lk-bar">
    <textarea ref={inp} rows={1} value={text} placeholder="Zeptejte se pana Linky…" onFocus={() => { if (matchMedia('(pointer: coarse)').matches) document.body.classList.add('kb'); }} onBlur={() => document.body.classList.remove('kb')} onChange={e => { setText(e.target.value); e.target.style.height = 'auto'; e.target.style.height = Math.min(140, e.target.scrollHeight) + 'px'; }} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} enterKeyHint="send" />
    <button className={'sendb' + (AI.busy ? ' busy' : '')} onClick={() => AI.busy ? AI.stop() : send()} aria-label={AI.busy ? 'Zastavit' : 'Odeslat'}><Ic n={AI.busy ? 'fa-stop' : 'fa-arrow-up'} /></button>
   </div>
   <div className="lk-foot">{AI.status && AI.status.engine === 'claude' ? 'Pan Linka používá model Claude od Anthropicu' : 'Pan Linka běží na Cloudflare Workers AI'} · odpovědi ověřte v odjezdech</div>
  </>}
 </div>;
}
