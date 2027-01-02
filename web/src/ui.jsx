/* mhdGO 2 – drobné společné komponenty */
import {brandA} from './i18n.js';
import React, {useEffect, useRef, useState, useLayoutEffect} from 'react';
import {createPortal} from 'react-dom';
import {gsap} from 'gsap';
import {D, MG, C, LV, lineLabel, KIND_IC} from './core.js';
import {useMGEvent} from './hooks.js';

export const Ic = ({n, s, className, style}) => <i className={'fa-' + (s || 'solid') + ' ' + n + (className ? ' ' + className : '')} style={style} aria-hidden="true" />;

/* ikony druhů dopravy (jako v OpavaGO); trolejbus vlastní – Font Awesome ho nemá */
const MODE_FA = {metro: 'fa-train-subway', tram: 'fa-train-tram', mhd: 'fa-bus', regio: 'fa-bus-simple', mezi: 'fa-bus-simple', vlak: 'fa-train', lan: 'fa-cable-car', lod: 'fa-ferry'};
import {VehIc, vehKind} from './veh.jsx';
export const TrolIc = () => <svg className="mic" viewBox="0 0 24 24" aria-hidden="true"><path d="M9.2 7.2 13.6 1.8M12.6 7.2 17 1.8" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /><path fillRule="evenodd" d="M6.5 7.5h11A2.5 2.5 0 0 1 20 10v7a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17v-7a2.5 2.5 0 0 1 2.5-2.5Zm-.3 2.3v3.6h11.6V9.8ZM7.3 15a1 1 0 1 0 0 2 1 1 0 0 0 0-2Zm9.4 0a1 1 0 1 0 0 2 1 1 0 0 0 0-2Z" /><rect x="6" y="18" width="3" height="3" rx="1" /><rect x="15" y="18" width="3" height="3" rx="1" /></svg>;
export const ModeIc = ({k}) => vehKind(k) ? <VehIc k={k} className="mic" /> : <Ic n={MODE_FA[k] || 'fa-bus'} />;
/* samostatná ikona vozidla vedle čísla linky (jednou barvou, jako na předloze) */
export const VehBadgeIc = ({k, size}) => vehKind(k) ? <span className={'vic' + (size ? ' ' + size : '')}><VehIc k={k} /></span> : <span className={'vic fa' + (size ? ' ' + size : '')}><Ic n={MODE_FA[k] || 'fa-bus'} /></span>;

/* informace schovaná pod „i“ – text se ukáže až po klepnutí */
export function Info({children, label, className}) {
 const [on, setOn] = useState(false);
 return <div className={'info' + (on ? ' on' : '') + (className ? ' ' + className : '')}>
  <button type="button" className={'mc-i' + (on ? ' on' : '')} onClick={e => { e.stopPropagation(); setOn(v => !v); }} aria-expanded={on} aria-label={label || 'Informace'} title={label || 'Informace'}><Ic n="fa-info" /></button>
  {on ? <div className="info-tx">{children}</div> : null}
 </div>;
}

/* odznak linky v barvě linky */
export function LineBadge({L, p, j, big, onClick, icon, bare}) {   /* bare: bez ikonky v odznaku (vedle je velká ikona vozidla) */
 if (!L) return null;
 const train = L.k === 'vlak';
 return <span className={'ln' + (big ? ' big' : '') + (train ? ' train' : '') + (icon ? ' wi' : '')} style={{'--lc': L.c, '--lt': L.tc}} onClick={onClick}>
  {bare ? null : icon ? <ModeIc k={L.k} /> : train ? <Ic n="fa-train" /> : L.k === 'lan' ? <Ic n="fa-cable-car" /> : L.k === 'lod' ? <Ic n="fa-ferry" /> : null}{lineLabel(L, p, j)}
 </span>;
}

