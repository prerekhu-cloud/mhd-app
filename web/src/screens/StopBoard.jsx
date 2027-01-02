/* Odjezdy ze zastávky – jako v OpavaGO: hledání zastávky, Moje místa, čas a den, živý stav, filtr linek, odpočet */
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {MG, D, C, LV, geo, fmtDist, walkMin, setFocus, ctx, hm, KIND_CZ, shortName, stIcon} from '../core.js';
import {Ic, Info, LineBadge, DelayPill, Plat, PageHead, Chip, Empty, Spinner, useStagger, until, Brand} from '../ui.jsx';
import PlaceInput from '../PlaceInput.jsx';
import {useNav} from '../App.jsx';
import {useMGEvent, useNow} from '../hooks.js';
import {TimeSheet} from '../TimeWheel.jsx';
import {isFavLine, toggleFavLine} from './FavExtra.jsx';
import {euOn, inCZ} from '../eu.js';
import {EuStopBoard} from './Europe.jsx';

/* vybrané místo: česká zastávka, místo v zahraničí (odjezdy z evropských jízdních řádů), jinak nejbližší česká zastávka */
const pickPlace = (r, onPick, nav) => {
 if (r.st != null) { onPick(r.st); return; }
 if (euOn() && !inCZ(r)) { nav.open('eustop', {near: {name: r.name, lat: r.lat, lon: r.lon}}); return; }
 C.nearestStops(r.lat, r.lon, 1, 3000).then(n => n.length && onPick(n[0][1].g));
};

