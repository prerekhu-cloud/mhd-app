/* Upozornění: zvoneček u spojení (kolik minut předem, upozornit na výstup) a stránka se všemi nastavenými upozorněními */
import React, {useEffect, useState} from 'react';
import {MG} from '../core.js';
import {Ic, Info, PageHead, Empty, Sheet, Chip, Brand} from '../ui.jsx';
import {useNav} from '../App.jsx';
import {useMGEvent, useNow} from '../hooks.js';
import {ALERTS, LEADS, alertId, euAlertId, ntfy, NTFY_APPS} from '../alerts.js';
import {nativeAlerts, nativeExactOk, nativeExactAsk, nativeBatteryOk, nativeBatteryAsk, nativeNotifOk, nativeNotifAsk} from '../native.js';

/* stav povolení oznámení: v aplikaci pro Android je řeší systém (oznámení naplánuje aplikace) */
const notifPerm = () => nativeAlerts() ? (nativeNotifOk() ? 'granted' : 'default') : 'Notification' in window ? Notification.permission : ALERTS.supported() ? 'granted' : 'unsupported';
const hmOf = ms => new Intl.DateTimeFormat('cs-CZ', {timeZone: 'Europe/Prague', hour: 'numeric', minute: '2-digit'}).format(new Date(ms));
const dayOf = ms => { const a = new Intl.DateTimeFormat('cs-CZ', {timeZone: 'Europe/Prague', day: 'numeric', month: 'numeric'}), t = a.format(new Date(ms)); return t === a.format(new Date()) ? 'dnes' : t === a.format(new Date(Date.now() + 864e5)) ? 'zítra' : t; };
const leadTxt = m => m ? m + ' min předem' : 'při odjezdu';
/* „dnes v 15:45“, „zítra v 9:20“, „v pátek v 9:20“, „ve středu 24. 12. v 9:20“ */
const DOW_V = ['v neděli', 'v pondělí', 'v úterý', 've středu', 've čtvrtek', 'v pátek', 'v sobotu'];
const whenTxt = ms => {
 const P = x => MG.pragueParts(new Date(x)), a = P(ms), n = P(Date.now()), dd = Math.round((Date.parse(a.ymd + 'T12:00:00Z') - Date.parse(n.ymd + 'T12:00:00Z')) / 864e5);
 const dw = DOW_V[new Date(a.ymd + 'T12:00:00Z').getUTCDay()], t = 'v ' + hmOf(ms);
 if (MG.lang && MG.lang !== 'cs') { const T = k => MG.t ? MG.t(k) : k, h = hmOf(ms);   /* jiný jazyk: den podle Intl */
  return dd === 0 ? T('Dnes') + ' ' + h : dd === 1 ? T('Zítra') + ' ' + h : MG.dayFmt(a.ymd, dd > 1 && dd < 7 ? {weekday: 'long'} : {weekday: 'long', day: 'numeric', month: 'numeric'}) + ' ' + h; }
 return dd === 0 ? 'dnes ' + t : dd === 1 ? 'zítra ' + t : dd > 1 && dd < 7 ? dw + ' ' + t : dw + ' ' + a.d + '. ' + a.mo + '. ' + t;
};

/* zvoneček – otevře nastavení upozornění pro spojení c */
export function BellBtn({R, c, eu, className}) {
 useMGEvent('alerts');
 const [open, setOpen] = useState(false);
 const a = eu ? ALERTS.get(euAlertId(eu.it)) : R && c ? ALERTS.get(alertId(R, c)) : null;
 return <>
  <button className={'ib sm bell' + (a ? ' on' : '') + (className ? ' ' + className : '')} aria-label={a ? 'Upozornění zapnuto' : 'Upozornit na spojení'} title={a ? 'Upozornění: ' + leadTxt(a.lead) : 'Upozornit na spojení'} onClick={e => { e.stopPropagation(); setOpen(true); }}><Ic n="fa-bell" s={a ? 'solid' : 'regular'} /></button>
  {open ? <AlertSheet R={R} c={c} eu={eu} onClose={() => setOpen(false)} /> : null}
 </>;
}

