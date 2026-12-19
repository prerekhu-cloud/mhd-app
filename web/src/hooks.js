import {useEffect, useRef, useState, useCallback} from 'react';
import {MG} from './core.js';

/* překreslení po události jádra (live, me, favs, shapes…) */
export function useMGEvent(names) {
 const [v, setV] = useState(0);
 useEffect(() => {
  const list = Array.isArray(names) ? names : [names];
  const f = () => setV(x => x + 1);
  list.forEach(n => MG.on(n, f));
  return () => list.forEach(n => MG.off(n, f));
 }, [String(names)]);
 return v;
}
/* aktuální čas, obnovovaný v daném intervalu */
export function useNow(ms) {
 const [now, setNow] = useState(() => Date.now());
 useEffect(() => { const t = setInterval(() => setNow(Date.now()), ms || 1000); return () => clearInterval(t); }, [ms]);
 return now;
}
/* hodnota uložená v zařízení */
export function useStored(key, def) {
 const [v, setV] = useState(() => MG.store.get(key, def));
 /* stejný klíč použitý jinde (např. vzhled v Nastavení a v kostře aplikace) se překreslí taky */
 useEffect(() => { const f = (n) => setV(n); MG.on('store:' + key, f); return () => MG.off('store:' + key, f); }, [key]);
 const set = useCallback((x) => { setV(prev => { const n = typeof x === 'function' ? x(prev) : x; MG.store.set(key, n); setTimeout(() => MG.emit('store:' + key, n), 0); return n; }); }, [key]);
 return [v, set];
}
/* odložené hledání (našeptávač) */
export function useDebounced(value, ms) {
 const [v, setV] = useState(value);
 useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
 return v;
}
export function useAsync(fn, deps) {
 const [st, setSt] = useState({loading: true, value: null, error: null});
 useEffect(() => {
  let alive = true; setSt(s => ({...s, loading: true}));
  Promise.resolve().then(fn).then(v => alive && setSt({loading: false, value: v, error: null})).catch(e => alive && setSt({loading: false, value: null, error: e}));
  return () => { alive = false; };
 }, deps);
 return st;
}
export function usePrevious(v) { const r = useRef(); useEffect(() => { r.current = v; }); return r.current; }
/* bez připojení k internetu (offline režim: jízdní řády ze zařízení, bez živých dat, bez mapy a pana Linky) */
export function useOffline() {
 const [off, setOff] = useState(() => navigator.onLine === false);
 useEffect(() => { const f = () => setOff(navigator.onLine === false); addEventListener('online', f); addEventListener('offline', f); return () => { removeEventListener('online', f); removeEventListener('offline', f); }; }, []);
 return off;
}
