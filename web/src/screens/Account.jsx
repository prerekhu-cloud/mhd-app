/* Účet – přihlášení e-mailem jako v OpavaGO, oblíbené na všech zařízeních */
import React, {useState} from 'react';
import {MG} from '../core.js';
import {Ic, PageHead} from '../ui.jsx';
import {useNav, Mark} from '../App.jsx';
import {useMGEvent} from '../hooks.js';
import {ACCT} from '../account.js';

export default function Account() {
 const nav = useNav(); useMGEvent('ucet');
 const me = ACCT.me(), st = MG.store.get('ucet-sync', {}) || {};
 const [mode, setMode] = useState('login'), [email, setEmail] = useState(''), [pw, setPw] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [del, setDel] = useState(false);
 const go = async (e) => {
  e && e.preventDefault(); setErr(''); setBusy(true);
  try { await ACCT.login(email.trim(), pw, mode === 'reg'); setPw(''); } catch (x) { setErr(String(x.message || x)); }
  setBusy(false);
 };
 return <div className="page acct">
  <PageHead eyebrow="mhdGO" title="Účet" icon={<Ic n="fa-user" />} onClose={nav.pop} />
  {me ? <>
   <div className="card acct-ok"><span className="phead-ic"><Mark className="brand-mark" /></span><div style={{flex: 1, minWidth: 0}}><b>{me.email}</b><br /><small>{st.dirty ? 'Ukládám změny…' : st.at ? 'Synchronizováno ' + new Date(st.at).toLocaleString('cs-CZ', {day: 'numeric', month: 'numeric', hour: 'numeric', minute: '2-digit'}) : 'Přihlášeno'}</small></div></div>
   <div className="card">
    <p className="mut" style={{margin: '0 0 12px', fontSize: 14, lineHeight: 1.5}}>Oblíbená místa, linky a spojení se ukládají k účtu a jsou stejné na telefonu, tabletu i počítači.</p>
    <div className="fcard-acts"><button className="btn sm" onClick={() => ACCT.pull().catch(x => setErr(String(x.message || x)))}><Ic n="fa-rotate" /> Synchronizovat</button><button className="btn sm ghost" onClick={() => ACCT.logout()}><Ic n="fa-right-from-bracket" /> Odhlásit</button></div>
    {err ? <div className="acct-err">{err}</div> : null}
   </div>
   <details className="card"><summary style={{cursor: 'pointer', fontWeight: 500}}>Smazat účet</summary>
    <p className="mut" style={{fontSize: 13.5}}>Smaže účet i uložená data na serveru. V tomto zařízení oblíbené zůstanou.</p>
    <input className="inp" type="password" placeholder="Heslo pro potvrzení" value={pw} onChange={e => setPw(e.target.value)} autoComplete="current-password" />
    <button className="btn sm" style={{marginTop: 10}} disabled={!pw || del} onClick={async () => { setDel(true); setErr(''); try { await ACCT.remove(pw); setPw(''); } catch (x) { setErr(String(x.message || x)); } setDel(false); }}><Ic n="fa-trash" /> Smazat účet</button>
   </details>
  </> : <form className="card" onSubmit={go}>
   <div className="seg2" style={{marginBottom: 14}}><button type="button" className={mode === 'login' ? 'on' : ''} onClick={() => setMode('login')}>Přihlásit</button><button type="button" className={mode === 'reg' ? 'on' : ''} onClick={() => setMode('reg')}>Nový účet</button></div>
   <input className="inp" type="email" placeholder="E-mail" value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" required />
   <input className="inp" type="password" placeholder={mode === 'reg' ? 'Heslo (aspoň 8 znaků)' : 'Heslo'} value={pw} onChange={e => setPw(e.target.value)} autoComplete={mode === 'reg' ? 'new-password' : 'current-password'} minLength={8} required />
   {err ? <div className="acct-err">{err}</div> : null}
   <button className="btn pink wide" type="submit" disabled={busy}>{busy ? <span className="spin" /> : <Ic n={mode === 'reg' ? 'fa-user-plus' : 'fa-right-to-bracket'} />} {mode === 'reg' ? 'Vytvořit účet' : 'Přihlásit se'}</button>
   <p className="foot-note" style={{margin: '14px 2px 0'}}>Účet slouží jen k přenosu oblíbených mezi zařízeními. Heslo se ukládá jen jako otisk (PBKDF2), e-mail se nikomu nepředává.</p>
  </form>}
 </div>;
}