/* eu = {it, from, to}: spojení mimo ČR (časy podle jízdního řádu a zpoždění známého při zapnutí) */
export function AlertSheet({R, c, eu, onClose}) {
 const id = eu ? euAlertId(eu.it) : alertId(R, c), old = ALERTS.get(id);
 const [lead, setLead] = useState(old ? old.lead : MG.store.get('al-lead', 10)), [exit, setExit] = useState(old ? old.exit : !!MG.store.get('al-exit', false));
 const [busy, setBusy] = useState(false), [err, setErr] = useState('');
 const save = async () => {
  setBusy(true); setErr('');
  try { MG.store.set('al-lead', lead); MG.store.set('al-exit', exit); const a = eu ? await ALERTS.setEu(eu.it, eu.from, eu.to, {lead, exit}) : await ALERTS.set(R, c, {lead, exit}); MG.toast && MG.toast(a && a.srv ? 'Upozornění zapnuto – přijde i při zavřené aplikaci' : (a && a.why ? MG.tf('Upozornění zapnuto (server oznámení: {0})', a.why) : 'Upozornění zapnuto'), a && a.srv ? 2600 : 6000); onClose(); }
  catch (e) { setErr(String(e.message || e)); }
  setBusy(false);
 };
 return <Sheet open onClose={onClose} title="Upozornit na spojení">
  <div className="lab">Kolik minut před odjezdem</div>
  <div className="al-lead">{LEADS.map(m => <Chip key={m} on={lead === m} onClick={() => setLead(m)}>{m ? m + ' min' : 'při odjezdu'}</Chip>)}</div>
  <div className="al-tg"><span><b>Upozornit i na výstup</b><small>2 minuty před přestupem a výstupem, pak „příjezd do cíle“</small></span><button className={'tgl' + (exit ? ' on' : '')} role="switch" aria-checked={exit} aria-label="Upozornit na výstup" onClick={() => setExit(!exit)} /></div>
  <Info label="Jak upozornění fungují">Oznámení se každou minutu přepíše: „za 8 min odjezd včas“ a po nástupu „za 20 min příjezd včas“, i se zpožděním. {/iPhone|iPad/.test(navigator.userAgent) ? <>Na iPhonu musí být <Brand /> přidané na plochu (Sdílet → Přidat na plochu).</> : 'Funguje i při zavřené aplikaci.'}</Info>
  {nativeAlerts() && !nativeExactOk() ? <NativeRows /> : null}
  {err ? <div className="warn">{err}</div> : null}
  <button className="btn pink wide" onClick={save} disabled={busy}>{busy ? <span className="spin" /> : <Ic n="fa-bell" />} {old ? 'Uložit změny' : 'Zapnout upozornění'}</button>
  {old ? <button className="btn ghost wide" style={{marginTop: 8}} onClick={() => { ALERTS.remove(id); onClose(); }}><Ic n="fa-bell-slash" /> Vypnout upozornění</button> : null}
 </Sheet>;
}

export default function Alerts() {
 const nav = useNav(); useMGEvent(['alerts', 'live', 'alerts-tick']); useNow(15000);
 const L = ALERTS.active(), now = Date.now();
 const [perm, setPerm] = useState(notifPerm());
 const [testMsg, setTestMsg] = useState('');
 useEffect(() => { setPerm(notifPerm()); }, [L.length]);
 const [, redraw] = useState(0);   /* po návratu z nastavení telefonu znovu ověřit povolení */
 useEffect(() => { const f = () => { if (!document.hidden) { setPerm(notifPerm()); redraw(x => x + 1); } }; document.addEventListener('visibilitychange', f); addEventListener('focus', f); return () => { document.removeEventListener('visibilitychange', f); removeEventListener('focus', f); }; }, []);
 return <div className="page alerts">
  <PageHead eyebrow="Oznámení" title="Upozornění" icon={<Ic n="fa-bell" />} onClose={nav.pop} sub={L.length ? L.length + ' ' + (L.length === 1 ? 'spojení' : 'spojení') : ''} />
  {!L.length ? <Empty icon="fa-bell" title="Žádná upozornění" action={<button className="btn pink" onClick={() => nav.setTab('search')}><Ic n="fa-magnifying-glass" /> Najít spojení</button>}>U spojení ve výsledcích hledání klepněte na zvoneček a zvolte, kolik minut předem upozornit.</Empty> :
   <div className="list">{L.map(a => {
    const s = ALERTS.state(a, now), g0 = a.legs[0], gN = a.legs[a.legs.length - 1];
    const waiting = s.phase === 'odjezd' && s.m > a.lead;
    return <div key={a.id} className="card al-card">
     <div className="al-top"><div className="al-big">{waiting ? <>Upozornění <b>{whenTxt(g0.dep - a.lead * 6e4)}</b></> : s.title}</div>
      <button className="ib sm" aria-label="Zrušit upozornění" title="Zrušit" onClick={() => ALERTS.remove(a.id)}><Ic n="fa-xmark" /></button></div>
     <div className="al-legs">{a.legs.map((g, i) => <div key={i}><span className={'ln' + (g.kind === 'Vlak' ? ' train' : '')} style={{'--lc': g.c || 'var(--acc)', '--lt': g.tc || 'var(--acc-ink)'}}>{g.kind === 'Vlak' ? g.line : g.kind + ' ' + g.line}</span><span><b>{hmOf(g.dep)}</b> {g.from} → <b>{hmOf(g.arr)}</b> {g.to}</span></div>)}</div>
     <div className="al-meta"><span><Ic n="fa-calendar" s="regular" /> {dayOf(g0.dep)}</span><span><Ic n="fa-bell" s="regular" /> {leadTxt(a.lead)}</span>{a.exit ? <span><Ic n="fa-person-walking-arrow-right" /> i výstup</span> : null}
      {a.srv ? <span><Ic n="fa-cloud" /> i při zavřené aplikaci</span> : null}{a.ntfy ? <span><Ic n="fa-tower-broadcast" /> ntfy</span> : null}</div>
     <span className="mut" style={{fontSize: 12.5}}>{a.from} → {a.to} · příjezd {hmOf(gN.arr)}</span>
    </div>;
   })}</div>}
  <div className="sec-t">Oznámení v zařízení</div>
  <div className="card">
   <div className="set-row"><span><b>Povolení</b><small>{perm === 'granted' ? 'povoleno' : perm === 'denied' ? 'zakázáno – povolte v nastavení prohlížeče u tohoto webu' : perm === 'unsupported' ? 'tento prohlížeč oznámení neumí' : 'zatím nepovoleno'}</small></span>
    {perm === 'default' ? <button className="btn sm" onClick={async () => { if (nativeAlerts()) nativeNotifAsk(); else setPerm(await Notification.requestPermission()); }}>Povolit</button> : null}</div>
   <NativeRows />
   <div className="set-row"><span><b>Zkušební oznámení</b><small>{testMsg || 'ověří, že oznámení chodí'}</small></span><button className="btn sm" onClick={async () => { setTestMsg('Posílám…'); try { const k = await ALERTS.test(); setTestMsg(k.k === 'later' ? 'Odesláno. Druhé oznámení přijde za minutu, zatím zkuste aplikaci zavřít.' : k.k === 'push' ? 'Odesláno přes server – přijde i při zavřené aplikaci.' : 'Oznámení přišlo, server oznámení ale neodpověděl: ' + k.why); } catch (e) { setTestMsg(String(e.message || e)); } setPerm(notifPerm()); }}><Ic n="fa-paper-plane" /> Poslat</button></div>
  </div>
  <NtfyCard />
 </div>;
}

