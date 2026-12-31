/* 3D modely vozidel pro mapu – vlastní, generované přímo v aplikaci (glTF 2.0 / GLB → blob URL pro map.addModel).
   Jsou ilustrační: tvar a nátěr odpovídají druhu vozidla a dopravci / městu, ale nejde o konkrétní typy vozů;
   nemají čísla ani nápisy. Osy: Y nahoru, předek na +Z, pravý bok (dveře) na −X, počátek uprostřed na zemi, metry. */

const hex = h => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(c => Math.pow(c / 255, 2.2)); };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/* výška trolejového drátu nad zemí (m): sběrače / pantografy sahají přesně do ní (3D mapa kreslí drát ve stejné výšce) */
export const WIRE_H = {trol: 5.5, tram: 5.6, rail: 5.6};
/* je spoj vlaku elektrický? (trakce.js podle elektrizace tratí z OSM) – true / false / null = nevíme */
let ELEC = () => null;
export const setElec = (f) => { ELEC = f; };

/* ---------- nátěry ---------- */
const W_ = '#f4f5f7', FR = '#1b1f24';
export const LIVERIES = {
 def: {body: W_, lower: '#7f8994', stripe: '#aab2bb', roof: '#e3e6ea', frame: FR, front: '#7f8994'},
 regio: {body: W_, lower: '#5b6f86', stripe: '#8fa3b8', roof: '#e3e6ea', frame: FR, front: '#5b6f86'},
 praha: {body: '#f4f1e8', lower: '#c8102e', stripe: '#c8102e', roof: '#e6e4de', frame: FR, front: '#c8102e'},          /* DPP: červená, bílá, krémová */
 brno: {body: '#f3e9cf', lower: '#d2232a', stripe: '#d2232a', roof: '#e9e2cf', frame: FR, front: '#d2232a'},           /* DPMB: červená, bílá, krémová */
 ostrava: {body: '#ffffff', lower: '#00a3b4', stripe: '#1f4f9e', roof: '#eef0f2', frame: '#101214', front: '#1f4f9e'},  /* DPO: tyrkysová, modrá, černá, bílá */
 plzen: {body: '#ffffff', lower: '#1e8a3c', stripe: '#f2c400', roof: '#eef0f2', frame: FR, front: '#1e8a3c'},          /* PMDP: zelená, žlutá, bílá */
 pardubice: {body: '#ffffff', lower: '#d0202e', stripe: '#1b2a5c', roof: '#eef0f2', frame: FR, front: '#1b2a5c'},      /* DPmP: červená, bílá, tmavě modrá */
 hk: {body: '#ffffff', lower: '#f3c00f', stripe: '#d0202e', roof: '#eef0f2', frame: FR, front: '#f3c00f'},             /* DPmHK: žlutá, červená, bílá */
 olomouc: {body: '#ffffff', lower: '#d0202e', stripe: '#1d5fb4', roof: '#eef0f2', frame: FR, front: '#d0202e'},        /* DPMO: červená, bílá, modrá */
 opava: {body: '#ffffff', lower: '#d0202e', stripe: '#d0202e', roof: '#eef0f2', frame: FR, front: '#d0202e'},          /* MDPO: červená, bílá */
 most: {body: '#ffffff', lower: '#1d4f9c', stripe: '#f08a1c', roof: '#eef0f2', frame: FR, front: '#1d4f9c'},           /* DPmML: bílá, modrá, oranžová */
 decin: {body: '#f6f1e2', lower: '#c8102e', stripe: '#c8102e', roof: '#ebe7dc', frame: FR, front: '#c8102e'},          /* DPD: červená, krémově bílá */
 kv: {body: '#ffffff', lower: '#2e8b3e', stripe: '#d0202e', roof: '#eef0f2', frame: FR, front: '#2e8b3e'},             /* DPKV: bílá, zelená, červená */
 jihlava: {body: '#ffffff', lower: '#d0202e', stripe: '#d0202e', roof: '#eef0f2', frame: FR, front: '#d0202e'},        /* DPMJ: bílá, červená */
 arriva: {body: '#f2f7f7', lower: '#00a6b3', stripe: '#00a6b3', roof: '#e3e9ea', frame: FR, front: '#00a6b3'},
 cd: {body: '#f2f4f7', lower: '#1c3f94', stripe: '#4fa8e0', roof: '#a3abb4', frame: '#16202c', front: '#1c3f94'},      /* České dráhy */
 rj: {body: '#ffd200', lower: '#ffd200', stripe: '#1b1b1b', roof: '#8f969c', frame: '#1b1b1b', front: '#ffd200'},      /* RegioJet */
 le: {body: '#202224', lower: '#202224', stripe: '#c9a23a', roof: '#55595e', frame: '#0c0c0c', front: '#202224'},      /* Leo Express */
 metro: {body: '#d5d9de', lower: '#5d6670', stripe: '#808891', roof: '#b9bec4', frame: '#1a1d21', front: '#808891'}
};
const CITY = {'Praha': 'praha', 'Brno': 'brno', 'Ostrava': 'ostrava', 'Plzeň': 'plzen', 'Pardubice': 'pardubice', 'Hradec Králové': 'hk', 'Olomouc': 'olomouc', 'Opava': 'opava',
 'Most': 'most', 'Litvínov': 'most', 'Děčín': 'decin', 'Karlovy Vary': 'kv', 'Jihlava': 'jihlava'};

/* druh, nátěr a složení vozidla (články / vozy od čela) pro linku a spoj.
   Počet článků a vozů: v Praze podle evidenčního čísla vozu z živých dat (tramvaje 15T, 14T, KT8, soupravy T3,
   kloubové autobusy DPP), jinde typické vozidlo města; vlaky podle kategorie a dopravce (jednotka nebo lokomotiva s vozy). */
