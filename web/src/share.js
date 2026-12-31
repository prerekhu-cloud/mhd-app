/* sdílení cesty: odkaz přímo do mhdGO, který u příjemce otevře stejné spojení s živým zpožděním.
   V odkazu cesty jsou jen zastávky a spoje; odkaz hledání nese odkud a kam (Moje poloha jako adresa). */
import {brandA} from './i18n.js';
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
 return baseUrl() + '?cesta=' + b64(JSON.stringify(o));
}
export function parseShare(s) {
 try { const o = JSON.parse(unb64(s)); return o && o.v === 1 && o.f && o.t && Array.isArray(o.r) && o.r.length ? o : null; } catch (_) { return null; }
}

/* texty sdílení jako celé věty se zástupnými místy {n} – překládají se v jazyce aplikace (i18n.js → MG.t) */
const T = s => (MG.t ? MG.t(s) : s);
const fmt = (s, ...a) => T(s).replace(/\{(\d+)\}/g, (x, n) => a[n] != null ? a[n] : x);
/* „Jedu linkou 201 z …“, „vlakem R 506“, „metrem B“ */
const goTpl = L => L.k === 'vlak' ? 'Jedu vlakem {0} z {1}{2} v {3}.' : L.k === 'metro' ? 'Jedu metrem {0} z {1}{2} v {3}.' : L.k === 'lan' ? 'Jedu lanovkou {0} z {1}{2} v {3}.' : L.k === 'lod' ? 'Jedu lodí {0} z {1}{2} v {3}.' : 'Jedu linkou {0} z {1}{2} v {3}.';

/* „Jedu vlakem S9 z Opava východ v 15:42. V Ostrava-Třebovice budu v 16:10 (zpoždění 3 min).“ */
export function shareText(R, c) {
 const rides = c.legs.filter(l => !l.walk), lv = C.connLive(R, c);
 const r0 = rides[0], rN = rides[rides.length - 1], dN = lv[lv.length - 1] && lv[lv.length - 1].x && lv[lv.length - 1].x.d >= 1 ? Math.round(lv[lv.length - 1].x.d) : 0;
 const L0 = D.ln.get(r0.p.l), tDep = C.legTimes(R, r0).dep, tArr = C.legTimes(R, rN).arr;
 return fmt(goTpl(L0), D.lineText(L0), D.stName(D.pl.get(r0.p.s[r0.bi]).st), dayTxt(R.ymd, tDep), MG.hm(tDep)) + ' '
  + fmt(dN ? 'V {0} budu v {1} (zpoždění {2} min).' : 'V {0} budu v {1}.', D.stName(D.pl.get(rN.p.s[rN.ai]).st), MG.hm(tArr + dN), dN) + ' ' + T('Sleduj živě v mhdGO:');
}
const dayTxt = (ymd, t) => ymd === C.clk().ymd && t < 1440 ? '' : ' ' + new Date(msOf(ymd, t)).toLocaleDateString(MG.locale ? MG.locale() : 'cs-CZ', {timeZone: 'Europe/Prague', weekday: 'short', day: 'numeric', month: 'numeric'});
const baseUrl = () => /^https?:$/.test(location.protocol) && !/claude|localhost|127\.0\.0\.1/.test(location.host) ? location.origin + location.pathname.replace(/[^/]*$/, '') : APP;
async function send(text, url, done) {
 try {
  if (navigator.share) await navigator.share({title: brandA() + 'GO', text, url});
  else { await navigator.clipboard.writeText(text + ' ' + url); MG.toast && MG.toast(done, 3000); }
 } catch (e) { if (e && e.name !== 'AbortError') { try { await navigator.clipboard.writeText(text + ' ' + url); MG.toast && MG.toast(done, 3000); } catch (_) {} } }
}

/* sdílení celého hledání: odkud, kam a kdy. „Moje poloha“ se nahradí adresou (příjemce by jinak hledal ze své polohy),
   Moje místa skutečným názvem místa místo „Domů“ */
