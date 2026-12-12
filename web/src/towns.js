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
  for (const s of st) {
   if (!(s.ok >= 0)) continue;                                 /* zastávky v zahraničí */
   const parts = s.name.split(',').map(clean), town = parts[0];
   if (!town || (parts.length === 1 && RAIL.test(town))) continue;
   let t = T.get(town); if (!t) T.set(town, t = {kind: 'town', name: town, n: 0, la: 0, lo: 0, ok: s.ok}); t.n++; t.la += s.lat; t.lo += s.lon;
   if (parts.length >= 3 && parts[1] && !RAIL.test(parts[1])) {
    const k = town + '|' + parts[1]; let q = Q.get(k);
    if (!q) Q.set(k, q = {kind: 'part', name: parts[1], town, n: 0, la: 0, lo: 0, ok: s.ok}); q.n++; q.la += s.lat; q.lo += s.lon;
   }
  }
  IDX = [...T.values(), ...[...Q.values()].filter(q => q.name !== q.town)].map(x => ({kind: x.kind, name: x.name, town: x.town || '', n: x.n, ok: x.ok, lat: x.la / x.n, lon: x.lo / x.n, f: MG.fold(x.name), ft: x.town ? MG.fold(x.town) : ''}));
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