const sec = (v, len, gap) => ({v, len, gap: gap || 0});
const nf3 = () => [sec('head', 10.6), sec('midp', 10.2), sec('head', 10.6)];
const nf5 = () => [sec('head', 8.4), sec('mid', 4.6), sec('midp', 5.4), sec('mid', 4.6), sec('head', 8.4)];
const t3x2 = () => [sec('t3', 15.1, .9), sec('t3', 15.1)];
const emu = (n, len) => Array.from({length: n}, (_, i) => sec(i === 0 || i === n - 1 ? 'head' : 'mid', len || 24, .7));
const mix = (t) => { let h = 2166136261; for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619); h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); return (h ^ (h >>> 15)) >>> 0; };
const locoTrain = (n) => [sec('loco', 18.9, .8)].concat(Array.from({length: n}, () => sec('car', 26.4, .8)));
/* pos = poloha vozidla [lat, lon], el = trakce známá předem (průlet) */
export function vehicleSpec(L, p, j, live, pos, el0) {
 if (!L) return null;
 const ag = (p && p.a != null && L.a && L.a[p.a] ? [L.a[p.a]] : L.a || []).join(' | ');
 const cityN = String(L.city || '').replace(/,$/, ''), city = CITY[cityN] || '', plate = live && live.plate ? parseInt(live.plate, 10) || 0 : 0;
 const dpp = /hl\.\s?m\.\s?Prahy/i.test(ag) || cityN === 'Praha';
 const mk = (kind, liv, secs, o) => Object.assign({kind, liv, secs, len: secs.reduce((x, c) => x + c.len + c.gap, 0)}, o || {});
 if (L.k === 'metro') { const c = /^#[0-9a-f]{6}$/i.test(L.c || '') ? L.c : '#808891'; return mk('metro', 'metro', emu(5, 19.3).map(x => (x.gap = .9, x)), {tint: c}); }
 if (L.k === 'vlak') {
  const liv = /RegioJet/i.test(ag) ? 'rj' : /arriva/i.test(ag) ? 'arriva' : /Leo Express/i.test(ag) ? 'le' : 'cd';
  const num = String((p && p.n && p.n[j || 0]) || (live && live.num) || ''), cat = String(L.cat || (live && live.cat) || (num && +num < 2000 ? 'R' : ''));
  const el = el0 != null ? el0 : ELEC(p, pos || (live && isFinite(live.lat) ? [live.lat, live.lon] : null), live && live.num);
  /* za hranicí o trakci nevíme: dálkové vlaky a příměstské S jsou elektrické, místní vlaky raději bez pantografu */
  const dsl = el === false || (el == null && !!L.eu && !/^\s*(S\s?\d|S-?Bahn|SC|IC|EC|ICE|TGV|AVE|RJ|NJ|EN|ES|WB|FR|FA|EIP|EIC|TLK|THA|ESD|Eurostar|Lyria|OUI|IR)/i.test(String(L.lab || L.n || ''))), h = mix(num || String(L.n || '') + String(L.i || ''));
  const U = (ps, len, gap) => ps.map(v => sec(v, len, gap == null ? .7 : gap));
  const longCat = /^(Ex|EC|IC|EN|NJ|rj|RJ|LE|SC)/.test(cat) || (!!L.eu && /^\s*(IC|EC|ICE|TGV|AVE|RJ|NJ|EN|EIP|EIC|TLK|WB|FR|THA|ESD|Eurostar|OUI)/i.test(String(L.lab || L.n || ''))), R = /^(R|RE)\b/.test(cat), Sp = /^Sp\b/.test(cat);
  /* poloha první zastávky (CityElefant jezdí hlavně kolem Prahy, Brna a Ostravy) */
  let ll = null; try { const D = MGD(), A = D && p && p.s && p.s.length && D.pl.get(p.s[0]); if (A) ll = [A.lat, A.lon]; } catch (_) {}
  const nearC = (la, lo, km) => !!ll && dist(ll[0], ll[1], la, lo) < km * 1000;
  let far = false;
  if (!cat) {
   /* bez kategorie: podle vzdálenosti zastávek (dálkový vlak staví zřídka) */
   try { if (p && p.s && p.s.length > 2) { const a = p.s[0], b = p.s[p.s.length - 1], D = MGD(); if (D) { const A = D.pl.get(a), B = D.pl.get(b); if (A && B) far = dist(A.lat, A.lon, B.lat, B.lon) / (p.s.length - 1) > 9000; } } } catch (_) {}
  }
  /* typ soupravy: kategorie, dopravce, elektrizace trati a číslo vlaku (stálé přiřazení pro stejný vlak) */
  let secs;
  if (/^SC/.test(cat) && !dsl) secs = U(['pen', 'penm', 'penp', 'penm', 'penp', 'penm', 'pen'], 26);
  else if (liv === 'le' && !dsl && (longCat || R || !cat)) secs = U(['fl', 'flm', 'flp', 'flm', 'fl'], 21.4, .3);
  else if (longCat || far || (liv === 'rj' && !/^(Os|Sp)\b/.test(cat))) secs = locoTrain(far ? 5 : 7);
  else if (R) secs = dsl ? (h % 3 === 0 ? U(['sh', 'sh'], 25.4) : locoTrain(3)) : liv === 'cd' && h % 4 === 0 ? U(['pan', 'panm', 'pan'], 26.3) : locoTrain(liv === 'arriva' ? 4 : 5);
  else if (dsl) {
   /* osobní a spěšné vlaky na neelektrizovaných tratích: motorové vozy a jednotky */
   if (liv !== 'cd') secs = U(Sp ? ['rs1', 'rs1'] : ['rs1'], 25.5);
   else { const k = h % 20; secs = k < 7 ? U(Sp || h % 3 === 0 ? ['rb', 'rb'] : ['rb'], 14) : k < 12 ? U(['rs'], 25.2) : k < 16 ? U(['nv', 'nv'], 14.2) : U(Sp ? ['sh', 'sh'] : ['sh'], 25.4); }
  } else {
   /* elektrizované: patrové CityElefanty kolem Prahy, Brna a Ostravy, jinde RegioPanter */
   const ce = liv === 'cd' && (nearC(50.083, 14.435, 60) ? h % 5 !== 0 : (nearC(49.195, 16.608, 40) || nearC(49.835, 18.29, 40)) && h % 2 === 0);
   secs = ce ? U(['dd', 'ddm', 'dd'], 26.6) : liv === 'cd' ? (Sp ? U(['pan', 'panm', 'pan'], 26.3) : U(['pan', 'pan'], 27)) : emu(Sp ? 3 : 2);
  }
  return mk((secs[0].v === 'loco' || secs.length > 3 ? 'trainl' : 'train') + (dsl ? 'd' : ''), liv, secs, dsl ? {dsl: true} : null);
 }
 if (L.k === 'tram') {
  let secs = cityN === 'Brno' ? nf5() : nf3();
  if (dpp && plate) secs = plate >= 9101 && plate <= 9199 ? nf5() : plate >= 9001 && plate <= 9099 ? nf3() : plate >= 7000 && plate <= 8999 ? t3x2() : nf3();
  else if (cityN === 'Brno' && plate) secs = plate >= 1900 && plate <= 1999 ? nf5() : plate >= 1500 && plate <= 1699 ? t3x2() : nf3();
  return mk('tram', city || 'def', secs);
 }
 if (L.k === 'trol') return mk('trol', city || 'def', [sec('solo', 12)], {poles: true});
 if (L.k === 'mhd') return mk('bus', city || 'def', dpp && plate >= 6000 && plate <= 6999 ? [sec('a1', 11.2), sec('a2', 7)] : [sec('solo', 12)]);
 if (L.k === 'regio' || L.k === 'mezi') return mk('coach', /arriva/i.test(ag) ? 'arriva' : /RegioJet/i.test(ag) ? 'rj' : 'regio', [sec('solo', 12.2)]);
 return null;
}
let MGD = () => (typeof window !== 'undefined' && window.MG && window.MG.D) || null;
const dist = (a, b, c, d) => { const R = 6371000, p = Math.PI / 180, x = (d - b) * p * Math.cos((a + c) / 2 * p), y = (c - a) * p; return Math.hypot(x, y) * R; };
/* identifikátor modelu: druh.nátěr.článek~délka(dm)[U = sběrače nahoře] */
export const modelId = (s, c, up) => s.kind + '.' + s.liv + (s.tint ? s.tint.slice(1) : '') + '.' + c.v + '~' + Math.round(c.len * 10) + (up ? 'U' : '');

/* ---------- stavba sítě ---------- */
function Mesh() {
 const G = new Map();
 const grp = m => { let g = G.get(m); if (!g) G.set(m, g = {p: [], n: [], i: []}); return g; };
 const push = (m, vs, ns) => { const g = grp(m), b = g.p.length / 3; for (let k = 0; k < vs.length; k++) { g.p.push(vs[k][0], vs[k][1], vs[k][2]); g.n.push(ns[k][0], ns[k][1], ns[k][2]); } return b; };
 const fn = (a, b, c) => { const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]; const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const l = Math.hypot(n[0], n[1], n[2]) || 1; return [n[0] / l, n[1] / l, n[2] / l]; };
 const M = {
  G,
  /* pořadí vrcholů vždy proti směru hodin při pohledu zvenku (podle zadané normály) – kvůli osvětlení oboustranných ploch */
  quad(m, a, b, c, d, ns) { const f = fn(a, b, c), n = ns || [f, f, f, f], k = push(m, [a, b, c, d], n); const fl = f[0] * n[0][0] + f[1] * n[0][1] + f[2] * n[0][2] < 0;
   if (fl) grp(m).i.push(k, k + 2, k + 1, k, k + 3, k + 2); else grp(m).i.push(k, k + 1, k + 2, k, k + 2, k + 3); },
  tri(m, a, b, c, ns) { const f = fn(a, b, c), n = ns || [f, f, f], k = push(m, [a, b, c], n); if (f[0] * n[0][0] + f[1] * n[0][1] + f[2] * n[0][2] < 0) grp(m).i.push(k, k + 2, k + 1); else grp(m).i.push(k, k + 1, k + 2); },
  /* kvádr: střed, rozměry; volitelně natočený kolem osy X o úhel (pro tyče sběračů a ramena pantografu) */
  box(m, c, s, rx) {
   const hx = s[0] / 2, hy = s[1] / 2, hz = s[2] / 2, co = Math.cos(rx || 0), si = Math.sin(rx || 0);
   const P = (x, y, z) => [c[0] + x, c[1] + y * co - z * si, c[2] + y * si + z * co];
   const v = [P(-hx, -hy, -hz), P(hx, -hy, -hz), P(hx, hy, -hz), P(-hx, hy, -hz), P(-hx, -hy, hz), P(hx, -hy, hz), P(hx, hy, hz), P(-hx, hy, hz)];
   const cc = P(0, 0, 0);
   [[0, 1, 2, 3], [5, 4, 7, 6], [4, 0, 3, 7], [1, 5, 6, 2], [3, 2, 6, 7], [4, 5, 1, 0]].forEach(f => {
    const a = v[f[0]], b = v[f[1]], c2 = v[f[2]], d = v[f[3]]; let nn = fn(a, b, c2);
    const fc = [(a[0] + c2[0]) / 2 - cc[0], (a[1] + c2[1]) / 2 - cc[1], (a[2] + c2[2]) / 2 - cc[2]];
    if (nn[0] * fc[0] + nn[1] * fc[1] + nn[2] * fc[2] < 0) nn = [-nn[0], -nn[1], -nn[2]];
    M.quad(m, a, b, c2, d, [nn, nn, nn, nn]);
   });
  },
  /* kolo: válec podél osy X */
  wheel(m, c, r, w, hub) {
   const N = 14, x0 = c[0] - w / 2, x1 = c[0] + w / 2, out = c[0] >= 0 ? x1 : x0;
   for (let k = 0; k < N; k++) {
    const a0 = k / N * Math.PI * 2, a1 = (k + 1) / N * Math.PI * 2, y0 = c[1] + Math.cos(a0) * r, z0 = c[2] + Math.sin(a0) * r, y1 = c[1] + Math.cos(a1) * r, z1 = c[2] + Math.sin(a1) * r;
    const n0 = [0, Math.cos(a0), Math.sin(a0)], n1 = [0, Math.cos(a1), Math.sin(a1)];
    M.quad(m, [x0, y0, z0], [x1, y0, z0], [x1, y1, z1], [x0, y1, z1], [n0, n0, n1, n1]);
    const nx = [Math.sign(out) || 1, 0, 0];
    M.tri(m, [out, c[1], c[2]], [out, y0, z0], [out, y1, z1], [nx, nx, nx]);
   }
   if (hub) { const rr = r * .45, xo = out + Math.sign(out || 1) * .005, nx = [Math.sign(out) || 1, 0, 0]; for (let k = 0; k < 10; k++) { const a0 = k / 10 * Math.PI * 2, a1 = (k + 1) / 10 * Math.PI * 2; M.tri(hub, [xo, c[1], c[2]], [xo, c[1] + Math.cos(a0) * rr, c[2] + Math.sin(a0) * rr], [xo, c[1] + Math.cos(a1) * rr, c[2] + Math.sin(a1) * rr], [nx, nx, nx]); } }
  }
 };
 return M;
}

