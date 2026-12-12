/* obce a jejich části z názvů zastávek CIS JŘ („Opava, Kateřinky, škola“ → obec Opava, část Kateřinky).
   Slouží počasí: hledá se podle měst a čtvrtí, ne podle zastávek, a název obce je vždy po ruce (i bez internetu). */
import {MG, D} from './core.js';

let IDX = null, P = null;
const RAIL = /(zast[áa]vka|n[áa]dra[žz][íi]|hl\.\s?n\.|\bžst\.?|\bzast\.|\bodb\.|seřaďovací|\bAbzw\b)/i;
const clean = x => x.replace(/\s*\[[^\]]*\]/g, '').trim();

export function townIdx() {
 if (IDX) return Promise.resolve(IDX);
 if (P) return P;
 P = D.loadIdx().then(st => {
  const T = new Map(), Q = new Map();
  const addT = (town, s) => { let t = T.get(town); if (!t) T.set(town, t = {kind: 'town', name: town, n: 0, la: 0, lo: 0, ok: s.ok, gs: []}); t.n++; t.la += s.lat; t.lo += s.lon; t.gs.push(s.g); };
  const addQ = (q, s) => { q.n++; q.la += s.lat; q.lo += s.lon; q.gs.push(s.g); };
  const single = [];
  for (const s of st) {
   if (!(s.ok >= 0)) continue;                                 /* zastávky v zahraničí */
   const parts = s.name.split(',').map(clean), town = parts[0];
   if (!town) continue;
   if (parts.length === 1) { single.push(s); continue; }
   addT(town, s);
   if (parts.length >= 3 && parts[1] && !RAIL.test(parts[1])) {
    const k = town + '|' + parts[1]; let q = Q.get(k);
    if (!q) Q.set(k, q = {kind: 'part', name: parts[1], town, n: 0, la: 0, lo: 0, ok: s.ok, gs: []}); addQ(q, s);
   }
  }
  /* „Obec, Část“ (dvoudílný název) je hlavní zastávka části obce – patří k ní taky */
  for (const s of st) {
   if (!(s.ok >= 0)) continue; const parts = s.name.split(',').map(clean);
   if (parts.length !== 2) continue; const q = Q.get(parts[0] + '|' + parts[1]); if (q) addQ(q, s);
  }
  /* jednodílné názvy (hlavně železniční stanice: „Opava východ“, „Ostrava-Svinov“, „Ostrava hl.n.“) patří k obci,
     jejíž název je na začátku, a případně k její části („Svinov“); jinak jsou samostatnou obcí */
  for (const s of single) {
   const nm = clean(s.name); let town = null;
   const cuts = [nm.length]; for (let i = nm.length - 1; i > 1; i--) if (nm[i] === ' ' || nm[i] === '-') cuts.push(i);
   for (const c of cuts) { const cand = nm.slice(0, c).trim(); if (T.has(cand)) { town = cand; break; } }
   if (town) {
    addT(town, s);
    const rest = nm.slice(town.length).replace(/^[\s-]+/, '').trim(), q = rest && Q.get(town + '|' + rest);
    if (q) addQ(q, s);
   } else if (!RAIL.test(nm)) addT(nm, s);
  }
  IDX = [...T.values(), ...[...Q.values()].filter(q => q.name !== q.town)].map(x => ({kind: x.kind, name: x.name, town: x.town || '', n: x.n, ok: x.ok, gs: x.gs, lat: x.la / x.n, lon: x.lo / x.n, f: MG.fold(x.name), ft: x.town ? MG.fold(x.town) : ''}));
  return IDX;
 });
 return P;
}

/* hledání obce / části obce: shoda začátku slova, větší obce a bližší místa dopředu */
export async function findTowns(q, n, ref) {
 const idx = await townIdx(), f = MG.fold(q).replace(/,/g, ' ').replace(/\s+/g, ' ').trim(); if (!f) return [];
 const words = f.split(' '), out = [];
 for (const t of idx) {
  const hay = t.f + ' ' + t.ft;
  let sc;
  if (t.f === f) sc = 8; else if (t.f.startsWith(f)) sc = 6; else if (t.f.includes(' ' + f)) sc = 4.5;
  else if (words.every(w => hay.includes(w))) sc = 3.5; else continue;
  sc += Math.min(2.2, Math.log10(1 + t.n) * .9) - (t.kind === 'part' ? .6 : 0);
  if (ref && isFinite(ref.lat)) sc -= Math.log10(1 + MG.dist(ref.lat, ref.lon, t.lat, t.lon) / 30000) * .8;
  out.push([sc, t]);
 }
 out.sort((a, b) => b[0] - a[0]);
 return out.slice(0, n || 8).map(x => x[1]);
}

/* obec a část obce pro souřadnice – podle nejbližších zastávek (hlasování) */
export async function townAt(lat, lon) {
 const st = await D.loadIdx(), near = [];
 for (const s of st) {
  if (!(s.ok >= 0) || Math.abs(s.lat - lat) > .03 || Math.abs(s.lon - lon) > .045) continue;
  const d = MG.dist(lat, lon, s.lat, s.lon); if (d < 2500) near.push([d, s]);
 }
 near.sort((a, b) => a[0] - b[0]);
 const votes = new Map(), parts = new Map();
 for (const [d, s] of near.slice(0, 8)) {
  const p = s.name.split(',').map(clean); if (p.length === 1 && RAIL.test(p[0])) continue;
  const w = 1 / (60 + d);
  votes.set(p[0], (votes.get(p[0]) || 0) + w);
  if (p.length >= 3 && !RAIL.test(p[1])) parts.set(p[0] + '|' + p[1], (parts.get(p[0] + '|' + p[1]) || 0) + w);
 }
 if (!votes.size) return null;
 const city = [...votes].sort((a, b) => b[1] - a[1])[0][0];
 const pt = [...parts].filter(([k]) => k.startsWith(city + '|')).sort((a, b) => b[1] - a[1])[0];
 /* část obce jen když jsou nejbližší zastávky opravdu v ní (u centra města zůstane jen město) */
 const part = pt && pt[1] > votes.get(city) * .5 ? pt[0].split('|')[1] : '';
 return {city, part};
}

/* zastávky obce nebo její části – pro hledání spojení „z obce“ / „do obce“ (jako v IDOS: nastoupit lze kdekoli v obci) */
export async function townStops(pt) {
 if (!pt || (pt.kind !== 'town' && pt.kind !== 'part')) return null;
 const idx = await townIdx(), town = pt.kind === 'part' ? pt.town : (pt.town || pt.tname || pt.name), nm = pt.kind === 'part' ? (pt.part || pt.tname) : town;
 const t = idx.find(x => x.kind === pt.kind && x.name === nm && (pt.kind === 'town' || x.town === town));
 return t ? t.gs : null;
}
