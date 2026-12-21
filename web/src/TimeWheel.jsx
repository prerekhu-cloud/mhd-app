/* výběr času jako v OpavaGO: tři kolečka (den, hodina, minuta) se zaskakováním (scroll-snap) */
import React, {useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {MG, D, C} from './core.js';
import {Ic, Sheet, Chip} from './ui.jsx';

const IT = 40; /* výška jedné položky v px (stejná jako v CSS) */
const DOW = ['ne', 'po', 'út', 'st', 'čt', 'pá', 'so'];

function WheelCol({items, value, onChange, cls, label}) {
 const ref = useRef(null), tm = useRef(0), idx = items.findIndex(x => x[0] === value);
 useLayoutEffect(() => {
  const el = ref.current; if (!el || idx < 0) return;
  if (Math.abs(el.scrollTop - idx * IT) > IT / 2) el.scrollTop = idx * IT;
 }, [idx, items.length]);
 const settle = () => {
  clearTimeout(tm.current);
  tm.current = setTimeout(() => {
   const el = ref.current; if (!el) return;
   const i = Math.max(0, Math.min(items.length - 1, Math.round(el.scrollTop / IT)));
   if (items[i] && items[i][0] !== value) onChange(items[i][0]);
  }, 80);
 };
 return <div className={'wh-col' + (cls ? ' ' + cls : '')} ref={ref} onScroll={settle} data-lenis-prevent role="listbox" aria-label={label} tabIndex={0}
  onKeyDown={e => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const i = Math.max(0, Math.min(items.length - 1, idx + (e.key === 'ArrowDown' ? 1 : -1))); onChange(items[i][0]); } }}>
  <div className="wh-pas">{items.map(([k, l], i) => <div key={k} role="option" aria-selected={k === value} className={'wh-it' + (k === value ? ' on' : '')} onClick={() => { const el = ref.current; if (el) el.scrollTo({top: i * IT, behavior: 'smooth'}); onChange(k); }}>{l}</div>)}</div>
 </div>;
}

/* when = {ymd, t} nebo null (= teď); onSet(when|null) */
export function TimeSheet({open, onClose, when, onSet, title, action}) {
 const now = C.clk();
 const days = useMemo(() => {
  const last = D.core ? MG.ymdAdd(D.core.d0, D.core.nd - 1) : MG.ymdAdd(now.ymd, 30), out = [];
  for (let i = 0; i < 60; i++) {
   const y = MG.ymdAdd(now.ymd, i); if (y > last) break;
   const dt = new Date(y + 'T12:00:00Z');
   out.push([y, i === 0 ? 'Dnes' : i === 1 ? 'Zítra' : MG.lang && MG.lang !== 'cs' ? MG.dayFmt(y, {weekday: 'short', day: 'numeric', month: 'numeric'}) : DOW[dt.getUTCDay()] + ' ' + dt.getUTCDate() + '. ' + (dt.getUTCMonth() + 1) + '.']);
  }
  return out.length ? out : [[now.ymd, 'Dnes']];
 }, [open, now.ymd]);
 const hours = useMemo(() => Array.from({length: 24}, (_, i) => [i, String(i)]), []);
 const mins = useMemo(() => Array.from({length: 60}, (_, i) => [i, MG.pad(i)]), []);
 const init = () => { const t = when ? when.t : Math.ceil(C.clk().m); return {d: when ? when.ymd : C.clk().ymd, h: Math.floor(t / 60) % 24, m: Math.floor(t % 60)}; };
 const [v, setV] = useState(init);
 useEffect(() => { if (open) setV(init()); }, [open]);
 const quick = add => { const n = C.clk(), t = Math.ceil(n.m) + add; setV({d: t >= 1440 ? MG.ymdAdd(n.ymd, 1) : n.ymd, h: Math.floor(t / 60) % 24, m: t % 60}); };
 const dl = (days.find(x => x[0] === v.d) || [0, ''])[1];
 return <Sheet open={open} onClose={onClose} title={title || 'Čas odjezdu'}>
  <div className="tp-quick">{[['Teď', null], ['+15 min', 15], ['+30 min', 30], ['+1 h', 60], ['+2 h', 120]].map(([l, add]) => <Chip key={l} onClick={() => { if (add == null) { onSet(null); onClose(); return; } quick(add); }}>{l}</Chip>)}</div>
  <div className="wheel">
   <div className="wheel-sel" />
   <WheelCol cls="day" label="Den" items={days} value={v.d} onChange={d => setV(x => ({...x, d}))} />
   <WheelCol label="Hodina" items={hours} value={v.h} onChange={h => setV(x => ({...x, h}))} />
   <WheelCol label="Minuta" items={mins} value={v.m} onChange={m => setV(x => ({...x, m}))} />
  </div>
  <div className="tp-sum">{dl} v <b>{v.h}:{MG.pad(v.m)}</b></div>
  <button className="btn pink wide" onClick={() => { onSet({ymd: v.d, t: v.h * 60 + v.m}); onClose(); }}><Ic n="fa-check" /> {action || 'Hledat od tohoto času'}</button>
 </Sheet>;
}