/* obrys vozidla v půdorysu (zaoblený obdélník), body s vnější normálou; dlouhé strany jemně rozdělené */
function outline(W, H, rf, rb, step) {
 const out = [], arc = (cx, cz, r, a0, a1, side) => { const n = Math.max(3, Math.round(r * 8)); for (let k = 0; k <= n; k++) { const a = a0 + (a1 - a0) * k / n; out.push({x: cx + Math.cos(a) * r, z: cz + Math.sin(a) * r, nx: Math.cos(a), nz: Math.sin(a), side}); } };
 const line = (x0, z0, x1, z1, nx, nz, side) => { const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(L / step)); for (let k = 1; k < n; k++) out.push({x: x0 + (x1 - x0) * k / n, z: z0 + (z1 - z0) * k / n, nx, nz, side}); };
 arc(W - rf, H - rf, rf, 0, Math.PI / 2, 'F');                                     /* vpravo vpředu (x+ = levý bok) */
 line(W - rf, H, -(W - rf), H, 0, 1, 'F');
 arc(-(W - rf), H - rf, rf, Math.PI / 2, Math.PI, 'F');
 line(-W, H - rf, -W, -(H - rb), -1, 0, 'R');                                       /* pravý bok (dveře) */
 arc(-(W - rb), -(H - rb), rb, Math.PI, Math.PI * 1.5, 'B');
 line(-(W - rb), -H, W - rb, -H, 0, -1, 'B');
 arc(W - rb, -(H - rb), rb, Math.PI * 1.5, Math.PI * 2, 'B');
 line(W, -(H - rb), W, H - rf, 1, 0, 'L');
 return out;
}

/* skříň vozidla: vodorovné pásy (spodek, karoserie, linka, okna, nad okny, střecha) kolem obrysu;
   mat(bod pásu) → materiál, inset(y, z) → zúžení (sklon čela, zaoblení střechy) */