/* celostátní změna jízdních řádů je v noci na druhou neděli v prosinci; prvních ~6 týdnů po ní nemusí být data úplná */
function afterChange(ymd) {
 const y = +ymd.slice(0, 4), yy = ymd.slice(5, 7) === '01' ? y - 1 : y, d1 = new Date(Date.UTC(yy, 11, 1)).getUTCDay(), sun = 1 + (7 - d1) % 7 + 7;
 const ch = yy + '-12-' + MG.pad(sun);
 return ymd >= ch && ymd <= MG.ymdAdd(ch, 45) ? sun + '. 12.' : '';
}
function FavLineBtn({L}) {
 useMGEvent('favs'); if (!L) return null; const on = isFavLine(L);
 return <button className="btn sm ghost" onClick={() => toggleFavLine(L)}><Ic n="fa-star" s={on ? 'solid' : 'regular'} /> {on ? 'Linka v oblíbených' : 'Oblíbená linka'}</button>;
}
function Countdown({exp}) {
 useNow(1000);
 const c = C.clk(), s = Math.round(exp * 60 - c.s);
 if (s <= 20) return <b className="cd now">teď</b>;
 if (s < 600) return <b className="cd">{Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')}</b>;
 return Math.round(s / 60) < 60 ? <b className="cd far">{Math.round(s / 60)}<small> min</small></b> : <b className="cd far">{MG.hm2(exp)}</b>;
}

function TripStops({d, dl, ymd}) {
 const nav = useNav();
 const p = d.p, arr = p.arr[d.prof], st0 = p.T[3 * d.j], city = d.L.city || '', qd = D.dayIdx(ymd);
 const n = p.s.length;
 return <div className="trip">
  <div className="trip-list">{Array.from({length: n - d.k - 1}, (_, i) => d.k + 1 + i).map(k => { const pl = D.pl.get(p.s[k]); const t = st0 + arr[k] + (d.day - qd) * 1440; return <div key={k} className={'tr' + (k === n - 1 ? ' last' : '')}><span className="tr-dot" /><span className="tr-n">{shortName(pl ? D.stName(pl.st) : '?', city)}{D.isRequest(p, k) ? <Ic n="fa-hand" className="req" /> : null}<Plat p={p} j={d.j} day={d.day} k={k} /></span><b>{MG.hm2(t + dl)}</b></div>; })}</div>
  <div className="trip-acts">
   <button className="btn sm" onClick={() => nav.openMap({trip: {pi: p.i, j: d.j, day: d.day, from: d.k}})}><Ic n="fa-map" /> Trasa na mapě</button>
   <button className="btn sm ghost" onClick={() => { const last = D.pl.get(p.s[n - 1]); const s = D.st.get(last.st); nav.connTo({kind: 'stop', name: s.name, lat: s.lat, lon: s.lon, st: s.g}, (() => { const b = D.st.get(D.pl.get(p.s[d.k]).st); return {kind: 'stop', name: b.name, lat: b.lat, lon: b.lon, st: b.g}; })()); }}><Ic n="fa-route" /> Spojení do cíle</button>
   <FavLineBtn L={D.ln.get(p.l)} />
  </div>
 </div>;
}

const recent = () => (MG.store.get('v2-recent-stops', []) || []).filter(g => D.st.has(g));
const addRecent = g => MG.store.set('v2-recent-stops', [g, ...recent().filter(x => x !== g)].slice(0, 8));

/* výběr zastávky, když poloha není: hledání, Moje místa, naposledy otevřené */
function StopChooser({onPick, locating}) {
 const nav = useNav(); useMGEvent('favs');
 const favs = C.favs().filter(f => f.st != null && D.st.has(f.st)), rec = recent();
 return <div className="page board">
  <PageHead eyebrow="Odjezdy ze zastávky" title="Odjezdy" icon={<Ic n="fa-clock" />} onClose={nav.pop} />
  <PlaceInput value={null} placeholder="Najít zastávku…" autoFocus={!locating} onPick={r => pickPlace(r, onPick, nav)} />
  {locating ? <Spinner label="Hledám nejbližší zastávku…" /> : <Empty icon="fa-location-crosshairs" title="Nejbližší zastávka" action={geo.perm !== 'denied' ? <button className="btn pink" onClick={async () => { const me = await geo.locate(); if (me) { const n = await C.nearestStops(me.lat, me.lon, 1, 3000); if (n.length) onPick(n[0][1].g); } }}><Ic n="fa-location-arrow" /> Použít moji polohu</button> : null}>{geo.perm === 'denied' ? 'Poloha je v prohlížeči zakázaná – vyhledejte zastávku nahoře.' : 'Povolte polohu, nebo vyhledejte zastávku nahoře.'}</Empty>}
  {favs.length ? <><div className="sec-t">Moje zastávky</div><div className="near-row" data-lenis-prevent>{favs.map(f => <Chip key={'f' + f.st} icon="fa-star" onClick={() => onPick(f.st)}>{f.label}</Chip>)}</div></> : null}
  {rec.length ? <><div className="sec-t">Naposledy</div><div className="near-row" data-lenis-prevent>{rec.map(g => <Chip key={g} icon="fa-clock-rotate-left" onClick={() => onPick(g)}>{D.st.get(g).name}</Chip>)}</div></> : null}
 </div>;
}

export default function StopBoard({g, near: nearMode}) {
 const nav = useNav();
 const [stop, setStop] = useState(g), [lines, setLines] = useState(null), [when, setWhen] = useState(null), [ymd, setYmd] = useState(null), [open, setOpen] = useState(null), [ts, setTs] = useState(false);
 const [near, setNear] = useState(null), [locating, setLocating] = useState(g == null), [abroad, setAbroad] = useState(null);
 useMGEvent(['live', 'favs']); useNow(20000);
 const s = stop != null ? D.st.get(stop) : null;
 useEffect(() => { if (s) { setFocus([[s.lat, s.lon]]); ctx.stop = stop; addRecent(stop); MG.live.tick(); } return () => { if (ctx.stop === stop) ctx.stop = null; }; }, [stop]);
 /* Odjezdy: nejbližší zastávka a další v okolí (přepínání jedním klepnutím) */
 useEffect(() => {
  if (!nearMode) return; let ok = true;
  (async () => {
   const me = geo.me || (geo.perm !== 'denied' ? await geo.locate() : null);
   if (!ok) return; if (!me) { setLocating(false); return; }
   const n = await C.nearestStops(me.lat, me.lon, 8, 2500); if (!ok) return;
   if (!n.length && euOn() && !inCZ(me)) { setAbroad({lat: me.lat, lon: me.lon}); setLocating(false); return; }
   setNear(n); setStop(x => x != null ? x : n.length ? n[0][1].g : null); setLocating(false);
  })();
  return () => { ok = false; };
 }, []);
 const pick = (x) => { setStop(x); setLines(null); setOpen(null); };
 const listRef = useRef(null);
 const c = C.clk(), day = ymd || c.ymd, today = day === c.ymd && when == null;
 const items = useMemo(() => s ? C.depItems(stop, {ymd: day, from: when, lines, limit: 60}) : [], [stop, day, when, lines, LV.at.worker, LV.at.sz, LV.at.jmk, LV.at.odis, Math.floor(Date.now() / 20000)]);
 useStagger(listRef, [stop, lines && lines.size, when, ymd]);
 if (!s && abroad) return <EuStopBoard near={abroad} />;
 if (!s) return <StopChooser onPick={pick} locating={locating} />;
 const all = D.stLines(stop);
 const isFav = C.favs().some(f => f.st === stop);
 const dist = geo.me ? MG.dist(geo.me.lat, geo.me.lon, s.lat, s.lon) : null;
 const nLive = items.filter(x => x.x).length;
 const upd = Math.max(LV.at.sz || 0, LV.at.worker || 0, LV.at.odis || 0, LV.at.jmk || 0);
 const wx = MG.app.wx;
 return <div className="page board">
  <PageHead eyebrow="Odjezdy ze zastávky" title={s.name} icon={<Ic n="fa-location-dot" />} onClose={nav.pop}
   sub={(D.okresy[s.ok] ? MG.tf('okres {0}', D.okresy[s.ok].name) : '') + (dist != null ? ' · ' + fmtDist(dist) + (dist <= 3000 ? ' · ' + MG.tf('pěšky {0} min', walkMin(dist)) : '') : '')}
   actions={<>
    <button className="ib" title="Na mapě" aria-label="Na mapě" onClick={() => nav.openMap({stop: stop})}><Ic n="fa-map-location-dot" /></button>
    <button className={'ib' + (isFav ? ' on' : '')} title="Uložit do Mých míst" aria-label="Uložit" onClick={() => { if (isFav) C.saveFavs(C.favs().filter(f => f.st !== stop)); else C.addFav({name: s.name, lat: s.lat, lon: s.lon, st: stop, icon: 'fa-bus-simple'}, s.name); }}><Ic n="fa-star" s={isFav ? 'solid' : 'regular'} /></button>
   </>} />
  <PlaceInput value={null} placeholder="Najít jinou zastávku…" onPick={r => pickPlace(r, pick, nav)} />
  {near && near.length > 1 ? <div className="near-row" data-lenis-prevent aria-label="Zastávky v okolí">{near.map(([d, x]) => <Chip key={x.g} on={x.g === stop} icon={stIcon(x.m || 0)} onClick={() => pick(x.g)}>{x.name} <small>{walkMin(d)} min</small></Chip>)}</div> : null}
  <div className="board-ctl">
   <Chip on={when == null && !ymd} onClick={() => { setWhen(null); setYmd(null); }}>Nyní</Chip>
   <Chip icon="fa-clock" on={when != null || !!ymd} onClick={() => setTs(true)}>{when != null || ymd ? (day !== c.ymd ? +day.slice(8) + '. ' + +day.slice(5, 7) + '. ' : '') + MG.hm2(when != null ? when : c.m) : 'Jiný čas'} <Ic n="fa-chevron-down" /></Chip>
   <button className="btn sm ghost" onClick={() => nav.connTo(null, {kind: 'stop', name: s.name, lat: s.lat, lon: s.lon, st: stop})}><Ic n="fa-route" /> Spojení odsud</button>
  </div>
  <TimeSheet open={ts} onClose={() => setTs(false)} title="Odjezdy od" action="Ukázat odjezdy" when={when != null || ymd ? {ymd: day, t: when != null ? when : Math.floor(c.m)} : null} onSet={w => { if (!w) { setWhen(null); setYmd(null); return; } setWhen(w.t); setYmd(w.ymd === C.clk().ymd ? null : w.ymd); }} />
  {wx ? <div className="board-wx"><Ic n={wx.ic} /> {wx.t} °C · {wx.txt}</div> : null}
  <div className="lfilter" data-lenis-prevent>
   <button className={'lf all' + (!lines ? ' on' : '')} onClick={() => setLines(null)}>Vše</button>
   {all.map(L => <button key={L.i} className={'lf' + (lines && lines.has(L.i) ? ' on' : '')} style={{'--lc': L.c}} onClick={() => setLines(prev => { const n = new Set(prev || []); n.has(L.i) ? n.delete(L.i) : n.add(L.i); return n.size ? n : null; })}>{D.lineText(L)}</button>)}
  </div>
  {!items.length ? <Empty icon="fa-calendar-xmark" title="V tuto dobu odsud nic nejede">{afterChange(day) ? <>Po celostátní změně jízdních řádů ({afterChange(day)}) dopravci doplňují nová data do registru CIS JŘ postupně – <Brand /> je stahuje dvakrát týdně. Odjezdy ověřte i u dopravce.</> : null}</Empty> : <div className="deps" ref={listRef}>
   {items.map(({d, x, exp, dl}) => { const k = d.p.i + ':' + d.j + ':' + d.day + ':' + d.k, op = open === k, L = d.L, hs = D.headsign(d.p, d.j);
    return <div key={k} className={'dep' + (op ? ' open' : '') + (x ? ' live' : '')}>
     <button className="dep-row" onClick={() => setOpen(op ? null : k)}>
      <LineBadge L={L} p={d.p} j={d.j} big />
      <span className="dep-tx"><b><Ic n="fa-arrow-right" /> {shortName(hs, L.city)}</b><small>{KIND_CZ[L.k] || ''}{dl >= 1 ? <> · <s>{MG.hm2(d.t)}</s></> : null} <Plat p={d.p} j={d.j} day={d.day} k={d.k} /></small></span>
      <DelayPill x={x} />
      <span className="dep-t">{today ? <Countdown exp={exp} /> : <b className="cd far">{MG.hm2(exp)}</b>}<small>{MG.hm2(d.t)}{dl >= 1 ? ' → ' + MG.hm2(exp) : ''}</small></span>
      <Ic n="fa-chevron-down" className="chev" />
     </button>
     {op ? <TripStops d={d} dl={dl} ymd={day} /> : null}
    </div>; })}
  </div>}
  <Info label="Odkud jsou data">Jízdní řády CIS JŘ. Zpoždění ze živých poloh vozidel („asi“ = odhad z polohy).</Info>
 </div>;
}
