/* Jízdné – systém podle místa, ověřené ceny (jen kde jsou ověřené), nákup, oficiální ceníky */
import React from 'react';
import {MG, D, C, TK, geo, ctx} from '../core.js';
import {Ic, Info, PageHead} from '../ui.jsx';
import {useNav} from '../App.jsx';

function SysCard({s, main}) {
 return <div className={'card tix' + (main ? ' main' : '')}>
  <div className="tx-h"><span className="tx-badge">{s.name}</span><span className="tx-n"><b>{s.full}</b><small>{s.kraje.map(k => (D.kraje.find(x => x.code === k) || {}).name || k).join(', ')}</small></span></div>
  {s.tip ? <Info label="Tip">{s.tip}</Info> : null}
  {s.prices ? <div className="tx-pr"><div className="tx-pt">{s.prices.title} <small>{s.prices.valid}</small></div>
   <table><thead><tr><th />{s.prices.cols.map(c => <th key={c}>{c}</th>)}</tr></thead><tbody>{s.prices.rows.map(r => <tr key={r[0]}><td>{r[0]}</td>{r.slice(1).map((v, i) => <td key={i}><b>{v} Kč</b></td>)}</tr>)}</tbody></table>
   {s.prices.note ? <small className="mut">{s.prices.note}</small> : null}</div>
   : <div className="tx-np"><Ic n="fa-scale-balanced" /> Ceny se liší podle zón a typu jízdenky – aktuální ceník je na oficiálním webu.</div>}
  <div className="tx-buy">{s.buy.map((b, i) => <div key={i}><Ic n={b[0]} /><span><b>{b[1]}</b>{b[2] ? <small>{b[2]}</small> : null}</span></div>)}</div>
  <div className="tx-links">{s.web ? <a className="btn sm pink" href={s.web} target="_blank" rel="noopener"><Ic n="fa-globe" /> {s.web.replace(/^https?:\/\/(www\.)?/, '').replace(/\/.*$/, '')}</a> : null}{(s.links || []).map(l => <a key={l[1]} className="btn sm ghost" href={l[1]} target="_blank" rel="noopener"><Ic n="fa-arrow-up-right-from-square" /> {l[0]}</a>)}</div>
 </div>;
}
export default function Tickets({at}) {
 const nav = useNav();
 const pt = at || (ctx.stop != null && D.st.get(ctx.stop)) || geo.me || null;
 const sys = pt ? TK.forPoint(pt.lat, pt.lon) : null, oi = pt ? D.okresAt(pt.lat, pt.lon) : -1;
 return <div className="page tickets">
  <PageHead eyebrow="Jízdné" title={sys ? sys.name : 'Jízdenky v ČR'} icon={<Ic n="fa-ticket" />} onClose={nav.pop} sub={pt ? (oi >= 0 ? 'okres ' + D.okresy[oi].name + ' · ' + D.kraj(oi).name : 'mimo ČR') : 'poloha neznámá'} />
  {sys ? <SysCard s={sys} main /> : null}
  <button className="ai-cta" onClick={() => nav.openAI('Kolik bude stát jízdenka na moji cestu a kde ji nejlépe koupím?')}><span className="ai-cta-ic"><Ic n="fa-wand-magic-sparkles" /></span><span><b>Zeptej se Linky na cenu cesty</b><small>dohledá ji na oficiálních webech dopravců</small></span><Ic n="fa-arrow-right" /></button>
  <div className="sec-t">Vlaky</div>
  <div className="tx-tr">{TK.TRAINS.map(t => <a key={t[0]} href={t[1]} target="_blank" rel="noopener" className="card"><b>{t[0]}</b><small>{t[2]}</small></a>)}</div>
  <div className="sec-t">Ostatní kraje</div>
  {TK.SYS.filter(s => s !== sys).map(s => <details key={s.id} className="card tx-other"><summary><span className="tx-badge">{s.name}</span>{s.full}</summary><SysCard s={s} /></details>)}
  <Info label="O cenách">Ceny jen tam, kde jsou ověřené z platného tarifu. Jízdenku na konkrétní spojení koupíte nejrychleji z detailu spojení – tlačítko Jízdenka ukáže, co v e-shopu zadat, a otevře ho.</Info>
 </div>;
}