function body(M, o) {
 const P = outline(o.W, o.H, o.rf, o.rb, .2), n = P.length;
 const ins = (y, pt) => o.inset(y, pt);
 /* inset = zúžení kolmo k obrysu, shift = posun čela podélně ke středu (sklon čelního skla bez překřížení boků) */
 const at = (pt, y) => { const d = ins(y, pt), s = o.shift ? o.shift(y, pt) : 0; return [pt.x - pt.nx * d, y, pt.z - pt.nz * d - Math.sign(pt.z) * s]; };
 for (const b of o.bands) {
  for (let k = 0; k < n; k++) {
   const a = P[k], c = P[(k + 1) % n];
   const mid = {x: (a.x + c.x) / 2, z: (a.z + c.z) / 2, side: a.side === c.side ? a.side : (Math.abs(a.nz) > Math.abs(a.nx) ? a.side : c.side), y: (b.y0 + b.y1) / 2};
   const m = typeof b.mat === 'function' ? b.mat(mid) : b.mat; if (!m) continue;
   /* normála z tečny podél pásu (svisle) a tečny podél obrysu */
   const nrm = (pt) => { const A = at(pt, b.y0), B = at(pt, b.y1), a = B[0] - A[0], bb = B[1] - A[1], c = B[2] - A[2];
    const v = [pt.nx * bb, -(pt.nx * a + pt.nz * c), pt.nz * bb], l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
   M.quad(m, at(a, b.y0), at(c, b.y0), at(c, b.y1), at(a, b.y1), [nrm(a), nrm(c), nrm(c), nrm(a)]);
  }
 }
 /* střecha: vějíř ze středu (obrys je konvexní) */
 const top = o.bands[o.bands.length - 1].y1, up = [0, 1, 0], ctr = [0, top + (o.crown || 0), 0];
 for (let k = 0; k < n; k++) { const a = at(P[k], top), c = at(P[(k + 1) % n], top); M.tri('roof', ctr, c, a, [up, up, up]); }
 /* dno (při pohledu zespodu z nízkého náklonu) */
 const y0 = o.bands[0].y0, dn = [0, -1, 0];
 for (let k = 0; k < n; k++) { const a = at(P[k], y0), c = at(P[(k + 1) % n], y0); M.tri('dark', [0, y0, 0], a, c, [dn, dn, dn]); }
}

/* okna s rámy: okno / sloupek podle polohy na boku */
const near = (z, list, w) => list.some(c => Math.abs(z - c) <= w / 2);
const pillar = (z, pitch, off, w) => { const u = ((z - off) % pitch + pitch) % pitch; return u < w; };

/* ---------- jednotlivé druhy ---------- */
function busLike(M, kind, part, len, upP) {
 const coach = kind === 'coach', frontJ = part === 'a2', backJ = part === 'a1', W = 1.275, H = len / 2, hRoof = coach ? 3.3 : 3.02;
 const y = {sk: .3, lt: .5, low: .8, str: coach ? 1.12 : 1.0, win0: coach ? 1.24 : 1.12, win1: coach ? 2.62 : 2.42, ws0: .95, top: hRoof - .16};
 const doors = coach ? [H - .9, -.2] : part === 'a1' ? [H - .85, -1.0] : part === 'a2' ? [-.4] : [H - .85, .4, -H + 2.3];
 const axles = coach ? [H - 2.75, -H + 3.1] : part === 'a1' ? [H - 2.7, -H + 1.6] : part === 'a2' ? [-H + 2.1] : [H - 2.7, -H + 3.3];
 const wheelW = (z) => near(z, axles, 1.25), door = q => q.side === 'R' && near(q.z, doors, 1.2), lamp = q => Math.abs(q.x) > W - .62 && Math.abs(q.x) < W - .3;
 const J = q => (q.side === 'F' && frontJ) || (q.side === 'B' && backJ);       /* měch kloubu */
 const bands = [
  {y0: y.sk, y1: y.lt, mat: q => J(q) ? 'dark' : q.side === 'F' ? 'front' : q.side === 'B' ? 'lower' : wheelW(q.z) ? 'dark' : door(q) && !coach ? 'door' : 'lower'},
  {y0: y.lt, y1: y.low, mat: q => J(q) ? 'dark' : q.side === 'F' ? (lamp(q) ? 'light' : 'front') : q.side === 'B' ? (lamp(q) ? 'tail' : 'lower') : wheelW(q.z) ? 'dark' : door(q) ? 'door' : 'lower'},
  {y0: y.low, y1: y.str, mat: q => J(q) ? 'dark' : q.side === 'F' ? 'front' : q.side === 'B' ? 'body' : wheelW(q.z) && q.y < .95 ? 'dark' : door(q) ? 'door' : 'body'},
  {y0: y.str, y1: y.win0, mat: q => J(q) ? 'dark' : q.side === 'F' ? 'front' : door(q) ? 'door' : 'stripe'},
  {y0: y.win0, y1: y.win1, mat: q => J(q) ? 'dark' : q.side === 'F' ? 'glass' : q.side === 'B' ? (Math.abs(q.x) < W - .3 ? 'glass' : 'frame') : door(q) ? 'glass' : pillar(q.z, 1.55, 0, .16) ? 'frame' : 'glass'},
  {y0: y.win1, y1: y.win1 + .3, mat: q => J(q) ? 'dark' : q.side === 'F' ? 'dark' : door(q) ? 'frame' : 'body'},     /* nad čelním sklem prázdný (zhasnutý) panel – bez čísel */
  {y0: y.win1 + .3, y1: y.top, mat: q => J(q) ? 'dark' : 'body'},
  {y0: y.top, y1: hRoof, mat: 'roof'}
 ];
 body(M, {W, H, rf: frontJ ? .12 : .32, rb: backJ ? .12 : .28, bands, crown: .02,
  inset: (yy, q) => { let d = 0; if (yy > y.top) d += (yy - y.top) / (hRoof - y.top) * .12; if (!frontJ && q.side === 'F' && yy > y.ws0) d += (yy - y.ws0) / (hRoof - y.ws0) * .16 * Math.max(0, q.nz); return d; }});
 for (const z of axles) for (const sx of [-1, 1]) M.wheel('tire', [sx * (W - .1), .48, z], .48, .3, 'rim');
 if (kind === 'trol' && part !== 'a2') {
  M.box('equip', [0, hRoof + .17, H - 4.4], [1.5, .34, 3.4]);
  if (part === 'solo') M.box('equip', [0, hRoof + .12, -H + 3.4], [1.3, .24, 2.2]);
  /* sběrače: patka na střešní nástavbě, tyč 6,2 m šikmo dozadu; nahoře hlava (botka) přesně na drátu ve výšce WIRE_H.trol,
     stažené leží skoro vodorovně v zachycovačích vzadu na střeše */
  const up = !!upP, PL = 6.2, z0 = H - 4.6, yb = hRoof + .4, shoe = .09;
  const ang = up ? Math.asin(clamp((WIRE_H.trol - shoe - yb) / PL, .05, .9)) : 2.2 * Math.PI / 180;
  for (const sx of [-.3, .3]) {
   M.box('equip', [sx, hRoof + .27, z0 + .05], [.26, .26, .5]);
   M.box('pole', [sx, yb, z0 + .05], [.2, .14, .42]);
   M.box('pole', [sx, yb + Math.sin(ang) * PL / 2, z0 - Math.cos(ang) * PL / 2], [.09, .09, PL], ang);
   const hz = z0 - Math.cos(ang) * PL, hy = yb + Math.sin(ang) * PL;
   M.box('dark', [sx, hy + shoe / 2 - .02, hz - .08], [.13, shoe + .05, .34]);
   if (!up) M.box('dark', [sx, hRoof + .17, hz + .35], [.16, .34, .12]);
  }
 } else if (part !== 'a2') M.box('equip', [0, hRoof + .14, coach ? -3.5 : H - 4.8], [1.6, .28, coach ? 2.2 : 2.6]);
 else M.box('equip', [0, hRoof + .12, -H + 1.8], [1.4, .24, 2.0]);
}

/* článek tramvaje: head = s kabinou vpředu (vzadu kloub), mid = kloub z obou stran (midp s pantografem), t3 = klasický vůz */
function tram(M, part, len) {
 const W = 1.23, H = len / 2, hRoof = 3.35, y = {sk: .25, low: .62, str: .9, win0: 1.0, win1: 2.58, ws0: .85, top: hRoof - .16};
 const cabF = part === 'head' || part === 't3', jF = !cabF, jB = part !== 't3', t3 = part === 't3';
 const doors = part === 'head' ? [H - 1.7, -H + 2.3] : t3 ? [H - 1.5, 0, -H + 1.5] : len > 6 ? [0] : [], bog = part === 'head' ? [H - 2.6] : t3 ? [H - 3.4, -H + 3.4] : len > 6 ? [0] : [];
 const J = q => (q.side === 'F' && jF) || (q.side === 'B' && jB), dr = q => q.side === 'R' && near(q.z, doors, 1.3), endF = q => q.side === 'F' || (t3 && q.side === 'B');
 const bands = [
  {y0: y.sk, y1: y.low, mat: q => J(q) ? 'dark' : endF(q) ? (Math.abs(q.x) > W - .38 ? (q.side === 'B' ? 'tail' : 'light') : 'front') : near(q.z, bog, 2.1) ? 'dark' : dr(q) ? 'door' : 'lower'},
  {y0: y.low, y1: y.str, mat: q => J(q) ? 'dark' : endF(q) ? 'front' : dr(q) ? 'door' : 'lower'},
  {y0: y.str, y1: y.win0, mat: q => J(q) ? 'dark' : endF(q) ? 'front' : dr(q) ? 'door' : 'stripe'},
  {y0: y.win0, y1: y.win1, mat: q => J(q) ? 'dark' : endF(q) ? 'glass' : dr(q) ? 'glass' : pillar(q.z, 1.7, .3, .14) ? 'frame' : 'glass'},
  {y0: y.win1, y1: y.win1 + .26, mat: q => J(q) ? 'dark' : endF(q) ? 'dark' : 'body'},
  {y0: y.win1 + .26, y1: y.top, mat: q => J(q) ? 'dark' : 'body'},
  {y0: y.top, y1: hRoof, mat: 'roof'}
 ];
 const nose = 1.6;
 body(M, {W, H, rf: cabF ? .95 : .1, rb: t3 ? .95 : .1, bands, crown: .02,
  inset: (yy, q) => { let d = 0; if (yy > y.top) d += (yy - y.top) / (hRoof - y.top) * .14;
   const cab = q.z > 0 ? cabF : t3; if (!cab) return d;
   const ff = clamp((Math.abs(q.z) - (H - nose)) / nose, 0, 1); if (yy > y.ws0) d += (yy - y.ws0) / (hRoof - y.ws0) * .32 * ff; if (yy < y.low) d += (y.low - yy) / (y.low - y.sk) * .08 * ff; return d; }});
 for (const z of bog) M.box('dark', [0, .38, z], [2.1, .5, 2.4]);
 if (part === 'head') M.box('equip', [0, hRoof + .17, -H + 3.2], [1.4, .34, 3.0]);
 if (part === 'midp' || t3) pantograph(M, hRoof, .8, WIRE_H.tram, true, 1.6);
 else if (len > 6 && part === 'mid') M.box('equip', [0, hRoof + .17, 0], [1.4, .34, 2.6]);
}

/* pantograf: rám na čtyřech izolátorech na střeše, spodní rameno dozadu, horní rameno dopředu, nahoře smykadlo
   (sběrací lišta) přesně ve výšce drátu top; stažený leží složený na rámu */
function pantograph(M, roof, z0, top, up, wHead) {
 const yb = roof + .3, l = top - roof > 2 ? 1.75 : 1.6, head = .09, wh = wHead || 1.6;
 for (const sx of [-.42, .42]) for (const dz of [-.55, .55]) M.box('ins', [sx, roof + .15, z0 + dz], [.13, .3, .13]);
 M.box('equip', [0, yb + .03, z0], [1.05, .07, 1.5]);
 const a = up ? Math.asin(clamp((top - head - yb) / (2 * l), .05, .95)) : 5 * Math.PI / 180;
 const pz = z0 + .55, kz = pz - Math.cos(a) * l, ky = yb + Math.sin(a) * l;
 M.box('pole', [0, yb + Math.sin(a) * l / 2, pz - Math.cos(a) * l / 2], [.12, .1, l], a);
 for (const sx of [-.16, .16]) M.box('pole', [sx, ky + Math.sin(a) * l / 2, kz + Math.cos(a) * l / 2], [.07, .07, l], -a);
 const hy = ky + Math.sin(a) * l, hz = kz + Math.cos(a) * l;
 M.box('pole', [0, hy - .05, hz], [.5, .06, .1]);
 M.box('dark', [0, hy + head / 2 - .03, hz], [wh, head, .16]);
 for (const sx of [-1, 1]) M.box('dark', [sx * (wh / 2 + .12), hy - .06, hz], [.28, .06, .12]);
}

/* typy vlakových vozů (článek v identifikátoru modelu) – ilustrační tvary podle typických vozidel:
   cab 1 = stanoviště vpředu, 2 = na obou koncích; nose = délka čela (m), ws = sklon čelního skla, tp = zúžení špice,
   ws0 = výška, od které se čelo sklání, rf = zaoblení čela v půdorysu, roof = výška střechy, low = nízká podlaha,
   dd = patrový vůz, pant = pantograf na voze, ax = dvounápravový vůz bez podvozků, tilt = naklápěcí skříň, dp = rozteč oken */
const RT = {
 head: {cab: 1}, mid: {}, loco: {}, car: {},
 pen: {cab: 1, nose: 5.6, ws: 2.0, tp: .5, ws0: .75, rf: 1.38, roof: 3.75, tilt: 1, dp: 1.9},                 /* Pendolino (ČD 680) */
 penm: {roof: 3.75, tilt: 1, dp: 1.9}, penp: {roof: 3.75, tilt: 1, dp: 1.9, pant: 1},
 pan: {cab: 1, nose: 2.6, ws: 1.35, tp: .22, rf: 1.15, roof: 4.15, low: 1, pant: 1},                           /* RegioPanter (ČD 640/650) */
 panm: {roof: 4.15, low: 1},
 dd: {cab: 1, nose: 1.9, ws: .75, tp: .12, rf: .75, roof: 4.62, dd: 1, pant: 1},                               /* CityElefant (ČD 471) */
 ddm: {roof: 4.62, dd: 1},
 fl: {cab: 1, nose: 2.5, ws: 1.3, tp: .2, rf: 1.1, roof: 4.15, low: 1},                                        /* FLIRT (Leo Express 480) */
 flm: {roof: 4.15, low: 1}, flp: {roof: 4.15, low: 1, pant: 1},
 rb: {cab: 2, nose: .55, ws: .3, tp: .04, rf: .3, roof: 3.45, ax: 1, dp: 1.45},                                /* motorový vůz 810 */
 rs: {cab: 2, nose: 1.3, ws: .6, tp: .1, rf: .6, roof: 3.95},                                                  /* RegioSpider (ČD 841) */
 sh: {cab: 2, nose: 3.0, ws: 1.5, tp: .3, ws0: .95, rf: 1.3, roof: 4.1, low: 1},                               /* RegioShark (ČD 844) */
 nv: {cab: 1, nose: 1.6, ws: .8, tp: .14, rf: .8, roof: 3.75, low: 1},                                         /* RegioNova (ČD 814) */
 rs1: {cab: 2, nose: 1.7, ws: .9, tp: .15, rf: .9, roof: 3.95, low: 1}                                         /* RS1 (Arriva, Leo Express) */
};
/* vůz se stanovištěm jen vpředu: na konci soupravy se otočí čelem ven */
export const cabFront = (v) => !!(RT[v] && RT[v].cab === 1);

/* vůz vlaku nebo metra: čelní vůz jednotky (nos na +Z), vložený vůz, lokomotiva (loco), osobní vůz (car) a typy z RT */
function railCar(M, kind, part, len) {
 const T = RT[part] || {}, metro = kind === 'metro', dsl = /d$/.test(kind), loco = part === 'loco', coachCar = part === 'car', dd = !!T.dd;
 const W = metro ? 1.355 : T.tilt ? 1.4 : 1.42, H = len / 2, hRoof = metro ? 3.55 : loco ? 4.1 : T.roof || 3.95;
 const y = metro ? {sk: .28, low: .75, str: 1.0, win0: 1.12, win1: 2.42, ws0: .95, top: hRoof - .35}
  : T.low ? {sk: .35, low: .72, str: .98, win0: 1.1, win1: 2.5, ws0: T.ws0 || 1.0, top: hRoof - .45}
  : {sk: .45, low: 1.0, str: 1.3, win0: 1.42, win1: 2.6, ws0: T.ws0 || 1.2, top: hRoof - .45};
 const cabF = !!T.cab || loco, cabB = loco || T.cab === 2;
 /* dveře (z souřadnice středů, +Z = vpředu) podle typu vozu */
 const doors = metro ? [7.1, 2.4, -2.4, -7.1] : coachCar ? [H - 1.3, -H + 1.3] : loco ? []
  : /^pen/.test(part) ? [-H + 1.8] : /^pan/.test(part) || part === 'sh' ? [H * .33, -H * .33] : part === 'rs1' ? [H * .25, -H * .25]
  : part === 'dd' ? [H - 6.2, -H + 2.6] : part === 'ddm' ? [H - 2.6, -H + 2.6] : part === 'fl' ? [H - 5.4] : /^fl/.test(part) ? [-H + 2.4]
  : part === 'rb' ? [H - 1.9, -H + 1.9] : part === 'rs' ? [H - 3.0, -H + 3.0] : part === 'nv' ? [-H + 3.4]
  : cabF ? [H - 3.6, -H + 2.0] : [H - 2.0, -H + 2.0];
 const dw = metro ? 1.4 : 1.25, bog = metro ? [H - 2.6, -H + 2.6] : T.ax ? [H - 3.4, -H + 3.4] : [H - 3.1, -H + 3.1];
 const nose = cabF ? (metro ? 1.4 : loco ? 1.6 : T.nose != null ? T.nose : 3.0) : 0;
 const endCab = (z) => z > 0 ? cabF : cabB;
 /* dlouhá špice (Pendolino, RegioShark): boky čela mají barvu čela, ne oken */
 const noseZ = q => nose > 2.4 && (q.side === 'L' || q.side === 'R') && endCab(q.z) && Math.abs(q.z) > H - nose * .7;
 const isDoor = q => (q.side === 'R' || q.side === 'L') && near(q.z, doors, dw);
 const cab = q => (q.side === 'F' && cabF) || (q.side === 'B' && cabB) || noseZ(q), gang = q => (q.side === 'F' || q.side === 'B') && !cab(q);
 const lamp = q => (q.side === 'F' || q.side === 'B') && Math.abs(q.x) > W * .42 && Math.abs(q.x) < W * .86;
 const sideWin = q => loco ? Math.abs(q.z) > H - 2.0 && Math.abs(q.z) < H - .9 : !pillar(q.z, metro ? 1.6 : T.dp || 2.1, .5, .22);
 const low0 = q => cab(q) ? (lamp(q) && !noseZ(q) ? (q.side === 'B' && !cabB ? 'tail' : 'light') : 'front') : gang(q) ? 'dark' : near(q.z, bog, T.ax ? 1.4 : 2.6) ? 'dark' : isDoor(q) ? 'door' : 'lower';
 let bands;
 if (dd) {
  /* patrový vůz: dolní a horní řada oken, čelní sklo nahoře */
  const w0 = 1.02, w1 = 1.9, w2 = 2.5, w3 = 3.55;
  bands = [
   {y0: .35, y1: .72, mat: low0},
   {y0: .72, y1: .95, mat: q => cab(q) ? 'front' : gang(q) ? 'dark' : isDoor(q) ? 'door' : 'lower'},
   {y0: .95, y1: w0, mat: q => cab(q) ? 'front' : gang(q) ? 'dark' : isDoor(q) ? 'door' : 'stripe'},
   {y0: w0, y1: w1, mat: q => cab(q) ? 'front' : gang(q) ? 'dark' : isDoor(q) ? 'glass' : sideWin(q) ? 'glass' : 'frame'},
   {y0: w1, y1: w2, mat: q => cab(q) ? 'front' : gang(q) ? 'dark' : isDoor(q) && q.y < 2.2 ? 'door' : 'stripe'},
   {y0: w2, y1: w3, mat: q => cab(q) ? 'glass' : gang(q) ? 'dark' : sideWin(q) ? 'glass' : 'frame'},
   {y0: w3, y1: hRoof - .5, mat: q => cab(q) ? 'front' : gang(q) ? 'dark' : 'body'},
   {y0: hRoof - .5, y1: hRoof, mat: q => cab(q) ? 'front' : 'roof'}
  ];
 } else bands = [
  {y0: y.sk, y1: y.low, mat: low0},
  {y0: y.low, y1: y.str - .1, mat: q => cab(q) ? 'front' : gang(q) ? 'dark' : isDoor(q) ? 'door' : 'lower'},
  {y0: y.str - .1, y1: y.win0, mat: q => cab(q) ? 'front' : gang(q) ? 'dark' : isDoor(q) ? 'door' : 'stripe'},
  {y0: y.win0, y1: y.win1, mat: q => noseZ(q) ? (Math.abs(q.z) > H - nose * .45 ? 'front' : 'glass') : cab(q) ? 'glass' : gang(q) ? 'dark' : isDoor(q) ? 'glass' : loco ? (sideWin(q) ? 'glass' : near(q.z, [0], 7) && q.y > 1.6 ? 'equip' : 'body') : sideWin(q) ? 'glass' : 'frame'},
  {y0: y.win1, y1: y.top, mat: q => noseZ(q) ? 'body' : cab(q) ? (q.y > y.win1 + .25 ? 'front' : 'dark') : gang(q) ? 'dark' : isDoor(q) && q.y < y.win1 + .2 ? 'door' : 'body'},
  {y0: y.top, y1: hRoof, mat: q => cab(q) && !noseZ(q) ? 'front' : 'roof'}
 ];
 const top = dd ? hRoof - .5 : y.top, ws0 = dd ? 2.4 : y.ws0, ws = metro ? .4 : loco ? .55 : T.ws != null ? T.ws : 1.25, tp = T.tp != null ? T.tp : .12;
 const rfC = metro ? .7 : T.rf || 1.1, noseF = q => clamp((Math.abs(q.z) - (H - nose)) / nose, 0, 1);
 body(M, {W, H, rf: cabF ? rfC : .25, rb: cabB ? rfC : .25, bands, crown: metro ? .02 : .05,
  inset: (yy, q) => { let d = 0; if (yy > top) d += Math.pow((yy - top) / (hRoof - top), 1.6) * (metro ? .25 : dd ? .38 : .42);
   if (T.tilt && yy > 1.6) d += (yy - 1.6) / (hRoof - 1.6) * .2;
   if (nose && endCab(q.z)) { const ff = noseF(q); d += tp * ff * ff + (yy > ws0 ? Math.pow((yy - ws0) / (hRoof - ws0), 1.4) * tp * .8 * ff : 0); }
   /* boky se nesmí překřížit přes osu vozu */
   return Math.min(d, (q.side === 'L' || q.side === 'R') ? W * .55 : rfC * .8); },
  shift: (yy, q) => nose && endCab(q.z) && yy > ws0 ? Math.pow((yy - ws0) / (hRoof - ws0), 1.2) * ws * noseF(q) : 0});
 if (T.ax) for (const z of bog) { M.box('dark', [0, .5, z], [2.1, .5, 1.6]); for (const sx of [-1, 1]) M.wheel('tire', [sx * .78, .46, z], .46, .16); }
 else for (const z of bog) { M.box('dark', [0, .42, z], [2.3, .6, 2.9]); for (const sx of [-1, 1]) for (const dz of [-.95, .95]) M.wheel('tire', [sx * .78, .44, z + dz], .44, .16); }
 if (metro) return;
 if (dsl) {
  /* motorová: chladiče a výfuk na střeše, bez pantografu */
  if (loco) { M.box('equip', [0, hRoof + .1, 0], [1.7, .3, 9]); for (const z of [-2.6, 0, 2.6]) M.box('dark', [0, hRoof + .27, z], [1.3, .05, 1.6]); M.box('dark', [.35, hRoof + .42, 3.9], [.3, .4, .3]); }
  else if (T.ax) { M.box('equip', [0, hRoof + .06, 0], [1.2, .14, 2.2]); M.box('dark', [.45, hRoof + .3, -.6], [.2, .5, .2]); }
  else if (cabB) { M.box('equip', [0, hRoof + .1, 0], [1.6, .3, 4.2]); M.box('dark', [0, hRoof + .26, 0], [1.2, .04, 3.2]); M.box('dark', [.4, hRoof + .42, -2.6], [.24, .4, .24]); }
  else if (!coachCar) { M.box('equip', [0, hRoof + .08, -H + 5.5], [1.6, .28, 3.2]); M.box('dark', [0, hRoof + .23, -H + 5.5], [1.2, .04, 2.4]); M.box('dark', [.4, hRoof + .38, -H + 3.6], [.24, .36, .24]); }
  return;
 }
 /* elektrická: lokomotiva jede se zvednutým zadním pantografem, přední je stažený; jednotka má pantograf na čelním
    nebo označeném vloženém voze */
 if (loco) { M.box('equip', [0, hRoof + .05, 0], [1.5, .22, 6]); pantograph(M, hRoof, H - 3.0, WIRE_H.rail, false, 1.95); pantograph(M, hRoof, -H + 4.0, WIRE_H.rail, true, 1.95); }
 else if (part === 'head' || T.pant) { M.box('equip', [0, hRoof + .02, 0], [1.6, .2, 4]); pantograph(M, hRoof, part === 'head' || T.cab ? -H + 6 : 0, WIRE_H.rail, true, 1.95); }
 else M.box('equip', [0, hRoof + .02, 0], [1.6, .2, 4]);
}

/* ---------- postavička pro průlet trasou ----------
   stylizovaný chodec (batoh, tričko, kalhoty, tenisky) ve snímcích kroku: „person.p.w0“ … „w7“ = fáze chůze,
   „person.p.s“ = stojí. Končetiny jsou trubky se zaoblenými klouby; předek na +Z jako u vozidel. */
const v3 = {sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], mul: (a, k) => [a[0] * k, a[1] * k, a[2] * k],
 dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], nrm: a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }};