/* aplikace pro Android: co ještě povolit, aby upozornění chodila přesně */
function NativeRows() {
 return <>
   {nativeAlerts() && !nativeExactOk() ? <div className="set-row"><span><b>Přesné časy</b><small>Telefon teď může oznámení odkládat. Povolte aplikaci „Budíky a připomenutí“, ať chodí přesně.</small></span><button className="btn sm" onClick={nativeExactAsk}>Povolit</button></div> : null}
   {nativeAlerts() && !nativeBatteryOk() ? <div className="set-row"><span><b>Běh na pozadí</b><small>Úspora baterie může oznámení zdržet. V nastavení aplikace zvolte Baterie → Bez omezení.</small></span><button className="btn sm" onClick={nativeBatteryAsk}>Otevřít</button></div> : null}
 </>;
}

/* záložní doručení přes aplikaci ntfy – bez Firebase, i při zavřeném prohlížeči a aplikaci */
function NtfyCard() {
 useMGEvent('alerts');
 const on = ntfy.on(), [msg, setMsg] = useState(''), ios = /iPhone|iPad/.test(navigator.userAgent);
 const copy = async () => { try { await navigator.clipboard.writeText(ntfy.url()); setMsg('Adresa zkopírována – v aplikaci ntfy ji vložte do „Přihlásit se k tématu“.'); } catch (_) { setMsg(ntfy.url()); } };
 const test = async () => { setMsg('Posílám…'); try { await ntfy.test(); setMsg('Odesláno – mělo by přijít v aplikaci ntfy.'); } catch (e) { setMsg(String(e.message || e)); } };
 return <>
  <div className="sec-t">Spolehlivé doručení</div>
  <div className="card ntfy">
   <div className="set-row"><span><b>Oznámení přes aplikaci ntfy</b><small>Přijdou i při zavřeném prohlížeči a aplikaci, bez účtu a bez Googlu. Posílá se odjezd, přestup a výstup.</small></span>
    <button className={'tgl' + (on ? ' on' : '')} role="switch" aria-checked={on} aria-label="Oznámení přes ntfy" onClick={() => { on ? ntfy.disable() : ntfy.enable(); setMsg(''); }} /></div>
   {on ? <>
    <ol className="ntfy-steps">
     <li>Nainstalujte aplikaci ntfy: {ios ? <a href={NTFY_APPS.ios} target="_blank" rel="noopener">App Store</a> : <><a href={NTFY_APPS.android} target="_blank" rel="noopener">Google Play</a> · <a href={NTFY_APPS.fdroid} target="_blank" rel="noopener">F‑Droid</a></>}</li>
     <li>Přihlaste se k tématu mhdGO: <a className="btn sm" href={ntfy.appLink()}><Ic n="fa-plus" /> Přidat do ntfy</a> <button className="btn sm ghost" onClick={copy}><Ic n="fa-copy" s="regular" /> Kopírovat adresu</button></li>
     <li>Pošlete si zkoušku: <button className="btn sm" onClick={test}><Ic n="fa-paper-plane" /> Poslat</button></li>
    </ol>
    {msg ? <div className="mut ntfy-msg">{msg}</div> : null}
    <div className="mut ntfy-note">Téma je náhodné a tajné, zná ho jen toto zařízení. Text oznámení (linka, zastávky, časy) doručí služba ntfy.sh.</div>
   </> : null}
  </div>
 </>;
}
