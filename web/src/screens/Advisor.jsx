/* Rádce Linka – AI rádce jako Pávek v OpavaGO (vlastní maskot), nad jízdními řády, živými daty, počasím a jízdným */
import React, {useEffect, useRef, useState} from 'react';
import {gsap} from 'gsap';
import {MG, AI} from '../core.js';
import {Ic, PageHead, Spinner} from '../ui.jsx';
import {useNav} from '../App.jsx';
import {LINKA_SVG} from './Home.jsx';
import TextType from '../bits/TextType.jsx';

const NAVRHY = ['Jak se dostanu domů?', 'Co mi jede z nejbližší zastávky?', 'Stihnu přestup, když má spoj zpoždění?', 'Budu dnes potřebovat deštník?', 'Kolik stojí jízdenka a kde ji koupím?'];

function Setup({onDone}) {
 const st = AI.status || {}, c = AI.cfg;
 const [mode, setMode] = useState(c.mode || (st.enabled ? 'worker' : 'key')), [key, setKey] = useState(c.key || ''), [code, setCode] = useState(c.code || ''), [model, setModel] = useState(c.model || 'claude-opus-5-5'), [web, setWeb] = useState(c.web !== false);
 const open = st.enabled && st.open;
 const save = () => {
  if (mode === 'key' && !/^sk-ant-/.test(key.trim())) return alert('Zadej platný API klíč (začíná sk-ant-)');
  if (mode === 'worker' && !open && !code.trim()) return alert(st.enabled ? 'Zadej přístupový kód' : 'Rádce na workeru zatím není zapnutý');
  Object.assign(AI.cfg, {mode, key: mode === 'key' ? key.trim() : AI.cfg.key, code: mode === 'worker' ? code.trim() : AI.cfg.code, model, web}); AI.noWeb = false; AI.saveCfg(); onDone();
 };
 return <div className="card setup">
  <h2 className="card-t">Zapnout rádce</h2>
  <p className="mut">Linka používá model Claude od společnosti Anthropic a odpovídá ze stejných jízdních řádů a živých dat jako aplikace.</p>
  <div className="seg2">{[['worker', 'Přes worker mhdGO'], ['key', 'Vlastní API klíč']].map(([k, l]) => <button key={k} className={mode === k ? 'on' : ''} onClick={() => setMode(k)}>{l}</button>)}</div>
  {mode === 'worker' ? <div>{open ? <p className="ok-t"><Ic n="fa-circle-check" /> Rádce je na workeru zapnutý pro všechny – nic zadávat nemusíš.</p> : st.enabled ? <><p className="mut">Zadej přístupový kód od správce aplikace.</p><input className="inp" type="password" value={code} onChange={e => setCode(e.target.value)} placeholder="Přístupový kód" /></> : <p className="mut">Worker rádce zatím nemá – zapne se tajemstvím ANTHROPIC_API_KEY ve workeru (návod v README). Do té doby můžeš použít vlastní klíč.</p>}</div>
   : <div><p className="mut">Klíč z console.anthropic.com se uloží jen v tomto zařízení. Útratu platíš ty – nastav si limit.</p><input className="inp" type="password" value={key} onChange={e => setKey(e.target.value)} placeholder="sk-ant-…" /></div>}
  <div className="lab">Model</div>
  <div className="models">{(AI.MODELS || []).map(m => <label key={m[0]} className={'mopt' + (model === m[0] ? ' on' : '')}><input type="radio" checked={model === m[0]} onChange={() => setModel(m[0])} /><span><b>{m[1]}</b><small>{m[2]}</small></span></label>)}</div>
  <label className="tog"><input type="checkbox" checked={web} onChange={e => setWeb(e.target.checked)} /><span>Hledat ceny jízdenek na oficiálních webech dopravců</span></label>
  <button className="btn pink wide" onClick={save}><Ic n="fa-check" /> Uložit a začít</button>
 </div>;
}