/* trubka z bodu a do b (poloměr r0 → r1, průřez rozšířený napříč o sx) */
function tube(M, m, a, b, r0, r1, sx, n) {
 n = n || 10; sx = sx || 1;
 const d = v3.nrm(v3.sub(b, a)); let u = Math.abs(d[0]) < .9 ? [1, 0, 0] : [0, 1, 0]; u = v3.nrm(v3.sub(u, v3.mul(d, v3.dot(u, d)))); const w = v3.cross(d, u);
 const ring = (c, r, al) => v3.add(c, v3.add(v3.mul(u, Math.cos(al) * r * sx), v3.mul(w, Math.sin(al) * r))), nr = al => v3.nrm(v3.add(v3.mul(u, Math.cos(al) / sx), v3.mul(w, Math.sin(al))));
 for (let k = 0; k < n; k++) { const a0 = k / n * Math.PI * 2, a1 = (k + 1) / n * Math.PI * 2, n0 = nr(a0), n1 = nr(a1); M.quad(m, ring(a, r0, a0), ring(b, r1, a0), ring(b, r1, a1), ring(a, r0, a1), [n0, n0, n1, n1]); }
}
/* koule (kloub, hlava); sy = protažení svisle, top = jen horní část (vlasy) do zadané výšky 0…1 */
function ball(M, m, c, r, sy, top, sx) {
 sy = sy || 1; sx = sx || 1; const NA = 12, NB = 8, b1 = top != null ? Math.round(NB * top) : NB;
 const P = (i, k) => { const th = i / NB * Math.PI, ph = k / NA * Math.PI * 2, n = [Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)]; return {p: [c[0] + n[0] * r * sx, c[1] + n[1] * r * sy, c[2] + n[2] * r], n}; };
 for (let i = 0; i < b1; i++) for (let k = 0; k < NA; k++) {
  const A = P(i, k), B = P(i, k + 1), C = P(i + 1, k + 1), E = P(i + 1, k);
  if (i === 0) M.tri(m, A.p, C.p, E.p, [A.n, C.n, E.n]); else if (i === NB - 1) M.tri(m, A.p, B.p, E.p, [A.n, B.n, E.n]); else M.quad(m, A.p, B.p, C.p, E.p, [A.n, B.n, C.n, E.n]);
 }
}
const DEG = Math.PI / 180;
function person(M, ph) {
 const W = ph == null ? 0 : Math.sin(ph * Math.PI * 2), C = ph == null ? 0 : Math.cos(ph * Math.PI * 2);
 const hipY = .95 - .035 * Math.abs(W), lean = ph == null ? 0 : .035;
 const dir = (a) => [0, -Math.cos(a), Math.sin(a)];
 for (const s of [1, -1]) {
  /* noha: stehno se kývá dopředu / dozadu, koleno se ohýbá, když noha jde vpřed */
  const th = s * 27 * DEG * W, kb = (5 + 42 * Math.max(0, s * C)) * DEG;
  const hip = [s * .095, hipY, 0], knee = v3.add(hip, v3.mul(dir(th), .45)), ank = v3.add(knee, v3.mul(dir(th - kb), .43));
  tube(M, 'pants', hip, knee, .078, .064, 1, 10); ball(M, 'pants', knee, .064); tube(M, 'pants', knee, ank, .062, .05, 1, 10);
  const fa = (th - kb) * .45;   /* chodidlo jen napůl sleduje bérec */
  M.box('shoe', [s * .095, ank[1] - .035, ank[2] + .055], [.105, .085, .25], -fa);
  M.box('sole', [s * .095, ank[1] - .08, ank[2] + .055], [.11, .02, .26], -fa);
  /* ruka: kývá se proti noze na stejné straně, loket mírně pokrčený */
  const ar = -s * 24 * DEG * W, sh = [s * .2, hipY + .47, lean * .8], el = v3.add(sh, v3.mul(dir(ar), .28)), hd = v3.add(el, v3.mul(dir(ar + (14 + 10 * Math.max(0, -s * W)) * DEG), .26));
  el[0] += s * .02; hd[0] += s * .025;
  ball(M, 'shirt', sh, .072); tube(M, 'shirt', sh, el, .062, .052, 1, 8); ball(M, 'skin', el, .046); tube(M, 'skin', el, hd, .046, .038, 1, 8); ball(M, 'skin', hd, .05, 1.15);
 }
 /* pánev, trup (lehce v předklonu při chůzi), krk, hlava s vlasy, batoh */
 tube(M, 'pants', [0, hipY - .09, 0], [0, hipY + .06, 0], .14, .15, 1.3, 12);
 ball(M, 'pants', [0, hipY - .09, 0], .14, .45, null, 1.3);
 tube(M, 'shirt', [0, hipY + .04, 0], [0, hipY + .5, lean], .155, .175, 1.32, 12);
 ball(M, 'shirt', [0, hipY + .5, lean], .175, .42, null, 1.32);
 tube(M, 'skin', [0, hipY + .52, lean], [0, hipY + .63, lean * 1.2], .052, .05, 1, 8);
 const head = [0, hipY + .75, lean * 1.4 + .01];
 ball(M, 'skin', head, .118, 1.1);
 ball(M, 'hair', [head[0], head[1] + .012, head[2] - .012], .126, 1.1, .45);
 M.box('pack', [0, hipY + .3, lean * .6 - .225], [.3, .38, .15]);
 M.box('pack2', [0, hipY + .2, lean * .6 - .305], [.22, .16, .03]);
 for (const s of [1, -1]) M.box('pack2', [s * .12, hipY + .32, lean * .6 - .13], [.035, .42, .05]);
}
const PERSON = {body: '#e8742a', shirt: '#e8742a', pants: '#2d3f66', skin: '#e2ad88', hair: '#3b2a1e', shoe: '#f2f3f5', sole: '#3a3f46', pack: '#2ea86a', pack2: '#1f7a4c'};
export const PERSON_FR = 8;
export const personId = (k) => 'person.p.' + (k == null || k < 0 ? 's' : 'w' + k);

