/* sdílení cesty: odkaz přímo do mhdGO, který u příjemce otevře stejné spojení s živým zpožděním.
   V odkazu jsou jen zastávky a spoje (ne poloha ani adresa toho, kdo sdílí). */
import {MG, D, C} from './core.js';
import {msOf} from './alerts.js';

const b64 = s => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = s => decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))));
const APP = 'https://mhdgo.vercel.app/';

/* podpis jízdy: linka, nástupní zastávka, odjezd (minuty od půlnoci dne hledání) */
export const rideSig = (R, l) => [D.lineText(D.ln.get(l.p.l)), D.stName(D.pl.get(l.p.s[l.bi]).st), Math.round(C.legTimes(R, l).dep)];
export const sameRides = (R, c, sig) => {
 const rd = c.legs.filter(l => !l.walk);
 return rd.length === sig.length && rd.every((l, k) => { const g = rideSig(R, l); return g[0] === sig[k][0] && g[1] === sig[k][1] && Math.abs(g[2] - sig[k][2]) < 1; });
};

export function shareLink(R, c) {
 const rides = c.legs.filter(l => !l.walk); if (!rides.length) return null;
 const r0 = rides[0], rN = rides[rides.length - 1], a = D.pl.get(r0.p.s[r0.bi]), b = D.pl.get(rN.p.s[rN.ai]);
 const st = pl => ({n: D.stName(pl.st), a: +pl.lat.toFixed(5), o: +pl.lon.toFixed(5), s: pl.st});
 const o = {v: 1, f: st(a), t: st(b), d: R.ymd, r: rides.map(l => rideSig(R, l)), x: rides.map(l => [l.p.i, l.j, l.day - R.qday, l.prof, l.bi, l.ai])};
 const base = /^https?:$/.test(location.protocol) && !/claude|localhost|127\.0\.0\.1/.test(location.host) ? location.origin + location.pathname.replace(/[^/]*$/, '') : APP;
 return base + '?cesta=' + b64(JSON.stringify(o));
}
export function parseShare(s) {
 try { const o = JSON.parse(unb64(s)); return o && o.v === 1 && o.f && o.t && Array.isArray(o.r) && o.r.length ? o : null; } catch (_) { return null; }
}

/* „Jedu S9 z Opava východ v 15:42, budu v Ostrava-Třebovice v 16:10 (zpoždění 3 min).“ */
export function shareText(R, c) {
 const rides = c.legs.filter(l => !l.walk), lv = C.connLive(R, c);
 const r0 = rides[0], rN = rides[rides.length - 1], dN = lv[lv.length - 1] && lv[lv.length - 1].x && lv[lv.length - 1].x.d >= 1 ? Math.round(lv[lv.length - 1].x.d) : 0;
 const L0 = D.ln.get(r0.p.l), tDep = C.legTimes(R, r0).dep, tArr = C.legTimes(R, rN).arr;
 const today = R.ymd === C.clk().ymd && tDep < 1440;
 const day = today ? '' : ' ' + new Date(msOf(R.ymd, tDep)).toLocaleDateString('cs-CZ', {timeZone: 'Europe/Prague', weekday: 'short', day: 'numeric', month: 'numeric'});
 return 'Jedu ' + D.lineText(L0) + ' z ' + D.stName(D.pl.get(r0.p.s[r0.bi]).st) + day + ' v ' + MG.hm(tDep) + ', budu v ' + D.stName(D.pl.get(rN.p.s[rN.ai]).st) + ' v ' + MG.hm(tArr + dN) + (dN ? ' (zpoždění ' + dN + ' min)' : '') + '. Sleduj živě v mhdGO:';
}

export async function shareConn(R, c) {
 const url = shareLink(R, c); if (!url) return;
 const text = shareText(R, c);
 try {
  if (navigator.share) await navigator.share({title: 'mhdGO', text, url});
  else { await navigator.clipboard.writeText(text + ' ' + url); MG.toast && MG.toast('Odkaz na cestu zkopírován', 3000); }
 } catch (e) { if (e && e.name !== 'AbortError') { try { await navigator.clipboard.writeText(text + ' ' + url); MG.toast && MG.toast('Odkaz na cestu zkopírován', 3000); } catch (_) {} } }
}

/* příjemce: spojení se složí přímo ze sdílených jízd (vzor, spoj, nástup, výstup) – ověří se podle linky, zastávky a času,
   takže při jiných datech jízdních řádů se nepoužije a spojení se hledá znovu */
export function rebuildConn(R, sig, x) {
 if (!R || !R.n || !Array.isArray(x) || x.length !== sig.length) return null;
 const n = R.n, legs = [];
 for (let k = 0; k < x.length; k++) {
  const [pi, j, dOff, prof, bi, ai] = x[k], p = D.pt.get(pi);
  if (!p || !p.T || j * 3 >= p.T.length || !p.dep[prof] || ai >= p.s.length || bi >= ai) return null;
  const pb = D.pl.get(p.s[bi]), pa = D.pl.get(p.s[ai]); if (!pb || !pa) return null;
  const sb = n.stIdx.get(pb.st), sa = n.stIdx.get(pa.st); if (sb == null || sa == null) return null;
  const l = {p, j, day: R.qday + dOff, prof, bi, ai, from: sb, to: sa};
  const g = rideSig(R, l); if (g[0] !== sig[k][0] || g[1] !== sig[k][1] || Math.abs(g[2] - sig[k][2]) >= 1) return null;
  const prev = legs[legs.length - 1];
  if (prev && prev.to !== sb) { const d = MG.dist(n.lat[prev.to], n.lon[prev.to], n.lat[sb], n.lon[sb]); legs.push({walk: true, from: prev.to, to: sb, dist: d, dur: Math.max(1, Math.ceil(d / 66))}); }
  legs.push(l);
 }
 const r0 = legs[0], rN = legs[legs.length - 1], dep = C.legTimes(R, r0).dep;
 return {legs, arr: C.legTimes(R, rN).arr, egress: 0, end: rN.to, rounds: x.length, dep, rideDep: dep, acc: [r0.from, 0], board: r0.from,
  key: legs.filter(l => !l.walk).map(l => l.p.i + ':' + l.j).join('|')};
}

/* příjemce: spojení se znovu najde (ze stejné zastávky, ve stejný čas) a otevře se jeho detail */
export function openShared(o, nav) {
 const pt = s => ({kind: 'stop', name: s.n, lat: s.a, lon: s.o, st: s.s});
 nav.setSearch(s => ({...s, mode: 'conn', from: pt(o.f), to: pt(o.t), when: {ymd: o.d, t: Math.max(0, o.r[0][2] - 1)}, res: null, sel: 0, filt: {}, walkOnly: false, pick: {r: o.r, x: o.x}, shared: true, go: Date.now()}));
 nav.setTab('search');
}
