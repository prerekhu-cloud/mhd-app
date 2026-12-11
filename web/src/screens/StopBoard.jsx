/* Odjezdy ze zastávky – jako v OpavaGO: hledání zastávky, Moje místa, čas a den, živý stav, filtr linek, odpočet */
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {MG, D, C, LV, geo, fmtDist, walkMin, setFocus, ctx, hm, KIND_CZ, shortName} from '../core.js';
import {Ic, LineBadge, DelayPill, PageHead, Chip, Empty, Spinner, useStagger, until} from '../ui.jsx';
import PlaceInput from '../PlaceInput.jsx';
import {useNav} from '../App.jsx';
import {useMGEvent, useNow} from '../hooks.js';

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
  <div className="trip-list">{Array.from({length: n - d.k - 1}, (_, i) => d.k + 1 + i).map(k => { const pl = D.pl.get(p.s[k]); const t = st0 + arr[k] + (d.day - qd) * 1440; return <div key={k} className={'tr' + (k === n - 1 ? ' last' : '')}><span className="tr-dot" /><span className="tr-n">{shortName(pl ? D.stName(pl.st) : '?', city)}{D.isRequest(p, k) ? <Ic n="fa-hand" className="req" /> : null}</span><b>{MG.hm2(t + dl)}</b></div>; })}</div>
  <div className="trip-acts">
   <button className="btn sm" onClick={() => nav.openMap({trip: {pi: p.i, j: d.j, day: d.day, from: d.k}})}><Ic n="fa-map" /> Trasa na mapě</button>
   <button className="btn sm ghost" onClick={() => { const last = D.pl.get(p.s[n - 1]); const s = D.st.get(last.st); nav.connTo({kind: 'stop', name: s.name, lat: s.lat, lon: s.lon, st: s.g}, (() => { const b = D.st.get(D.pl.get(p.s[d.k]).st); return {kind: 'stop', name: b.name, lat: b.lat, lon: b.lon, st: b.g}; })()); }}><Ic n="fa-route" /> Spojení do cíle</button>
  </div>
 </div>;
}