/* ---------- GLB ---------- */
const MATS = {
 glass: {c: '#24303b', m: .35, r: .1}, frame: {r: .5}, dark: {c: '#16191d', r: .8}, tire: {c: '#141414', r: .9}, rim: {c: '#9aa1a8', m: .6, r: .35},
 light: {c: '#fffbe8', e: [.9, .88, .75]}, tail: {c: '#c1121f', e: [.35, .02, .02]}, equip: {c: '#9aa0a6', r: .6}, pole: {c: '#2a2d31', m: .3, r: .5}, ins: {c: '#7d4b32', r: .35}, door: {c: '#3c4650', r: .4}
};
function toGLB(M, liv) {
 const prims = [], views = [], accs = [], mats = [], chunks = []; let off = 0;
 const add = (arr, target) => { const b = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength), pad = (4 - (b.length % 4)) % 4; chunks.push(b); if (pad) chunks.push(new Uint8Array(pad)); views.push({buffer: 0, byteOffset: off, byteLength: b.length, target}); off += b.length + pad; return views.length - 1; };
 for (const [name, g] of M.G) {
  if (!g.i.length) continue;
  const spec = MATS[name] || {}, col = spec.c || liv[name] || liv.body;
  const mt = {name, pbrMetallicRoughness: {baseColorFactor: [...hex(col), 1], metallicFactor: spec.m != null ? spec.m : .05, roughnessFactor: spec.r != null ? spec.r : .55}, doubleSided: true};
  if (spec.e) mt.emissiveFactor = spec.e;
  mats.push(mt);
  const P = new Float32Array(g.p), N = new Float32Array(g.n), nv = P.length / 3, I = nv > 65535 ? new Uint32Array(g.i) : new Uint16Array(g.i);
  const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]; for (let k = 0; k < nv; k++) for (let a = 0; a < 3; a++) { const v = P[3 * k + a]; if (v < mn[a]) mn[a] = v; if (v > mx[a]) mx[a] = v; }
  accs.push({bufferView: add(P, 34962), componentType: 5126, count: nv, type: 'VEC3', min: mn, max: mx});
  accs.push({bufferView: add(N, 34962), componentType: 5126, count: nv, type: 'VEC3'});
  accs.push({bufferView: add(I, 34963), componentType: nv > 65535 ? 5125 : 5123, count: I.length, type: 'SCALAR'});
  prims.push({attributes: {POSITION: accs.length - 3, NORMAL: accs.length - 2}, indices: accs.length - 1, material: mats.length - 1});
 }
 const json = {asset: {version: '2.0', generator: 'mhdGO'}, scene: 0, scenes: [{nodes: [0]}], nodes: [{mesh: 0}], meshes: [{primitives: prims}], materials: mats, accessors: accs, bufferViews: views, buffers: [{byteLength: off}]};
 let js = new TextEncoder().encode(JSON.stringify(json)); const jp = (4 - js.length % 4) % 4; if (jp) { const t = new Uint8Array(js.length + jp); t.set(js); t.fill(32, js.length); js = t; }
 const total = 12 + 8 + js.length + 8 + off, out = new Uint8Array(total), dv = new DataView(out.buffer);
 dv.setUint32(0, 0x46546C67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);
 dv.setUint32(12, js.length, true); dv.setUint32(16, 0x4E4F534A, true); out.set(js, 20);
 let p = 20 + js.length; dv.setUint32(p, off, true); dv.setUint32(p + 4, 0x004E4942, true); p += 8;
 for (const c of chunks) { out.set(c, p); p += c.length; }
 return out;
}

