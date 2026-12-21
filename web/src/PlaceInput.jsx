/* našeptávač míst jako v OpavaGO: moje poloha, Moje místa, zastávky celé ČR s linkami, adresy (Photon).
   Návrhy jsou seřazené i podle vzdálenosti od druhého konce cesty (near), jinak od polohy uživatele,
   a v prázdném poli nabízí zastávky poblíž. */
import React, {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {D, C, MG, stIcon, geo} from './core.js';
import {Ic, LineBadge} from './ui.jsx';
import {useDebounced} from './hooks.js';
import {findTowns} from './towns.js';
import {t} from './i18n.js';
/* zobrazený název místa v poli: „Moje poloha“ v jazyce aplikace */
const nmOf = v => v ? (v.kind === 'me' || v.name === 'Moje poloha' ? t('Moje poloha') : v.name) : '';
const meHit = f => 'moje poloha'.startsWith(f) || MG.fold(t('Moje poloha')).startsWith(f);

const refOf = (opt) => opt.near && isFinite(opt.near.lat) ? opt.near : geo.me;
export async function suggestPlaces(q, opt) {
 opt = opt || {}; const out = [], f = MG.fold(q), F = C.favs(), ref = refOf(opt);
 const dd = r => ref && isFinite(r.lat) ? MG.dist(ref.lat, ref.lon, r.lat, r.lon) : null;
 if (!f) {
  if (opt.me) out.push({kind: 'me', name: 'Moje poloha', sub: geo.me ? 'aktuální poloha' : 'zjistit polohu'});
  for (const x of F) out.push({kind: 'fav', icon: x.icon, name: x.label, sub: x.name, lat: x.lat, lon: x.lon, st: x.st});
  if (ref) for (const [d, s] of await C.nearestStops(ref.lat, ref.lon, 4, 1200)) out.push({kind: 'stop', name: s.name, sub: 'poblíž', lat: s.lat, lon: s.lon, st: s.g, ok: s.ok, m: s.m, d});
  return out;
 }
 if (opt.me && meHit(f)) out.push({kind: 'me', name: 'Moje poloha', sub: 'aktuální poloha'});
 for (const x of F) if (MG.fold(x.label + ' ' + x.name).includes(f)) out.push({kind: 'fav', icon: x.icon, name: x.label, sub: x.name, lat: x.lat, lon: x.lon, st: x.st});
 /* obec nebo část obce nahoru (víc zastávek = větší výběr spojení), když název obce sedí na začátek dotazu */
 if (f.length >= 3 && !/\d/.test(f) && !opt.noTowns) {
  const words = f.replace(/,/g, ' ').split(/\s+/).filter(Boolean);
  for (const t of (await findTowns(q, 6, ref)).filter(t => t.n >= 2 && (t.f.startsWith(f.replace(/,.*$/, '').trim()) || (t.kind === 'part' && words.every(w => (t.f + ' ' + t.ft).includes(w))))).slice(0, 2))
   out.push(townItem(t));
 }
 for (const s of await C.findStops(q, 7, ref || undefined)) out.push({kind: 'stop', name: s.name, sub: D.okresy[s.ok] ? MG.tf('okres {0}', D.okresy[s.ok].name) : '', lat: s.lat, lon: s.lon, st: s.g, ok: s.ok, m: s.m, d: dd(s)});
 return out;
}
/* obec / část obce jako místo: cesta vede z (do) kterékoli její zastávky */
const townItem = t => ({kind: t.kind, name: t.kind === 'part' ? t.town + ', ' + t.name : t.name, town: t.kind === 'part' ? t.town : t.name, part: t.kind === 'part' ? t.name : '', lat: t.lat, lon: t.lon, ok: t.ok,
 sub: (t.kind === 'part' ? MG.tf('část obce {0}', t.town) : MG.tf('obec') + (D.okresy[t.ok] ? ', ' + MG.tf('okres {0}', D.okresy[t.ok].name) : '')) + ' · ' + t.n + ' ' + MG.tf(t.n < 5 ? 'zastávky' : 'zastávek')});
/* obce a části obcí (počasí) */
export async function suggestTowns(q, opt) {
 opt = opt || {}; const out = [], ref = refOf(opt);
 if (opt.me && (!q || meHit(MG.fold(q)))) out.push({kind: 'me', name: 'Moje poloha', sub: geo.me ? 'aktuální poloha' : 'zjistit polohu'});
 if (!q) return out;
 for (const t of await findTowns(q, 8, ref)) out.push({kind: t.kind, name: t.name, town: t.kind === 'part' ? t.town : t.name, sub: t.kind === 'part' ? MG.tf('část obce {0}', t.town) : D.okresy[t.ok] ? MG.tf('okres {0}', D.okresy[t.ok].name) : MG.tf('obec'), lat: t.lat, lon: t.lon});
 return out;
}
/* obce kdekoli v Evropě (počasí): města, vesnice a jejich části z Photonu (při psaní), po potvrzení i z Nominatimu.
   Obce z místního seznamu ČR zůstávají nahoře a neopakují se */
export async function suggestWorldTowns(q, have, opt) {
 const ref = refOf(opt || {}), live = !(opt && opt.submit);
 const r = await C.geocode(q, 8, ref || undefined, live).catch(() => []);
 if (r.failed) return r;
 const seen = new Set((have || []).filter(x => x.lat != null).map(x => MG.fold(x.town || x.name) + '|' + Math.round(x.lat * 20) + '|' + Math.round(x.lon * 20))), out = [];
 for (const x of r) {
  if (live && x.what !== 'obec' && x.what !== 'část obce') continue;
  const k = MG.fold(x.name) + '|' + Math.round(x.lat * 20) + '|' + Math.round(x.lon * 20);
  if (seen.has(k)) continue; seen.add(k);
  out.push({kind: x.what === 'část obce' ? 'part' : 'town', world: 1, name: x.name, town: x.name, part: '', sub: x.sub || '', lat: x.lat, lon: x.lon});
 }
 return out.slice(0, 6);
}
const lg = d => d == null ? 0 : Math.log10(1 + d / 1500);
/* instituce a ulice z místního rejstříku (data/mista, z OSM po okresech) – hned, bez čekání na internet */
export function localAddr(q, opt) {
 const ref = refOf(opt || {});
 return C.localPlaces(q, 8, ref || undefined).catch(() => []);
}
/* adresy, ulice a místa (školy, úřady, fakulty, koleje, parky…) z internetu (Photon, záloha Esri); bližší k druhému konci cesty dopředu */
export async function suggestAddr(q, opt) {
 const ref = refOf(opt || {}), live = !!(opt && opt.live);
 const r0 = await C.geocode(q, 6, ref || undefined, live);
 if (r0.failed) return r0;
 const all = [], seen = new Set();
 [r0].forEach(r => r.forEach((x, i) => {
  const k = MG.fold(x.name) + '|' + Math.round(x.lat * 400) + '|' + Math.round(x.lon * 250);
  if (seen.has(k)) return; seen.add(k);
  all.push({...x, rk: i, d: ref ? MG.dist(ref.lat, ref.lon, x.lat, x.lon) : null});
 }));
 /* s číslem domu chce uživatel adresu, ne firmu v tom domě; „Krnovská 77“ u ulice obvykle znamená číslo orientační
    (2853/77, to na modré cedulce), méně často popisné (77/99) */
 const num = /\d/.test(q), hn = ((q.match(/(\d+\s*[a-z]?)\s*(?:,|$)/i) || q.match(/\b(\d+[a-z]?)\b/i) || [])[1] || '').replace(/\s+/g, '').toLowerCase();
 const numBonus = x => { if (!hn) return 0; const m = /(\d+[a-z]?)(?:\/(\d+[a-z]?))?\s*$/i.exec(x.name || ''); if (!m) return 0; const cp = m[1].toLowerCase(), co = (m[2] || '').toLowerCase();
  return co ? (co === hn ? .8 : cp === hn ? .2 : 0) : cp === hn ? .8 : 0; };
 return all.map(x => [x.rk * .3 + lg(x.d) - (num && x.what === 'adresa' ? .5 : 0) - numBonus(x), x]).sort((a, b) => a[0] - b[0]).slice(0, 6).map(x => x[1]);
}
/* zastávky a adresy dohromady podle shody a vzdálenosti; obce, Moje poloha a Moje místa zůstávají nahoře.
   Adresy, které už v seznamu jsou (místní rejstřík), se spojí s novými (z internetu) bez dvojic */
function mergeAddr(items, ad, addrFirst) {
 const rest = items.filter(x => x.kind !== 'addr'), head = rest.filter(x => x.kind !== 'stop'), stops = rest.filter(x => x.kind === 'stop');
 const adr = [];
 for (const x of items.filter(x => x.kind === 'addr').concat(ad)) {
  const f = MG.fold(x.name);
  if (adr.some(y => MG.fold(y.name) === f && y.what === x.what && MG.dist(x.lat, x.lon, y.lat, y.lon) < 400)) continue;
  adr.push(x);
 }
 /* s číslem domu: adresy s číslem (z internetu) před ulicemi a institucemi */
 if (addrFirst) { adr.sort((a, b) => (b.what === 'adresa') - (a.what === 'adresa')); return head.concat(adr, stops).slice(0, 14); }
 const mix = stops.map((x, i) => [i * .25 + lg(x.d) - .15, x]).concat(adr.map((x, i) => [x.local && x.sc != null ? x.sc / .8 - .9 : i * .3 + lg(x.d), x]));   /* místní rejstřík má vlastní pořadí (shoda + vzdálenost) */
 return head.concat(mix.sort((a, b) => a[0] - b[0]).map(x => x[1])).slice(0, 14);
}

/* nabídka se vejde do viditelné části obrazovky (nad klávesnici a spodní lištu) a posouvá se sama –
   na úvodní obrazovce se stránka neposouvá, takže by jinak část návrhů nešla vidět */
export function useFitBelow(dep) {
 const ref = useRef(null);
 useLayoutEffect(() => {
  const el = ref.current; if (!el) return;
  const vv = window.visualViewport;
  const fit = () => {
   const top = el.getBoundingClientRect().top, nav = document.querySelector('.bnav');
   let bottom = vv ? vv.height + vv.offsetTop : innerHeight;
   if (nav && nav.offsetParent && getComputedStyle(nav).display !== 'none') bottom = Math.min(bottom, nav.getBoundingClientRect().top);
   el.style.maxHeight = Math.max(140, Math.round(bottom - top - 10)) + 'px';
  };
  fit();
  if (vv) { vv.addEventListener('resize', fit); vv.addEventListener('scroll', fit); }
  addEventListener('resize', fit);
  return () => { if (vv) { vv.removeEventListener('resize', fit); vv.removeEventListener('scroll', fit); } removeEventListener('resize', fit); };
 }, [dep]);
 return ref;
}
export function SugList({items, onPick, hi, foot}) {
 const ref = useFitBelow(items.length);
 return <div className="sug" ref={ref} data-lenis-prevent>
  {items.map((r, i) => {
   const ic = r.kind === 'me' ? 'fa-location-crosshairs' : r.kind === 'fav' ? (r.icon || 'fa-star') : r.kind === 'addr' ? (r.ic || 'fa-building') : r.kind === 'town' ? 'fa-city' : r.kind === 'part' ? 'fa-house-chimney' : stIcon(r.m);
   const lines = r.kind === 'stop' ? D.stLines(r.st).slice(0, 9) : [];
   return <button key={i} className={'sg' + (i === hi ? ' hi' : '')} onPointerDown={e => e.preventDefault()} onClick={() => onPick(r)}>
    <span className={'sg-ic ' + r.kind}><Ic n={ic} /></span>
    <span className="sg-tx"><b>{r.name}</b>{r.sub === 'poblíž' ? <small>zastávka poblíž</small> : null}{lines.length ? <span className="sg-ln">{lines.map(L => <LineBadge key={L.i} L={L} />)}{D.stLines(r.st).length > 9 ? <span className="ln more">+{D.stLines(r.st).length - 9}</span> : null}</span> : <small>{r.kind === 'addr' && r.what ? r.what + (r.sub ? ' · ' + r.sub : '') : r.sub || (r.kind === 'addr' ? 'adresa' : '')}</small>}</span>
    {r.d != null && r.kind !== 'fav' ? <span className="sg-d">{r.d < 950 ? Math.round(r.d / 10) * 10 + ' m' : r.d < 9500 ? (r.d / 1000).toFixed(1).replace('.', ',') + ' km' : Math.round(r.d / 1000) + ' km'}</span> : null}
   </button>;
  })}
  {foot ? <div className="sg-empty">{foot}</div> : null}
 </div>;
}

/* pole s našeptávačem; value = vybrané místo {name, lat, lon, st?} */
export default function PlaceInput({value, onPick, placeholder, icon, me, autoFocus, onClear, onEnterEmpty, className, near, towns, go}) {
 const [text, setText] = useState(nmOf(value));
 const [focus, setFocus] = useState(false);
 useEffect(() => () => document.body.classList.remove('kb'), []);   /* lišta zpět i když pole zmizí během psaní */
 const [items, setItems] = useState([]);
 const [hi, setHi] = useState(-1);
 const [ast, setAst] = useState('');                                 /* adresy: '' | 'load' | 'fail' */
 const q = useDebounced(text, 140), inp = useRef(null), seq = useRef(0), addrFor = useRef(''), sub = useRef(0), textNow = useRef(text);
 textNow.current = text;
 const focusNow = useRef(false); focusNow.current = focus;
 /* „Moje poloha“ se při psaní nepřepisuje novou polohou */
 useEffect(() => { if (focusNow.current && value && value.kind === 'me') return; setText(nmOf(value)); }, [value && value.name, value && value.lat]);
 /* po změně jazyka přepsat „Moje poloha“ v poli */
 useEffect(() => { const f = () => { if (!focusNow.current && value && value.kind === 'me') setText(nmOf(value)); }; window.addEventListener('mhdgo-lang', f); return () => window.removeEventListener('mhdgo-lang', f); }, [value]);
 useEffect(() => { if (autoFocus && inp.current) setTimeout(() => inp.current && inp.current.focus(), 250); }, [autoFocus]);
 useEffect(() => {
  if (!focus) return; const my = ++seq.current;
  const v = q.trim();
  if (towns) {
   const tq = value && v === nmOf(value) ? '' : v;
   suggestTowns(tq, {me, near}).then(async r => {
    if (my !== seq.current) return; setItems(r); setHi(-1);
    if (tq.length < 3) return;
    /* svět: až po chvilce klidu při psaní – šetří dotazy */
    await new Promise(res => setTimeout(res, 160)); if (my !== seq.current) return;
    setAst('load');
    const w = await suggestWorldTowns(tq, r, {near}); if (my !== seq.current) return;
    setAst(w.failed && !r.filter(x => x.kind !== 'me').length ? 'fail' : '');
    if (!w.failed && w.length) setItems(x => x.concat(w));
   });
   return;
  }
  if (value && v === nmOf(value)) { suggestPlaces('', {me, near}).then(r => my === seq.current && setItems(r)); return; }
  setAst('');
  Promise.all([suggestPlaces(v, {me, near}), v.length >= 2 ? localAddr(v, {near}) : []]).then(async ([r, loc]) => {
   if (my !== seq.current) return; setItems(mergeAddr(r, loc, /\d|,/.test(v))); setHi(-1);
   if (v.length >= 3) {
    setAst('load');
    /* internet až po chvilce klidu při psaní – šetří dotazy */
    await new Promise(res => setTimeout(res, 120)); if (my !== seq.current) return;
    const ad = await suggestAddr(v, {near, live: true}); if (my !== seq.current) return;
    setAst(ad.failed && !loc.length ? 'fail' : ''); if (!ad.failed) addrFor.current = v;     /* místní návrhy jsou – bez hlášky */
    /* s číslem domu nebo čárkou je to skoro jistě adresa → adresy nahoru, jinak podle vzdálenosti mezi zastávky */
    setItems(x => mergeAddr(x, ad.failed ? [] : ad, /\d|,/.test(v)));
   }
  });
 }, [q, focus, near && Math.round(near.lat * 200), near && Math.round(near.lon * 200)]);
 /* Enter nebo lupa: vybraná / první položka, jinak dohledat adresu.
    Adresy chodí z internetu později než zastávky – když ještě nedorazily, počkat na ně (jinak by se vybrala zastávka) */
 const submit = async () => {
  if (value && text === nmOf(value) && !(focus && hi >= 0)) { pick(value); return; }
  const v = text.trim();
  if (!towns && hi < 0 && v.length >= 3 && addrFor.current !== v) {
   const my = ++sub.current, num = /\d/.test(v);
   const [base0, loc] = await Promise.all([suggestPlaces(v, {me, near}), localAddr(v, {near})]);
   if (my !== sub.current || textNow.current.trim() !== v) return;
   const base = mergeAddr(base0, loc, num || /,/.test(v));
   /* instituce nebo ulice v místním rejstříku a bez čísla domu: hned, na internet se nečeká */
   if (!num && loc.length && base[0]) { pick(base[0]); return; }
   /* adresa s číslem domu přesně v rejstříku adresních míst („Krnovská 10“, „Otice 123“): také hned */
   if (num && loc[0] && loc[0].local === 3 && loc[0].exact) { pick(loc[0]); return; }
   /* zastávka nebo obec, jejíž název obsahuje všechna slova dotazu („krajský úřad“ → Ostrava, Krajský úřad): také hned */
   const ws = MG.fold(v).split(' ').filter(Boolean);
   if (!num && base[0] && !base[0].addr && base[0].kind !== 'me' && ws.every(w => MG.fold(base[0].name).split(' ').some(x => x.startsWith(w)))) { pick(base[0]); return; }
   setAst('load');
   /* nejvýš 6 s – pak bez adres z internetu (zastávky, obce, místní rejstřík) */
   const ad = await Promise.race([suggestAddr(v, {near}), new Promise(r => setTimeout(() => r(Object.assign([], {failed: true})), 6000))]);
   if (my !== sub.current || textNow.current.trim() !== v) return;      /* mezitím psal dál nebo hledal znovu */
   setAst(ad.failed ? 'fail' : ''); if (!ad.failed) addrFor.current = v;
   const list = mergeAddr(base, ad.failed ? [] : ad, num || /,/.test(v));
   if (list[0]) { pick(list[0]); return; }
   MG.toast && MG.toast(ad.failed ? 'Adresy teď nejdou načíst – zkontrolujte připojení.' : 'Místo jsem nenašel – zkuste upřesnit (ulice, číslo, obec).', 4000);
   return;
  }
  const r = focus ? items[hi >= 0 ? hi : 0] : null;
  if (r) pick(r);
  else if (towns && text.trim().length >= 2) suggestWorldTowns(text.trim(), [], {near, submit: 1}).then(w => { if (w[0]) pick(w[0]); else MG.toast && MG.toast(w.failed ? 'Místa teď nejdou načíst – zkontrolujte připojení.' : 'Obec jsem nenašel.', 3000); });
  else if (towns) MG.toast && MG.toast('Obec jsem nenašel.', 3000);
  else if (text.trim().length >= 3) suggestAddr(text.trim(), {near}).then(ad => { if (ad[0]) pick(ad[0]); else MG.toast && MG.toast(ad.failed ? 'Adresy teď nejdou načíst – zkontrolujte připojení.' : 'Místo jsem nenašel – zkuste upřesnit (ulice, číslo, obec).', 4000); });
  else if (!text.trim() && go) inp.current && inp.current.focus();
  else onEnterEmpty && onEnterEmpty(text);
 };
 const pick = async (r) => {
  if (r.kind === 'me') { const p = await C.mePoint(); if (!p) { MG.toast && MG.toast('Poloha není dostupná'); return; } r = p; }
  setFocus(false); setText(nmOf(r)); inp.current && inp.current.blur(); onPick(r);
 };
 return <div className={'pin' + (focus ? ' focus' : '') + (className ? ' ' + className : '')}>
  <div className="pin-row">
   {icon || <Ic n="fa-magnifying-glass" />}
   <input ref={inp} value={text} placeholder={placeholder} autoComplete="off" enterKeyHint="search"
    onFocus={() => { setFocus(true); if (matchMedia('(pointer: coarse)').matches) document.body.classList.add('kb');
     /* klepnutí na pole s „Moje poloha“: text pryč, rovnou se píše (Moje poloha zůstane první v nabídce) */
     if (value && value.kind === 'me' && text === nmOf(value)) setText(''); }}
    onBlur={() => { setTimeout(() => { setFocus(false); if (!textNow.current.trim() && value) setText(nmOf(value)); }, 160); document.body.classList.remove('kb'); }}
    onChange={e => { setText(e.target.value); }}
    onKeyDown={e => {
     if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setHi(h => Math.max(0, Math.min(items.length - 1, h + (e.key === 'ArrowDown' ? 1 : -1)))); }
     else if (e.key === 'Enter') { e.preventDefault(); submit(); }
     else if (e.key === 'Escape') { setFocus(false); inp.current.blur(); }
    }} />
   {text ? <button className="ib sm" onPointerDown={e => e.preventDefault()} onClick={() => { setText(''); onClear && onClear(); inp.current.focus(); }} aria-label="Vymazat"><Ic n="fa-xmark" /></button> : null}
   {me ? <button className="ib sm" onPointerDown={e => e.preventDefault()} onClick={() => pick({kind: 'me'})} title="Moje poloha" aria-label="Moje poloha"><Ic n="fa-location-crosshairs" /></button> : null}
   {go ? <button className="pin-go" onPointerDown={e => e.preventDefault()} onClick={submit} title="Hledat spojení" aria-label="Hledat spojení"><Ic n="fa-magnifying-glass" /></button> : null}
  </div>
  {focus && items.length ? <SugList items={items} onPick={pick} hi={hi} foot={ast === 'load' ? (towns ? 'Hledám místa…' : 'Hledám adresy…') : ast === 'fail' ? (towns ? 'Místa teď nejdou načíst – zkontrolujte připojení.' : 'Adresy teď nejdou načíst – zkontrolujte připojení.') : ''} />
   : focus && text.trim().length > 1 ? <div className="sug"><div className="sg-empty">{ast === 'fail' ? (towns ? 'Místa teď nejdou načíst – zkontrolujte připojení.' : 'Adresy teď nejdou načíst – zkontrolujte připojení.') : ast === 'load' || text.trim() !== q.trim() ? 'Hledám…' : 'Nic jsem nenašel – zkuste upřesnit (ulice, číslo, obec).'}</div></div> : null}
 </div>;
}