/* zpoždění: hlášené, odhad („asi“), živě bez údaje, nebo „plán“ */
/* nástupiště vlaku: podle jízdního řádu, v den jízdy podle nádražních tabulí (i se změnou) */
export function Plat({p, j, day, k}) {
 useMGEvent('plat');
 const train = !!(p && p.n && p.n[j] && (D.ln.get(p.l) || {}).k === 'vlak'), near = train && Math.abs(D.dayIdx() - day) <= 1;
 React.useEffect(() => { if (!near) return; D.livePlat(); const t = setInterval(() => { if (!document.hidden) D.livePlat(); }, 65000); return () => clearInterval(t); }, [near]);
 const v = train ? D.plat(p, j, day, k) : null; if (!v) return null;
 return <span className={'plat' + (v.chg ? ' chg' : '')}>{v.chg ? MG.tf('změna nástupiště') + ': ' : ''}{D.platText(v)}</span>;
}
export function DelayPill({x, plan}) {
 if (!x) return plan ? <span className="dp plan" title="Bez živých dat – podle jízdního řádu">plán</span> : null;
 if (x.d == null) return <span className="dp live" title="vozidlo je na trase, zpoždění zdroj nehlásí"><Ic n="fa-tower-broadcast" /> živě</span>;
 const d = x.d, t = x.est ? 'asi ' : '';
 const title = x.est ? 'odhad podle polohy vozidla' : 'hlášené zpoždění' + (x.v && x.v.src ? ' (' + x.v.src + ')' : '');
 if (d < -1.5) return <span className="dp ok" title={title}>{t}{Math.round(d)} min</span>;
 if (d <= .5) return <span className="dp ok" title={title}>{t}včas</span>;
 return <span className={'dp ' + (d <= 3 ? 'mid' : 'bad')} title={title}>{t}+{Math.round(d)} min</span>;
}

/* záhlaví podstránky (jako v OpavaGO: nadpis, nad ním drobný štítek, vpravo akce a křížek) */
/* název aplikace ve stylu loga: tenké „mhd“, tučné „GO“ */
export const Brand = () => <span className="brandtx"><span className="bt-a">{brandA()}</span><span className="bt-b">GO</span></span>;
export function PageHead({eyebrow, title, icon, onClose, actions, sub}) {
 return <div className="phead">
  {icon ? <span className="phead-ic">{icon}</span> : null}
  <div className="phead-tx">{eyebrow ? <div className="eyebrow">{eyebrow}</div> : null}<h1>{title}</h1>{sub ? <div className="phead-sub">{sub}</div> : null}</div>
  <div className="phead-act">{actions}{onClose ? <button className="ib" onClick={onClose} aria-label="Zavřít" title="Zavřít"><Ic n="fa-xmark" /></button> : null}</div>
 </div>;
}

/* přepínač (Spojení / Zastávky, Oblíbené / V okolí) s animovaným podkladem */
export function Seg({items, value, onChange, className}) {
 const ref = useRef(null), pill = useRef(null);
 useEffect(() => {
  const el = ref.current; if (!el) return;
  const b = el.querySelector('[data-on="1"]'); if (!b || !pill.current) return;
  gsap.to(pill.current, {x: b.offsetLeft - 4, width: b.offsetWidth, duration: .38, ease: 'power3.out'});
 }, [value, items.length]);
 return <div className={'seg ' + (className || '')} ref={ref} role="tablist">
  <span className="seg-pill" ref={pill} />
  {items.map(([k, label, ic]) => <button key={k} role="tab" aria-selected={value === k} data-on={value === k ? '1' : '0'} className={value === k ? 'on' : ''} onClick={() => onChange(k)}>{ic ? <Ic n={ic} /> : null}{label}</button>)}
 </div>;
}

export function Chip({on, children, onClick, icon, className}) {
 return <button className={'chip' + (on ? ' on' : '') + (className ? ' ' + className : '')} onClick={onClick}>{icon ? <Ic n={icon} /> : null}{children}</button>;
}

export function Empty({icon, title, children, action}) {
 return <div className="empty"><Ic n={icon || 'fa-circle-info'} /><b>{title}</b>{children ? <p>{children}</p> : null}{action}</div>;
}

export const Spinner = ({label}) => <div className="spin-row"><span className="spin" />{label ? <span>{label}</span> : null}</div>;