/* model podle identifikátoru (viz modelId) → bajty GLB */
export function buildModel(id) {
 if (/^person\./.test(id)) { const M = Mesh(), f = id.split('.')[2] || 's'; person(M, f === 's' ? null : (+f.slice(1) || 0) / PERSON_FR); return toGLB(M, PERSON); }
 const [kind, livRaw, vr] = id.split('.'), M = Mesh(), m = /^([a-z0-9]+)~(\d+)(U?)$/.exec(vr || '') || [], part = m[1] || 'solo', len = m[2] ? +m[2] / 10 : 12, up = m[3] === 'U';
 const tint = /^metro[0-9a-f]{6}$/i.test(livRaw) ? '#' + livRaw.slice(5) : null;
 const liv = Object.assign({}, LIVERIES[tint ? 'metro' : livRaw] || LIVERIES.def);
 if (tint) { liv.stripe = tint; liv.front = tint; }
 if (kind === 'bus' || kind === 'coach' || kind === 'trol') busLike(M, kind, part, len, up);
 else if (kind === 'tram') tram(M, part, len);
 else railCar(M, kind, part, len);
 return toGLB(M, liv);
}
const urls = new Map();
export function modelUrl(id) {
 let u = urls.get(id); if (u) return u;
 const b = buildModel(id);
 try { u = URL.createObjectURL(new Blob([b], {type: 'model/gltf-binary'})); }
 catch (_) { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192)); u = 'data:model/gltf-binary;base64,' + btoa(s); }
 urls.set(id, u); return u;
}