export default function StopBoard({g}) {
 const nav = useNav();
 const [stop, setStop] = useState(g), [lines, setLines] = useState(null), [when, setWhen] = useState(null), [ymd, setYmd] = useState(null), [open, setOpen] = useState(null);
 useMGEvent(['live', 'favs']); useNow(20000);
 const s = D.st.get(stop);
 useEffect(() => { if (s) { setFocus([[s.lat, s.lon]]); ctx.stop = stop; MG.live.tick(); } return () => { if (ctx.stop === stop) ctx.stop = null; }; }, [stop]);
 const listRef = useRef(null);
 const c = C.clk(), day = ymd || c.ymd, today = day === c.ymd && when == null;
 const items = useMemo(() => s ? C.depItems(stop, {ymd: day, from: when, lines, limit: 60}) : [], [stop, day, when, lines, LV.at.worker, LV.at.sz, LV.at.jmk, LV.at.odis, Math.floor(Date.now() / 20000)]);
 useStagger(listRef, [stop, lines && lines.size, when, ymd]);
 if (!s) return <div className="page"><PageHead eyebrow="Odjezdy ze zastávky" title="Zastávka" onClose={nav.pop} /><Empty icon="fa-circle-exclamation" title="Zastávku se nepodařilo načíst" /></div>;
 const all = D.stLines(stop);
 const isFav = C.favs().some(f => f.st === stop);
 const dist = geo.me ? MG.dist(geo.me.lat, geo.me.lon, s.lat, s.lon) : null;
 const nLive = items.filter(x => x.x).length;
 const upd = Math.max(LV.at.sz || 0, LV.at.worker || 0, LV.at.odis || 0, LV.at.jmk || 0);
 const wx = MG.app.wx;
 return <div className="page board">
  <PageHead eyebrow="Odjezdy ze zastávky" title={s.name} icon={<Ic n="fa-signs-post" />} onClose={nav.pop}
   sub={(D.okresy[s.ok] ? 'okres ' + D.okresy[s.ok].name : '') + (dist != null ? ' · ' + fmtDist(dist) + ' · pěšky ' + walkMin(dist) + ' min' : '')}
   actions={<>
    <button className="ib" title="Na mapě" aria-label="Na mapě" onClick={() => nav.openMap({stop: stop})}><Ic n="fa-map-location-dot" /></button>
    <button className={'ib' + (isFav ? ' on' : '')} title="Uložit do Mých míst" aria-label="Uložit" onClick={() => { if (isFav) C.saveFavs(C.favs().filter(f => f.st !== stop)); else C.addFav({name: s.name, lat: s.lat, lon: s.lon, st: stop, icon: 'fa-bus-simple'}, s.name); }}><Ic n="fa-star" s={isFav ? 'solid' : 'regular'} /></button>
   </>} />
  <PlaceInput value={null} placeholder="Vyberte zastávku…" onPick={r => { if (r.st != null) { setStop(r.st); setLines(null); setOpen(null); } else C.nearestStops(r.lat, r.lon, 1, 3000).then(n => n.length && setStop(n[0][1].g)); }} />
  <div className="board-ctl">
   <Chip on={when == null && !ymd} onClick={() => { setWhen(null); setYmd(null); }}>Nyní</Chip>
   <input type="time" value={MG.hm2(when != null ? when : c.m)} onChange={e => { const [hh, mm] = e.target.value.split(':').map(Number); if (isFinite(hh)) setWhen(hh * 60 + mm); }} />
   <input type="date" value={day} min={D.core.d0} max={MG.ymdAdd(D.core.d0, D.core.nd - 1)} onChange={e => { setYmd(e.target.value || null); if (when == null) setWhen(Math.floor(c.m)); }} />
   <button className="btn sm ghost" onClick={() => nav.connTo(null, {kind: 'stop', name: s.name, lat: s.lat, lon: s.lon, st: stop})}><Ic n="fa-route" /> Spojení odsud</button>
  </div>
  <div className="board-st">
   <span className={'livedot' + (LV.on ? ' ok' : ' off')}><i /></span>
   <span>{LV.on ? (nLive ? 'Živě: ' + nLive + ' ' + (nLive === 1 ? 'spoj' : nLive < 5 ? 'spoje' : 'spojů') + ' na trase' : 'Živě – vozidla těchto spojů zatím nevidíme') + (upd ? ' · ' + MG.hm2(MG.nowMin() - (Date.now() - upd) / 60000) : '') : 'Podle jízdního řádu'}</span>
   <button className="link" onClick={() => MG.live.tick()}><Ic n="fa-rotate" /> Obnovit</button>
  </div>
  {wx ? <div className="board-wx"><Ic n={wx.ic} /> {wx.t} °C · {wx.txt}</div> : null}
  <div className="lfilter" data-lenis-prevent>
   <button className={'lf all' + (!lines ? ' on' : '')} onClick={() => setLines(null)}>Vše</button>
   {all.map(L => <button key={L.i} className={'lf' + (lines && lines.has(L.i) ? ' on' : '')} style={{'--lc': L.c}} onClick={() => setLines(prev => { const n = new Set(prev || []); n.has(L.i) ? n.delete(L.i) : n.add(L.i); return n.size ? n : null; })}>{D.lineText(L)}</button>)}
  </div>
  {!items.length ? <Empty icon="fa-calendar-xmark" title="V tuto dobu odsud nic nejede" /> : <div className="deps" ref={listRef}>
   {items.map(({d, x, exp, dl}) => { const k = d.p.i + ':' + d.j + ':' + d.day + ':' + d.k, op = open === k, L = d.L, hs = D.headsign(d.p, d.j);
    return <div key={k} className={'dep' + (op ? ' open' : '') + (x ? ' live' : '')}>
     <button className="dep-row" onClick={() => setOpen(op ? null : k)}>
      <LineBadge L={L} p={d.p} j={d.j} big />
      <span className="dep-tx"><b><Ic n="fa-arrow-right" /> {shortName(hs, L.city)}</b><small>{KIND_CZ[L.k] || ''}{dl >= 1 ? <> · <s>{MG.hm2(d.t)}</s></> : null}</small></span>
      <DelayPill x={x} />
      <span className="dep-t">{today ? <Countdown exp={exp} /> : <b className="cd far">{MG.hm2(exp)}</b>}<small>{MG.hm2(d.t)}{dl >= 1 ? ' → ' + MG.hm2(exp) : ''}</small></span>
      <Ic n="fa-chevron-down" className="chev" />
     </button>
     {op ? <TripStops d={d} dl={dl} ymd={day} /> : null}
    </div>; })}
  </div>}
  <div className="foot-note"><Ic n="fa-circle-info" /> Jízdní řády CIS JŘ. Zpoždění ze živých poloh vozidel (~ = odhad z polohy). <a href={'https://idos.cz/vlakyautobusymhdvse/odjezdy/?f=' + encodeURIComponent(s.name)} target="_blank" rel="noopener">Ověřit v IDOS</a></div>
 </div>;
}