/* spodní list (výběr času, uložení místa) */
export function Sheet({open, onClose, title, children}) {
 const ref = useRef(null);
 useEffect(() => { if (open && ref.current) gsap.fromTo(ref.current, {y: 60, opacity: 0}, {y: 0, opacity: 1, duration: .35, ease: 'power3.out'}); }, [open]);
 useEffect(() => { if (!open) return; const k = e => e.key === 'Escape' && onClose(); addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [open]);
 if (!open) return null;
 /* přímo do <body>: rodič s backdrop-filter by jinak „zachytil“ position: fixed */
 return createPortal(<div className="sheet-bg" onClick={e => { e.stopPropagation(); if (e.target === e.currentTarget) onClose(); }}>
  <div className="sheet" ref={ref} role="dialog" aria-modal="true" data-lenis-prevent>
   <div className="sheet-h"><b>{title}</b><button className="ib" onClick={onClose} aria-label="Zavřít"><Ic n="fa-xmark" /></button></div>
   {children}
  </div>
 </div>, document.body);
}

/* stav živých dat (zelená tečka) */
export function LiveDot() {
 useMGEvent('live');
 const ok = LV.st.sz === 'ok' || LV.st.worker === 'ok' || LV.st.jmk === 'ok' || LV.st.odis === 'ok';
 /* jen modrá tečka; význam se ukáže po klepnutí */
 const [open, setOpen] = useState(false);
 useEffect(() => { if (!open) return; const t = setTimeout(() => setOpen(false), 3800); const c = () => setOpen(false); document.addEventListener('pointerdown', c); return () => { clearTimeout(t); document.removeEventListener('pointerdown', c); }; }, [open]);
 const txt = !LV.on ? 'Jen jízdní řád – živé polohy jsou vypnuté' : ok ? 'Živě – polohy vozidel a zpoždění v reálném čase' : 'Připojuji živá data…';
 return <span className="ld-wrap"><button type="button" className={'livedot' + (!LV.on ? ' off' : ok ? ' ok' : '')} aria-label={txt} aria-expanded={open} onPointerDown={e => e.stopPropagation()} onClick={() => setOpen(v => !v)}><i /></button>
  {open ? <span className="ld-tip" role="status"><b>{!LV.on ? 'JŘ' : 'Živě'}</b> {txt.replace(/^Živě – /, '')}</span> : null}</span>;
}

/* text, který se nevejde, plynule projíždí ve smyčce (běžící text); když se vejde, stojí.
   Obsah je dvakrát za sebou, takže smyčka nemá skok; na začátku každého kola chvilku postojí */
export function Marquee({children, className}) {
 const box = useRef(null), one = useRef(null), [w, setW] = useState(0);
 useLayoutEffect(() => {
  const b = box.current, o = one.current; if (!b || !o) return;
  const check = () => { const over = o.scrollWidth > b.clientWidth + 1; const nw = over ? o.scrollWidth + 36 : 0; setW(x => x === nw ? x : nw); };
  check(); if (typeof ResizeObserver === 'undefined') return;
  const ro = new ResizeObserver(check); ro.observe(b); return () => ro.disconnect();
 });
 return <span ref={box} className={'mq' + (w ? ' on' : '') + (className ? ' ' + className : '')} style={w ? {'--mqw': w + 'px', '--mqd': (w / 28 + 2.4).toFixed(1) + 's'} : null}>
  <span className="mq-t"><span ref={one} className="mq-1">{children}</span>{w ? <span className="mq-1 mq-2" aria-hidden="true">{children}</span> : null}</span>
 </span>;
}

/* „za 3 min“ / „teď“ / čas */
export const until = (t, nowM) => { const x = Math.round(t - nowM); return x <= 0 ? 'teď' : x < 60 ? x + ' min' : MG.hm2(t); };

/* stagger animace seznamu při prvním vykreslení (GSAP) */
export function useStagger(ref, deps, sel) {
 useEffect(() => {
  const el = ref.current; if (!el || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const items = el.querySelectorAll(sel || ':scope > *'); if (!items.length) return;
  const tw = gsap.fromTo(items, {y: 18, opacity: 0}, {y: 0, opacity: 1, duration: .5, ease: 'power3.out', stagger: .045, clearProps: 'transform,opacity'});
  return () => tw.kill();
 }, deps);
}
/* plynulé posunutí na prvek (přes Lenis, pod horní lištu) */
export const scrollToEl = (el, off) => {
 if (!el) return; const o = off != null ? off : -76, l = MG.app && MG.app.lenis;
 /* rozměry stránky se mohly právě změnit (odemčení po výsledcích hledání) – Lenis je jinak zná až se zpožděním */
 if (l) { try { l.resize(); } catch (_) {} l.scrollTo(el, {offset: o, duration: .8}); } else scrollTo({top: el.getBoundingClientRect().top + scrollY + o, behavior: 'smooth'});
};
export {KIND_IC};
