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
const locoTrain = (n) => [sec('loco', 18.9, .8)].concat(Array.from({length: n}, () => sec('car', 26.4, .8)));
export function vehicleSpec(L, p, j, live) {
 if (!L) return null;
 const ag = (p && p.a != null && L.a && L.a[p.a] ? [L.a[p.a]] : L.a || []).join(' | ');
 const cityN = String(L.city || '').replace(/,$/, ''), city = CITY[cityN] || '', plate = live && live.plate ? parseInt(live.plate, 10) || 0 : 0;
 const dpp = /hl\.\s?m\.\s?Prahy/i.test(ag) || cityN === 'Praha';
 const mk = (kind, liv, secs, o) => Object.assign({kind, liv, secs, len: secs.reduce((x, c) => x + c.len + c.gap, 0)}, o || {});
 if (L.k === 'metro') { const c = /^#[0-9a-f]{6}$/i.test(L.c || '') ? L.c : '#808891'; return mk('metro', 'metro', emu(5, 19.3).map(x => (x.gap = .9, x)), {tint: c}); }
 if (L.k === 'vlak') {
  const liv = /RegioJet/i.test(ag) ? 'rj' : /arriva/i.test(ag) ? 'arriva' : /Leo Express/i.test(ag) ? 'le' : 'cd';
  const num = String((p && p.n && p.n[j || 0]) || (live && live.num) || ''), cat = String(L.cat || (live && live.cat) || (num && +num < 2000 ? 'R' : ''));
  let secs;
  if (liv === 'le') secs = emu(5, 21.4);
  else if (/^SC/.test(cat)) secs = emu(7, 25.9);
  else if (liv === 'rj' || /^(Ex|EC|IC|EN|NJ|rj|RJ)/.test(cat)) secs = locoTrain(7);
  else if (/^(R|RE)\b/.test(cat)) secs = locoTrain(liv === 'arriva' ? 4 : 5);
  else if (/^Sp\b/.test(cat)) secs = emu(3);
  else if (cat) secs = emu(2);
  else {
   /* bez kategorie: podle vzdálenosti zastávek (dálkový vlak staví zřídka) */
   let far = false; try { if (p && p.s && p.s.length > 2) { const a = p.s[0], b = p.s[p.s.length - 1], D = MGD(); if (D) { const A = D.pl.get(a), B = D.pl.get(b); if (A && B) far = dist(A.lat, A.lon, B.lat, B.lon) / (p.s.length - 1) > 9000; } } } catch (_) {}
   secs = far ? locoTrain(5) : emu(2);
  }
  /* trať bez trolejového vedení → motorová jednotka / motorová lokomotiva (bez pantografu) */
  const el = ELEC(p, live), dsl = el === false;
  if (dsl && secs[0].v !== 'loco' && secs.length > 3) secs = emu(3, 23.8);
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
 const at = (pt, y) => { const d = ins(y, pt); return [pt.x - pt.nx * d, y, pt.z - pt.nz * d]; };
 for (const b of o.bands) {
  for (let k = 0; k < n; k++) {
   const a = P[k], c = P[(k + 1) % n];
   const mid = {x: (a.x + c.x) / 2, z: (a.z + c.z) / 2, side: a.side === c.side ? a.side : (Math.abs(a.nz) > Math.abs(a.nx) ? a.side : c.side), y: (b.y0 + b.y1) / 2};
   const m = typeof b.mat === 'function' ? b.mat(mid) : b.mat; if (!m) continue;
   const nrm = (pt) => { const d0 = ins(b.y0, pt), d1 = ins(b.y1, pt), t = Math.atan2(d1 - d0, b.y1 - b.y0); return [pt.nx * Math.cos(t), Math.sin(t), pt.nz * Math.cos(t)]; };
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

/* vůz vlaku nebo metra: head = čelní vůz jednotky (nos na +Z), mid = vložený vůz, loco = lokomotiva, car = osobní vůz */
function railCar(M, kind, part, len) {
 const metro = kind === 'metro', dsl = /d$/.test(kind), long = /^trainl/.test(kind), loco = part === 'loco', coachCar = part === 'car';
 const W = metro ? 1.355 : 1.42, H = len / 2, hRoof = metro ? 3.55 : loco ? 4.1 : 3.95;
 const y = metro ? {sk: .28, low: .75, str: 1.0, win0: 1.12, win1: 2.42, ws0: .95, top: hRoof - .35} : {sk: .45, low: 1.0, str: 1.3, win0: 1.42, win1: 2.6, ws0: 1.2, top: hRoof - .45};
 const doors = metro ? [7.1, 2.4, -2.4, -7.1] : coachCar ? [H - 1.3, -H + 1.3] : loco ? [] : part === 'head' ? [H - 3.6, -H + 2.0] : [H - 2.0, -H + 2.0];
 const dw = metro ? 1.4 : 1.25, bog = metro ? [H - 2.6, -H + 2.6] : [H - 3.1, -H + 3.1];
 const isDoor = q => (q.side === 'R' || q.side === 'L') && near(q.z, doors, dw);
 const cabF = part === 'head' || loco, cabB = loco, cab = q => (q.side === 'F' && cabF) || (q.side === 'B' && cabB), gang = q => (q.side === 'F' || q.side === 'B') && !cab(q);
 const nose = cabF ? (metro ? 1.4 : loco ? 1.6 : 3.0) : 0;
 const sideWin = q => loco ? Math.abs(q.z) > H - 2.0 && Math.abs(q.z) < H - .9 : !pillar(q.z, metro ? 1.6 : 2.1, .5, .22);
 const bands = [
  {y0: y.sk, y1: y.low, mat: q => cab(q) ? (Math.abs(q.x) > W - .45 ? (q.side === 'B' && !loco ? 'tail' : 'light') : 'front') : gang(q) ? 'dark' : near(q.z, bog, 2.6) ? 'dark' : isDoor(q) ? 'door' : 'lower'},
  {y0: y.low, y1: y.str - .1, mat: q => cab(q) ? 'front' : gang(q) ? 'dark' : isDoor(q) ? 'door' : 'lower'},
  {y0: y.str - .1, y1: y.win0, mat: q => cab(q) ? 'front' : gang(q) ? 'dark' : isDoor(q) ? 'door' : 'stripe'},
  {y0: y.win0, y1: y.win1, mat: q => cab(q) ? 'glass' : gang(q) ? 'dark' : isDoor(q) ? 'glass' : loco ? (sideWin(q) ? 'glass' : near(q.z, [0], 7) && q.y > 1.6 ? 'equip' : 'body') : sideWin(q) ? 'glass' : 'frame'},
  {y0: y.win1, y1: y.top, mat: q => cab(q) ? (q.y > y.win1 + .25 ? 'front' : 'dark') : gang(q) ? 'dark' : isDoor(q) && q.y < y.win1 + .2 ? 'door' : 'body'},
  {y0: y.top, y1: hRoof, mat: q => cab(q) ? 'front' : 'roof'}
 ];
 body(M, {W, H, rf: cabF ? (metro ? .7 : 1.1) : .25, rb: cabB ? 1.1 : .25, bands, crown: metro ? .02 : .05,
  inset: (yy, q) => { let d = 0; if (yy > y.top) d += Math.pow((yy - y.top) / (hRoof - y.top), 1.6) * (metro ? .25 : .42);
   const c = q.z > 0 ? cabF : cabB;
   if (nose && c) { const ff = clamp((Math.abs(q.z) - (H - nose)) / nose, 0, 1); if (yy > y.ws0) d += Math.pow((yy - y.ws0) / (hRoof - y.ws0), 1.2) * (metro ? .4 : loco ? .55 : 1.25) * ff; d += .12 * ff * ff; }
   return d; }});
 for (const z of bog) { M.box('dark', [0, .42, z], [2.3, .6, 2.9]); for (const sx of [-1, 1]) for (const dz of [-.95, .95]) M.wheel('tire', [sx * .78, .44, z + dz], .44, .16); }
 if (metro) return;
 if (dsl) {
  /* motorová: chladiče a výfuk na střeše, bez pantografu */
  if (loco) { M.box('equip', [0, hRoof + .1, 0], [1.7, .3, 9]); for (const z of [-2.6, 0, 2.6]) M.box('dark', [0, hRoof + .27, z], [1.3, .05, 1.6]); M.box('dark', [.35, hRoof + .42, 3.9], [.3, .4, .3]); }
  else if (!coachCar) { M.box('equip', [0, hRoof + .08, -H + 5.5], [1.6, .28, 3.2]); M.box('dark', [0, hRoof + .23, -H + 5.5], [1.2, .04, 2.4]); M.box('dark', [.4, hRoof + .38, -H + 3.6], [.24, .36, .24]); }
  return;
 }
 /* elektrická: lokomotiva jede se zvednutým zadním pantografem, přední je stažený; jednotka má pantograf na čelním voze */
 if (loco) { M.box('equip', [0, hRoof + .05, 0], [1.5, .22, 6]); pantograph(M, hRoof, H - 3.0, WIRE_H.rail, false, 1.95); pantograph(M, hRoof, -H + 4.0, WIRE_H.rail, true, 1.95); }
 else { M.box('equip', [0, hRoof + .02, 0], [1.6, .2, 4]); if (part === 'head') pantograph(M, hRoof, -H + 6, WIRE_H.rail, true, 1.95); }
}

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