export default function Advisor({q}) {
 const nav = useNav();
 const [, force] = useState(0), [ready, setReady] = useState(null), [setup, setSetup] = useState(false), [text, setText] = useState(q || '');
 const logRef = useRef(null), mascot = useRef(null), inp = useRef(null);
 useEffect(() => { AI.onChange = () => force(x => x + 1); return () => { AI.onChange = null; }; }, []);
 useEffect(() => { (async () => { await AI.workerStatus(); setReady(AI.ready()); })(); }, [setup]);
 useEffect(() => { if (mascot.current) gsap.fromTo(mascot.current, {y: 18, scale: .9, opacity: 0}, {y: 0, scale: 1, opacity: 1, duration: .8, ease: 'back.out(1.6)', onComplete: () => gsap.to(mascot.current, {y: -8, duration: 1.8, ease: 'sine.inOut', yoyo: true, repeat: -1})}); }, [ready, AI.log.length === 0]);
 useEffect(() => { if (AI.log.length && logRef.current) window.scrollTo({top: document.body.scrollHeight, behavior: 'smooth'}); }, [AI.log.length, AI.log.length && AI.log[AI.log.length - 1].t]);
 const send = (t) => { t = (t || text).trim(); if (!t) return; if (AI.busy) return; setText(''); AI.send(t); };
 const empty = !AI.log.length;
 return <div className="page advisor">
  <PageHead icon={<img className="lk-av" src={LINKA_SVG} alt="" />} title="Linka" eyebrow="AI rádce mhdGO" onClose={nav.pop}
   actions={<><button className="ib" title="Nová konverzace" aria-label="Nová konverzace" onClick={() => AI.reset()}><Ic n="fa-rotate-left" /></button><button className="ib" title="Nastavení rádce" aria-label="Nastavení rádce" onClick={() => setSetup(s => !s)}><Ic n="fa-gear" /></button></>} />
  {ready === null ? <Spinner label="Připojuji rádce…" /> : (setup || !ready) ? <Setup onDone={() => { setSetup(false); setReady(AI.ready()); }} /> : <>
   {empty ? <div className="lk-hello">
    <img ref={mascot} className="lk-big" src={LINKA_SVG} alt="Maskot Linka" />
    <TextType as="h2" className="lk-hi" text={['Ahoj, já jsem Linka!']} loop={false} typingSpeed={55} showCursor cursorCharacter="▍" />
    <p>Poradím se spojením, zpožděním, cestou pěšky na zastávku, počasím i jízdným – kdekoli v Česku.</p>
    <p className="mut">Vidím jízdní řády celé ČR, živé polohy vozidel, tvá Moje místa a počasí. Časy vždy ověř v odjezdech.</p>
    <div className="lk-sug">{NAVRHY.map(s => <button key={s} className="chip" onClick={() => send(s)}>{s}</button>)}</div>
   </div> : <div className="lk-log" ref={logRef}>
    {AI.log.map((x, i) => x.r === 'u' ? <div key={i} className="msg u"><div className="bb">{x.t}</div></div>
     : x.r === 'err' ? <div key={i} className="msg a"><div className="bb err">{x.t}</div></div>
     : <div key={i} className="msg a"><img className="av" src={LINKA_SVG} alt="" /><div className="bb">
      {x.t ? <div className="md" dangerouslySetInnerHTML={{__html: AI.md(x.t)}} /> : null}
      {x.st ? <div className="st-l"><span className="spin" />{x.st}</div> : null}
      {x.err ? <div className="err">{x.err}</div> : null}
      {x.src && x.src.length ? <div className="srcs"><small>Zdroje</small>{x.src.slice(0, 6).map((s, k) => <a key={k} href={s.url} target="_blank" rel="noopener">{s.title.slice(0, 60)}</a>)}</div> : null}
     </div></div>)}
   </div>}
   <div className="lk-bar">
    <textarea ref={inp} rows={1} value={text} placeholder="Zeptej se Linky…" onChange={e => { setText(e.target.value); e.target.style.height = 'auto'; e.target.style.height = Math.min(140, e.target.scrollHeight) + 'px'; }} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} enterKeyHint="send" />
    <button className={'sendb' + (AI.busy ? ' busy' : '')} onClick={() => AI.busy ? AI.stop() : send()} aria-label={AI.busy ? 'Zastavit' : 'Odeslat'}><Ic n={AI.busy ? 'fa-stop' : 'fa-arrow-up'} /></button>
   </div>
   <div className="lk-foot">{((AI.MODELS || []).find(m => m[0] === AI.cfg.model) || ['', 'Claude'])[1]} · {AI.cfg.mode === 'key' ? 'vlastní klíč' : 'přes worker mhdGO'}</div>
  </>}
 </div>;
}