async function sharePlace(p) {
 if (!p) return null;
 const o = {a: +(+p.lat).toFixed(5), o: +(+p.lon).toFixed(5)};
 if (p.kind === 'town' || p.kind === 'part') return {...o, n: p.name, k: p.kind, tw: p.town || undefined, pt: p.part || undefined};
 if (p.st != null && D.st.has(p.st)) return {...o, n: D.stName(p.st), s: p.st};
 let n = p.kind === 'me' ? null : p.kind === 'fav' ? (p.sub || null) : p.name;
 if (!n) n = await C.revAddr(+p.lat, +p.lon);
 if (!n) { const ns = await C.nearestStops(+p.lat, +p.lon, 1, 1500); n = ns.length ? fmt('poblíž zastávky {0}', ns[0][1].name) : T('místo na mapě'); }
 return {...o, n};
}
export async function shareSearch(S, R) {
 if (!S || !S.to) return;
 const from = S.from && isFinite(S.from.lat) ? S.from : await C.mePoint();
 const [f, t] = await Promise.all([sharePlace(from), sharePlace(S.to)]);
 if (!f || !t) { MG.toast && MG.toast('Hledání nejde sdílet – chybí odkud nebo kam', 3000); return; }
 const ymd = R ? R.ymd : S.when ? S.when.ymd : C.clk().ymd, tm = R && R.qt != null ? R.qt : S.when ? S.when.t : Math.ceil(C.clk().m);
 const o = {v: 1, f, t, d: ymd, m: Math.round(tm)};
 const url = baseUrl() + '?hledat=' + b64(JSON.stringify(o));
 const text = fmt('Spojení {0} → {1},{2} odjezd od {3}.', f.n, t.n, dayTxt(ymd, tm), MG.hm(tm)) + ' ' + T('Podívej se v mhdGO:');
 await send(text, url, 'Odkaz na hledání zkopírován');
}
export function parseSearchShare(s) {
 try { const o = JSON.parse(unb64(s)); return o && o.v === 1 && o.f && o.t && isFinite(o.f.a) && isFinite(o.t.a) ? o : null; } catch (_) { return null; }
}
/* příjemce: stejné hledání; když už sdílený čas uplynul (víc než 15 minut), hledá se od teď */
export function openSearchShared(o, nav) {
 const pt = s => s.k ? {kind: s.k, name: s.n, lat: s.a, lon: s.o, town: s.tw, part: s.pt} : s.s != null ? {kind: 'stop', name: s.n, lat: s.a, lon: s.o, st: s.s} : {kind: 'addr', name: s.n, lat: s.a, lon: s.o};
 const c = C.clk(), past = o.d < c.ymd || (o.d === c.ymd && (o.m || 0) < c.m - 15);
 nav.setSearch(s => ({...s, mode: 'conn', from: pt(o.f), to: pt(o.t), when: past || !o.d ? null : {ymd: o.d, t: o.m || 0}, res: null, sel: 0, filt: {}, walkOnly: false, pick: null, shared: false, go: Date.now()}));
 nav.setTab('search');
 if (past) MG.toast && MG.toast(fmt('Sdílené hledání bylo na {0} – ukazuji spojení od teď', MG.hm(o.m || 0)), 4500);
}

export async function shareConn(R, c) {
 const url = shareLink(R, c); if (!url) return;
 await send(shareText(R, c), url, 'Odkaz na cestu zkopírován');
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

/* spojení mimo ČR: text jako u českých cest a odkaz na stejné hledání (příjemce dostane i živý stav z Transitous) */
export async function shareEu(it, from, to, hmTz) {
 const r0 = it.rides[0], rN = it.rides[it.rides.length - 1]; if (!r0) return;
 const [f, t] = await Promise.all([sharePlace(from || r0.from), sharePlace(to || rN.to)]);
 if (!f || !t) return;
 const p = MG.pragueParts(new Date(new Date(it.dep).getTime() - 60000));
 const url = baseUrl() + '?hledat=' + b64(JSON.stringify({v: 1, f, t, d: p.ymd, m: p.h * 60 + p.mi}));
 const dN = rN.rt && rN.dArr >= 1 ? rN.dArr : 0;
 const text = fmt(goTpl(r0.L), r0.L.lab || r0.L.n, r0.from.name, '', hmTz(r0.dep, r0.from.tz)) + ' ' + fmt(dN ? 'V {0} budu v {1} (zpoždění {2} min).' : 'V {0} budu v {1}.', rN.to.name, hmTz(rN.arr, rN.to.tz), dN) + ' ' + T('Podívej se v mhdGO:');
 await send(text, url, 'Odkaz na cestu zkopírován');
}
