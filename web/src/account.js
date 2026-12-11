/* Účet jako v OpavaGO: e-mail + heslo na workeru pana Linky (Cloudflare D1), synchronizace oblíbených mezi zařízeními.
   Při přihlášení se místní a uložená data sloučí; potom se každá změna nahraje (2,5 s po poslední úpravě)
   a při otevření aplikace se stáhne novější verze z jiného zařízení. */
import {MG} from './core.js';

export const SYNC = ['favs', 'fav-linky', 'fav-spojeni', 'v2-theme2', 'recent'];
const W = () => { const u = MG.cfg.AI_WORKER || ''; return u && !u.endsWith('/') ? u + '/' : u; };
const keyOf = (k, x) => x == null ? '' : typeof x !== 'object' ? String(x) : k === 'favs' ? x.label : x.id || x.k || JSON.stringify(x);
const merge = (k, a, b) => {
 if (!Array.isArray(a) || !Array.isArray(b)) return a != null ? a : b;
 const seen = new Set(), out = [];
 for (const x of [...a, ...b]) { const q = keyOf(k, x); if (seen.has(q)) continue; seen.add(q); out.push(x); }
 return out;
};
const EV = {favs: 'favs', 'fav-linky': 'favs', 'fav-spojeni': 'favs', 'v2-theme2': 'store:v2-theme2', recent: 'recent'};

export const ACCT = {
 me: () => MG.store.get('ucet', null),
 async call(path, method, body) {
  const me = this.me(), h = {'content-type': 'application/json'};
  if (me && me.token) h.authorization = 'Bearer ' + me.token;
  const r = await fetch(W() + path, {method: method || 'GET', headers: h, body: body ? JSON.stringify(body) : undefined});
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && me && path !== 'smazat-ucet') { MG.store.set('ucet', null); MG.emit('ucet'); }
  if (!r.ok) throw new Error(j.error || 'Server neodpověděl (' + r.status + ').');
  return j;
 },
 local() { const d = {}; for (const k of SYNC) { const v = MG.store.get(k, null); if (v != null) d[k] = v; } return d; },
 apply(d) { for (const k of SYNC) if (d[k] != null) { this._mute = true; MG.store.set(k, d[k]); this._mute = false; MG.emit(EV[k] || k, d[k]); } MG.emit('favs'); },
 async login(email, heslo, register) {
  const j = await this.call(register ? 'registrace' : 'prihlaseni', 'POST', {email, heslo});
  MG.store.set('ucet', {email: j.email, token: j.token});
  const srv = await this.call('data').catch(() => ({data: {}}));
  const loc = this.local(), d = {};
  for (const k of SYNC) d[k] = merge(k, loc[k], (srv.data || {})[k]);
  this.apply(d);
  await this.upload();
  MG.emit('ucet');
 },
 async logout() { try { await this.call('odhlaseni', 'POST', {}); } catch (_) {} MG.store.set('ucet', null); MG.store.set('ucet-sync', null); MG.emit('ucet'); },
 async remove(heslo) { await this.call('smazat-ucet', 'POST', {heslo}); MG.store.set('ucet', null); MG.store.set('ucet-sync', null); MG.emit('ucet'); },
 async upload() {
  if (!this.me()) return;
  const j = await this.call('data', 'PUT', {data: this.local()});
  MG.store.set('ucet-sync', {at: j.updated, dirty: false}); MG.emit('ucet');
 },
 async pull() {
  if (!this.me()) return;
  const st = MG.store.get('ucet-sync', {}) || {};
  if (st.dirty) { await this.upload(); return; }
  const j = await this.call('data');
  if (j.updated && j.updated > (st.at || 0)) { this.apply(j.data || {}); MG.store.set('ucet-sync', {at: j.updated, dirty: false}); MG.emit('ucet'); }
 },
 start() {
  if (this._on) return; this._on = true;
  const set0 = MG.store.set.bind(MG.store);
  MG.store.set = (k, v) => {
   set0(k, v);
   if (this._mute || !SYNC.includes(k) || !this.me()) return;
   const st = MG.store.get('ucet-sync', {}) || {}; set0('ucet-sync', {...st, dirty: true});
   clearTimeout(this._t); this._t = setTimeout(() => this.upload().catch(e => MG.err && MG.err('sync', e)), 2500);
  };
  const p = () => this.pull().catch(e => MG.err && MG.err('sync', e));
  p(); addEventListener('visibilitychange', () => { if (!document.hidden) p(); });
 }
};
MG.acct = ACCT;
