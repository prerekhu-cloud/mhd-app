/* ===== mhdGO – vyhledávání spojení (RAPTOR) ===== */
(function(){
 const D = MG.D;
 const R = MG.raptor = {};
 const WALK = 1.1 * 60 / 1.3; /* chůze 1,1 m/s jako v OpavaGO, vzdušná čára × 1,3 na zákruty ≈ 51 m/min vzdušnou čarou */
 let net = null, netP = null;
 /* stavba sítě jako generátor: R.net() ji doběhne najednou, R.netAsync() po kouscích s uvolňováním vlákna */
 function* buildG() {
  /* index stanic a vzorů; staví se znovu po načtení dalšího balíčku */
  const stIdx = new Map(), stArr = [];
  const sid = g => { let i = stIdx.get(g); if (i == null) { i = stArr.length; stIdx.set(g, i); stArr.push(g); } return i; };
  const pats = []; let cnt = 0;
  for (const p of D.pt.values()) {
   if ((++cnt & 511) === 0) yield;
   const seq = new Int32Array(p.s.length);
   let ok = true;
   for (let k = 0; k < p.s.length; k++) { const pl = D.pl.get(p.s[k]); if (!pl) { ok = false; break; } seq[k] = sid(pl.st); }
   if (!ok) continue;
   /* maximální odjezdový posun na každé zastávce (pro hledání spoje) */
   const mx = new Int16Array(p.s.length); for (const dp of p.dep) for (let k = 0; k < dp.length; k++) if (dp[k] > mx[k]) mx[k] = dp[k];
   const lk = (D.ln.get(p.l) || {}).k;
   /* nástup / výstup povolen (jako D.canBoard / D.canAlight, předpočítané pro hledání) */
   const cb = new Uint8Array(p.s.length), ca = new Uint8Array(p.s.length);
   for (let k = 0; k < p.s.length; k++) { cb[k] = D.canBoard(p, k) ? 1 : 0; ca[k] = D.canAlight(p, k) ? 1 : 0; }
   pats.push({p, seq, mx, cb, ca, nv: false, train: lk === 'vlak', reg: lk === 'regio' || lk === 'mezi', mhd: lk === 'mhd' || lk === 'trol' || lk === 'tram' || lk === 'metro'});
  }
  const stPats = Array.from({length: stArr.length}, () => []);
  for (let qi = 0; qi < pats.length; qi++) { if ((qi & 2047) === 0) yield; const q = pats[qi]; for (let k = 0; k < q.seq.length; k++) stPats[q.seq[k]].push(qi * 1024 + k); }
  /* obec stanice (část názvu před čárkou) a jestli stanicí jede MHD – regionální linky se uvnitř města s MHD nepoužívají */
  const cityOf = new Int32Array(stArr.length).fill(-1), cities = new Map();
  stArr.forEach((g, i) => { const nm = (D.st.get(g) || {}).name || '', c = nm.indexOf(','); if (c > 0) { const k = nm.slice(0, c).trim(); let id = cities.get(k); if (id == null) cities.set(k, id = cities.size); cityOf[i] = id; } });
  /* pěší přesuny mezi blízkými stanicemi (mřížka ~400 m) */
  const lat = new Float64Array(stArr.length), lon = new Float64Array(stArr.length);
  stArr.forEach((g, i) => { const s = D.st.get(g); lat[i] = s.lat; lon[i] = s.lon; });
  const cell = new Map(), key = (a, b) => a + ':' + b, G = 0.004;
  for (let i = 0; i < stArr.length; i++) { const k = key(Math.floor(lat[i] / G), Math.floor(lon[i] / (G * 1.5))); (cell.get(k) || cell.set(k, []).get(k)).push(i); }
  const foot = Array.from({length: stArr.length}, () => []);
  for (let i = 0; i < stArr.length; i++) {
   if ((i & 1023) === 0) yield;
   const a = Math.floor(lat[i] / G), b = Math.floor(lon[i] / (G * 1.5));
   for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (const j of (cell.get(key(a + x, b + y)) || [])) {
    if (j === i) continue; const d = MG.dist(lat[i], lon[i], lat[j], lon[j]); if (d < 450) foot[i].push([j, Math.max(1, Math.ceil(d / WALK) + 1), d]);
   }
  }
  net = {stIdx, stArr, pats, stPats, foot, lat, lon, cityOf, mhdDay: new Map(), mhdAt: null, dayT: new Map(), navOf: null, ver: D.pt.size};
  return net;
 }
 const fresh = () => net && net.ver === D.pt.size;
 R.net = () => fresh() ? net : runGen(buildG());
 R.netAsync = () => fresh() ? Promise.resolve(net) : (netP || (netP = runGenAsync(buildG()).finally(() => { netP = null; })));
 /* regionální (a dálková) linka jen mezi obcemi: nastoupit i vystoupit ve stejném městě, kde obě zastávky obsluhuje MHD,
    nedává smysl (Opava, Nemocnice → Východní nádraží linkou 241 místo trolejbusu) */
 let regRule = true;
 /* pomocné hledání jen vlakem ('bus' = bez autobusů a MHD) nebo bez vlaků ('train') – pestřejší nabídka z obce do obce */
 let banMode = null;
 /* zastávka „v MHD“ = v daný den z ní jede aspoň 16 spojů MHD (okrajové části měst s občasnou MHD jako Suché Lazce
    nebo Milostovice obsluhují hlavně regionální linky – tam je regionální linka správná volba) */
 const MHD_MIN = 16;
 const mhdFor = (n, qday) => {
  if (n.mhdDay.has(qday)) return n.mhdDay.get(qday);
  const cnt = new Uint16Array(n.stArr.length);
  for (const q of n.pats) {
   if (!q.mhd) continue;
   const T = q.p.T, nt = q.p.nt; let c = 0;
   for (let j = 0; j < nt; j++) if (D.svcOn(T[3 * j + 2], qday)) c++;
   if (c) for (let k = 0; k < q.seq.length; k++) cnt[q.seq[k]] = Math.min(65000, cnt[q.seq[k]] + c);
  }
  if (n.mhdDay.size > 4) n.mhdDay.clear();
  n.mhdDay.set(qday, cnt); return cnt;
 };
 /* obec (část obce) zadaná jen názvem: centrum = místo, kde je v okolí 600 m nejvíc spojů (ne těžiště všech zastávek).
    Nastupuje (vystupuje) se na zastávkách do 1,5 km od centra a na hlavním nádraží obce, i když je dál (Ostrava hl.n.,
    Svinov) – ne na okraji obce (Zlín-Malenovice 6 km od centra); okrajová část je dostupná MHD z centra.
    Když z centra nic nejede, hledá se ze všech zastávek obce (allTown). */
 const TOWN_R = 1500, townC = new Map();
 const stW = n => {
  if (!n.stW) { const w = new Float32Array(n.stArr.length), wt = new Float32Array(n.stArr.length);
   for (const q of n.pats) { const c = q.p.nt; for (let k = 0; k < q.seq.length; k++) { w[q.seq[k]] += c; if (q.train) wt[q.seq[k]] += c; } }
   n.stW = w; n.stWt = wt; }
  return n.stW;
 };
 const townCore = (n, ss) => {
  const key = n.ver + ':' + ss.length + ':' + ss[0] + ':' + ss[ss.length - 1];
  if (townC.has(key)) return townC.get(key);
  const w = stW(n), wt = n.stWt, la = n.lat, lo = n.lon, kx = 111320 * Math.cos(la[ss[0]] * Math.PI / 180);
  const dd = (a, b) => { const dy = (la[a] - la[b]) * 111320, dx = (lo[a] - lo[b]) * kx; return Math.sqrt(dx * dx + dy * dy); };
  let hub = ss[0], best = -1;
  for (const a of ss) {
   if (!w[a]) continue; let sc = 0;
   for (const b of ss) if (Math.abs(la[a] - la[b]) < .0055 && dd(a, b) <= 600) sc += w[b];
   if (sc > best) { best = sc; hub = a; }
  }
  const dist = new Map(); let coreT = 0, maxT = 0;
  for (const s of ss) { const d = dd(hub, s); dist.set(s, d); if (d <= TOWN_R) coreT = Math.max(coreT, wt[s]); maxT = Math.max(maxT, wt[s]); }
  const core = new Set();
  for (const s of ss) if (dist.get(s) <= TOWN_R || (wt[s] >= 20 && wt[s] >= maxT * .5 && wt[s] > coreT * 1.5)) core.add(s);
  const x = {hub, dist, core};
  if (townC.size > 30) townC.clear();
  townC.set(key, x); return x;
 };
 R.townCore = (gs) => { const n = R.net(), ss = gs.filter(g => n.stIdx.has(g)).map(g => n.stIdx.get(g)); if (!ss.length) return null; const x = townCore(n, ss); return {hub: n.stArr[x.hub], core: [...x.core].map(i => n.stArr[i]), all: ss.length}; };
 const regBad = (n, q, a, b) => regRule && q.reg && a !== b && n.cityOf[a] >= 0 && n.cityOf[a] === n.cityOf[b] && n.mhdAt && (n.mhdAt[a] >= MHD_MIN || n.mhdAt[b] >= MHD_MIN);
 R.regBad = (n, p, a, b) => { const q = n.pats.find(x => x.p === p); return !!q && regBad(n, q, a, b); };
 R.nearStations = (lat, lon, maxD) => {
  const n = R.net(), out = [];
  for (let i = 0; i < n.stArr.length; i++) { const dy = Math.abs(n.lat[i] - lat) * 111000; if (dy > maxD) continue; const d = MG.dist(lat, lon, n.lat[i], n.lon[i]); if (d < maxD) out.push([i, d]); }
  out.sort((a, b) => a[1] - b[1]);
  return out.slice(0, 40);
 };
 /* ---------- dolní mez doby jízdy do cíle ----------
    Nejkratší jízdní doba po síti (bez čekání a bez rezerv na přestup) z každé stanice do cílových stanic.
    Platí vždy a nezávisí na souřadnicích zastávek: když příjezd do stanice + dolní mez nestačí na lepší příjezd do cíle,
    než jaký už je známý, výpočet tu cestu dál nerozvíjí (výsledky jsou stejné, jen se nepočítá zbytek republiky). */
 function* lbGraphG(n) {
  const NS = n.stArr.length, off = new Int32Array(NS + 1), P = n.pats;
  let nseg = 0; for (const q of P) nseg += Math.max(0, q.seq.length - 1);
  const wseg = new Float32Array(nseg);
  for (let qi = 0, x = 0; qi < P.length; qi++) {
   if ((qi & 1023) === 0) yield;
   const p = P[qi].p, seq = P[qi].seq;
   for (let k = 0; k + 1 < seq.length; k++, x++) { let w = 1e9; for (let r = 0; r < p.dep.length; r++) { const v = p.arr[r][k + 1] - p.dep[r][k]; if (v < w) w = v; } wseg[x] = w > 0 ? w : 0; off[seq[k + 1] + 1]++; }
  }
  for (let i = 0; i < NS; i++) for (const e of n.foot[i]) off[e[0] + 1]++;
  for (let i = 0; i < NS; i++) off[i + 1] += off[i];
  const to = new Int32Array(off[NS]), wt = new Float32Array(off[NS]), pos = off.slice(0, NS);
  for (let qi = 0, x = 0; qi < P.length; qi++) {
   if ((qi & 2047) === 0) yield;
   const seq = P[qi].seq;
   for (let k = 0; k + 1 < seq.length; k++, x++) { const b = seq[k + 1], j = pos[b]++; to[j] = seq[k]; wt[j] = wseg[x]; }
  }
  for (let i = 0; i < NS; i++) for (const e of n.foot[i]) { const j = pos[e[0]]++; to[j] = i; wt[j] = e[1]; }
  return (n.lbG = {off, to, wt});
 }
 const lbGraph = (n) => n.lbG || runGen(lbGraphG(n));
 const lbCache = [];
 const lbFor = (n, dst) => {
  const key = dst.map(x => x[0] + ':' + x[1]).join(',');
  const hit = lbCache.find(x => x.n === n && x.key === key); if (hit) return hit.lb;
  const G = lbGraph(n), lb = new Float64Array(n.stArr.length).fill(1e9);
  let hv = new Int32Array(1024), hd = new Float64Array(1024), sz = 0;
  const push = (v, d) => {
   if (sz === hv.length) { const a = new Int32Array(sz * 2); a.set(hv); hv = a; const b = new Float64Array(sz * 2); b.set(hd); hd = b; }
   let i = sz++; while (i > 0) { const pa = (i - 1) >> 1; if (hd[pa] <= d) break; hv[i] = hv[pa]; hd[i] = hd[pa]; i = pa; }
   hv[i] = v; hd[i] = d;
  };
  const pop = () => {
   const v = hv[0], lv = hv[--sz], ld = hd[sz]; let i = 0;
   for (;;) { let c = 2 * i + 1; if (c >= sz) break; if (c + 1 < sz && hd[c + 1] < hd[c]) c++; if (hd[c] >= ld) break; hv[i] = hv[c]; hd[i] = hd[c]; i = c; }
   hv[i] = lv; hd[i] = ld; return v;
  };
  for (const [s0, w] of dst) if (w < lb[s0]) { lb[s0] = w; push(s0, w); }
  while (sz) {
   const d = hd[0], v = pop(); if (d > lb[v]) continue;
   for (let k = G.off[v], e = G.off[v + 1]; k < e; k++) { const u = G.to[k], nd = d + G.wt[k]; if (nd < lb[u]) { lb[u] = nd; push(u, nd); } }
  }
  lbCache.unshift({n, key, lb}); if (lbCache.length > 3) lbCache.length = 3;
  return lb;
 };
 /* spoje vzoru, které v den d jedou (seřazené podle začátku jako p.T) – hledání pak nepřeskakuje spoje jiných dnů */
 function* dayTripsG(n, d) {
  const NP = n.pats.length, off = new Int32Array(NP + 1); let tot = 0;
  const tmp = [];
  for (let qi = 0; qi < NP; qi++) {
   if ((qi & 1023) === 0) yield;
   const p = n.pats[qi].p, T = p.T, nt = p.nt; off[qi] = tot;
   for (let j = 0; j < nt; j++) if (D.svcOn(T[3 * j + 2], d)) { tmp.push(j); tot++; }
  }
  off[NP] = tot;
  const js = Int32Array.from(tmp), st = new Int32Array(tot);
  for (let qi = 0; qi < NP; qi++) { const T = n.pats[qi].p.T; for (let k = off[qi]; k < off[qi + 1]; k++) st[k] = T[3 * js[k]]; }
  /* nejvýš 4 dny (dnešní hledání potřebuje 3: včera, dnes, zítra) – nejstarší se zahodí */
  while (n.dayT.size >= 4) n.dayT.delete(n.dayT.keys().next().value);
  const x = {off, js, st}; n.dayT.set(d, x); return x;
 }
 const dayTrips = (n, d) => n.dayT.get(d) || runGen(dayTripsG(n, d));
 /* vzory, ze kterých vedou návaznosti (nv.json se načítá až po stavbě sítě) */
 const navMark = (n) => { if (n.navOf === D.nav) return; for (const q of n.pats) q.nv = !!(D.navP && D.navP.has(q.p.i)); n.navOf = D.nav; };
 /* ---------- jedno hledání: časový rozpočet, zrušení a průběžné uvolňování hlavního vlákna ----------
    Dlouhé hledání (napříč republikou) se počítá po kouscích – aplikace mezitím překresluje a reaguje na dotyk.
    Po vyčerpání rozpočtu se další spoje už nedohledávají (vrátí se nalezené, zbytek přes „Pozdější spoje“). */
 const now = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());
 const pause = () => new Promise(res => {
  if (typeof MessageChannel !== 'undefined') { const ch = new MessageChannel(); ch.port1.onmessage = () => { ch.port1.close(); res(); }; ch.port2.postMessage(0); }
  else setTimeout(res, 0);
 });
 const runGen = (g) => { let r; while (!(r = g.next()).done); return r.value; };
 const runGenAsync = async (g) => { let r, last = now(); while (!(r = g.next()).done) if (now() - last > 25) { await pause(); last = now(); } return r.value; };
 /* příprava předem (po startu aplikace, ve volné chvíli): síť, dolní meze a spoje dne – první hledání je pak rychlé */
 const prep = async (n, d) => {
  if (!n.lbG) await runGenAsync(lbGraphG(n));
  for (let dd = -1; dd <= 1; dd++) if (!n.dayT.has(d + dd)) await runGenAsync(dayTripsG(n, d + dd));
 };
 R.warm = async (ymd) => { const n = await R.netAsync(), d = D.dayIdx(ymd); await prep(n, d); await pause(); mhdFor(n, d); return true; };
 const abortErr = () => { const e = new Error('Hledání zrušeno'); e.name = 'AbortError'; return e; };
 R.BUDGET = 6000;
 const mkJob = (opt) => {
  const t0 = now();
  return {t0, last: t0, budget: opt.budget == null ? R.BUDGET : opt.budget, signal: opt.signal || null, cut: false, cfg: null, lb: null,
   over() { if (this.budget && now() - this.t0 > this.budget) this.cut = true; return this.cut; },
   /* dvojnásobek rozpočtu: konec i tehdy, když je spojení zatím málo */
   hard() { return !!this.budget && now() - this.t0 > 2 * this.budget; },
   async tick() {
    if (this.signal && this.signal.aborted) throw abortErr();
    if (now() - this.last < 30) return;
    await pause(); this.last = now();
    if (this.signal && this.signal.aborted) throw abortErr();
    if (this.cfg) this.cfg();
   }};
 };
 /* jedno spuštění RAPTORu: vrací pareto-optimální spojení (počet přestupů × příjezd) */
 async function run(n, src, dst, t0, qday, maxRounds, J) {
  const lb = J.lb, DT = [dayTrips(n, qday - 1), dayTrips(n, qday), dayTrips(n, qday + 1)];
  const qPos = new Int32Array(n.pats.length).fill(-1);
  const NS = n.stArr.length, INF = 1e9, K = maxRounds + 1;
  const tau = Array.from({length: K}, () => new Float64Array(NS).fill(INF));
  const best = new Float64Array(NS).fill(INF);
  const lab = Array.from({length: K}, () => new Array(NS));
  let marked = new Set();
  for (const [s, w] of src) { const t = t0 + w; if (t < tau[0][s]) { tau[0][s] = t; best[s] = t; lab[0][s] = {walk: true, from: -1, dist: w * WALK}; marked.add(s); } }
  const dstMap = new Map(dst.map(([s, w]) => [s, w]));
  /* nejlepší známý příjezd do cíle – průběžně (best[] jen klesá), ne přepočtem přes všechny cílové stanice */
  const dW = new Float64Array(NS).fill(-1); for (const [s, w] of dstMap) dW[s] = w;
  let liveT = INF; for (const [s, w] of dstMap) if (best[s] + w < liveT) liveT = best[s] + w;
  const target = () => liveT;
  /* pěšky z výchozích */
  for (let k = 1; k < K; k++) {
   const Q = [], tgt = target();
   for (const s of marked) if (tau[k - 1][s] + lb[s] < tgt) for (const code of n.stPats[s]) { const qi = (code / 1024) | 0, pos = code % 1024; const cur = qPos[qi]; if (cur < 0) { qPos[qi] = pos; Q.push(qi); } else if (pos < cur) qPos[qi] = pos; }
   const newMarked = new Set();
   let qc = 0;
   for (const qi of Q) {
    /* i uprostřed kola krátce uvolnit vlákno (stav výpočtu je jen v tomto spuštění) */
    if ((++qc & 255) === 0 && now() - J.last > 30) await J.tick();
    const pos0 = qPos[qi]; qPos[qi] = -1;
    const q = n.pats[qi], p = q.p, seq = q.seq, T = p.T, nt = p.nt, cb = q.cb, ca = q.ca;
    if (banMode && (banMode === 'bus' ? !q.train : q.train)) continue;
    let trip = null; /* {j, d, base, prof, boardPos, boardSt} */
    for (let i = pos0; i < seq.length; i++) {
     const s = seq[i];
     if (trip) {
      const at = trip.base + p.arr[trip.prof][i];
      if (ca[i] && at < best[s] && at + lb[s] < tgt && !regBad(n, q, trip.bs, s) && !(trip.cs !== trip.bs && regBad(n, q, trip.cs, s))) {
       tau[k][s] = at; best[s] = at; if (dW[s] >= 0 && at + dW[s] < liveT) liveT = at + dW[s]; lab[k][s] = {p, j: trip.j, day: trip.d, prof: trip.prof, bi: trip.bi, ai: i, from: trip.bs, cs: trip.cs, reg: q.reg, tr: q.train, nv: q.nv}; newMarked.add(s);
      }
     }
     const prev = tau[k - 1][s];
     if (prev < INF && cb[i] && prev + lb[s] < tgt) {
      const lab0 = lab[k - 1][s];
      const chg = lab0 && lab0.p ? (q.train || lab0.tr ? 4 : 2) : 0;
      const ready = prev + chg, curDep = trip ? trip.base + p.dep[trip.prof][i] : INF;
      let bestTrip = trip, bestDep = curDep;
      /* návaznost z jízdního řádu (spoj počká, nebo vůz pokračuje jako tato linka): stačí příjezd, bez rezervy na přestup */
      if (lab0 && lab0.nv && curDep > prev + .01) for (const e of D.navOf(lab0.p, lab0.j)) {
       if (e.tp !== p.i || e.tk !== i) continue;
       const j2 = e.tj, d = lab0.day; if (j2 >= nt || !D.svcOn(T[3 * j2 + 2], d)) continue;
       const base = T[3 * j2] + (d - qday) * 1440, prof = T[3 * j2 + 1], dep = base + p.dep[prof][i];
       if (dep >= prev - .01 && dep < bestDep) { bestDep = dep; bestTrip = {j: j2, d, base, prof, bi: i, bs: s}; }
      }
      if (curDep >= ready) {
       /* nejdřívější spoj s odjezdem >= ready */
       for (let dd = -1; dd <= 1; dd++) {
        const X = DT[dd + 1], a1 = X.off[qi + 1]; let lo = X.off[qi]; if (lo === a1) continue;
        const d = qday + dd, off = dd * 1440, lim = ready - off - q.mx[i], ST = X.st, JS = X.js;
        let hi = a1; while (lo < hi) { const m = (lo + hi) >> 1; if (ST[m] < lim) lo = m + 1; else hi = m; }
        for (let x = lo; x < a1; x++) {
         const st = ST[x]; if (st + off > bestDep) break;
         const j = JS[x], prof = T[3 * j + 1], dep = st + off + p.dep[prof][i];
         if (dep < ready || dep >= bestDep) continue;
         bestDep = dep; bestTrip = {j, d, base: st + off, prof, bi: i, bs: s};
        }
       }
      }
      if (bestTrip && bestTrip !== trip) {
       /* přestup z regionální linky na regionální (i s krátkou chůzí): pravidlo „ne regionálkou uvnitř města“ platí
          od místa, kde cestující do regionálek nastoupil – jinak by ho obešlo rozdělení jízdy na dvě nebo výlet
          regionálkou ven z města a stejnou linkou zpět (248 Stará silnice → Stěbořice → Zlatníky) */
       let rl = lab0; if (rl && rl.walk && rl.from >= 0) rl = lab[k - 1][rl.from];
       bestTrip.cs = q.reg && rl && rl.p && rl.reg ? (rl.cs != null ? rl.cs : rl.from) : s;
       trip = bestTrip;
      }
     }
    }
   }
   /* pěší přesuny */
   for (const s of [...newMarked]) {
    for (const [s2, w, dist] of n.foot[s]) {
     const t = tau[k][s] + w;
     if (t < best[s2] && t + lb[s2] < liveT) { tau[k][s2] = t; best[s2] = t; if (dW[s2] >= 0 && t + dW[s2] < liveT) liveT = t + dW[s2]; lab[k][s2] = {walk: true, from: s, dist}; newMarked.add(s2); }
    }
   }
   marked = newMarked;
   if (!marked.size) break;
   await J.tick();
  }
  /* sestavení cest */
  const res = [];
  let lastArr = INF;
  for (let k = 1; k < K; k++) {
   let bs = -1, ba = INF;
   for (const [s, w] of dstMap) { if (tau[k][s] + w < ba) { ba = tau[k][s] + w; bs = s; } }
   if (bs < 0 || ba >= lastArr - .01) continue;
   const legs = []; let s = bs, kk = k, guard = 0;
   while (s >= 0 && guard++ < 40) {
    let L0 = lab[kk][s];
    while (!L0 && kk > 0) { kk--; L0 = lab[kk][s]; }
    if (!L0) break;
    if (L0.walk) { legs.unshift({walk: true, from: L0.from, to: s, dist: L0.dist, dur: Math.max(1, Math.ceil(L0.dist / WALK))}); if (L0.from < 0) break; s = L0.from; continue; }
    legs.unshift({p: L0.p, j: L0.j, day: L0.day, prof: L0.prof, bi: L0.bi, ai: L0.ai, from: L0.from, to: s}); s = L0.from; kk--;
   }
   /* po sobě jdoucí pěší přesuny jako jeden */
   for (let i = legs.length - 1; i > 0; i--) if (legs[i].walk && legs[i - 1].walk && legs[i - 1].from >= 0) {
    const a = legs[i - 1], b2 = legs[i]; a.to = b2.to; a.dist += b2.dist; a.dur += b2.dur; legs.splice(i, 1);
   }
   const eg = dstMap.get(bs) || 0;
   res.push({legs, arr: ba, egress: eg, end: bs, rounds: k});
   lastArr = ba;
  }
  return res;
 }
 /* chůze celkem (k první zastávce, přestupy, od poslední zastávky do cíle) */
 const walkTot = c => (c.legs[0].walk ? 0 : (c.acc && c.acc[1]) || 0) + c.legs.reduce((x, l) => x + (l.walk ? l.dur || 0 : 0), 0) + (c.egress || 0);
 /* b přebije a se stejným počtem jízd: odjede stejně nebo později a přijede stejně nebo dřív. Když ale vyžaduje víc chůze,
    musí ušetřit aspoň 4 minuty a 2 minuty za každou minutu chůze navíc – jinak zůstanou obě (204 z nejbližší Englišovy
    rovnou na Praskovu vedle o 4 minuty rychlejší 201 ze Zem. tech. školy, ke které se jde o 3 minuty déle) */
 const sameRidesDom = (b, a) => {
  if (b === a || !(b.dep >= a.dep && b.arr <= a.arr && (b.dep > a.dep || b.arr < a.arr))) return false;
  const dw = walkTot(b) - walkTot(a);
  return dw <= 1 || (b.dep - a.dep) + (a.arr - b.arr) >= 4 + 2 * dw;
 };
 /* veřejné API: hledání více spojení od času t */
 const searchOnce = async (from, to, ymd, t, opt, J) => {
  opt = opt || {}; J = J || mkJob(opt);
  const oks = new Set([D.okresAt(from.lat, from.lon), D.okresAt(to.lat, to.lon)].filter(x => x >= 0));
  /* návaznosti (nv.json) jsou doplněk – na pomalé síti se na ně nečeká déle než 4 s (dotáhnou se na pozadí) */
  const navW = D.nav ? null : Promise.race([D.loadNav().catch(() => {}), new Promise(r => setTimeout(r, 4000))]);
  await Promise.all([...oks].map(o => D.loadOkres(o).catch(() => {})).concat([D.loadDalkove().catch(() => {}), navW]));
  if (J.signal && J.signal.aborted) throw abortErr();
  const n = await R.netAsync(); navMark(n);
  await prep(n, D.dayIdx(ymd)); if (J.signal && J.signal.aborted) throw abortErr();
  /* pravidla platí jen pro toto hledání – po každém uvolnění vlákna se obnoví (mezitím mohlo běžet jiné hledání) */
  const cfg = {reg: !opt.noReg, ban: opt.ban || null, mhdAt: mhdFor(n, D.dayIdx(ymd))};
  const resume = () => { regRule = cfg.reg; banMode = cfg.ban; n.mhdAt = cfg.mhdAt; };
  J.cfg = resume; resume();
  const qday = D.dayIdx(ymd);
  /* vzdušná vzdálenost zastávky od zadaného místa (u obce 0) – rozhoduje, která zastávka je nejblíž */
  const dFrom = new Map(), dTo = new Map();
  let coreF = null, coreT = null, townF = false;
  const acc = (pt, dm, side) => {
   const out = new Map();
   /* obec nebo její část: nastoupit (vystoupit) lze na její zastávce blízko centra (nebo na hlavním nádraží), bez docházky;
      vzdálenost od centra rozhoduje, na které zastávce stejného spoje se nastupuje a vystupuje */
   if (pt.stops && pt.stops.length) {
    const ss = []; for (const g of pt.stops) if (n.stIdx.has(g)) ss.push(n.stIdx.get(g));
    if (ss.length) {
     const tc = townCore(n, ss);
     for (const s of ss) { out.set(s, 0); dm.set(s, tc.dist.get(s)); }
     if (side) { if (!opt.allTown && tc.core.size < ss.length) coreT = tc.core; } else { townF = true; if (!opt.allTown && tc.core.size < ss.length) coreF = tc.core; }
     return [...out];
    }
   }
   if (pt.st != null && n.stIdx.has(pt.st)) { out.set(n.stIdx.get(pt.st), 0); dm.set(n.stIdx.get(pt.st), 0); }
   for (const [s, d] of R.nearStations(pt.lat, pt.lon, pt.st != null ? 600 : 1300)) { const w = Math.ceil(d / WALK); if (!out.has(s) || out.get(s) > w) out.set(s, w); if (!dm.has(s)) dm.set(s, d); }
   return [...out];
  };
  const srcAll = acc(from, dFrom, 0), dstAll = acc(to, dTo, 1);
  const src = coreF ? srcAll.filter(x => coreF.has(x[0])) : srcAll, dst = coreT ? dstAll.filter(x => coreT.has(x[0])) : dstAll;
  const dstW = new Map(dst);
  const dF = s => { const d = dFrom.get(s); return d == null ? 1e6 : d; }, dT = s => { const d = dTo.get(s); return d == null ? 1e6 : d; };
  const t0Of = l => l.p.T[3 * l.j] + (l.day - qday) * 1440;
  /* zpřesnění spojení na stejném spoji: nastoupit na té jeho zastávce, která je výchozímu místu nejblíž
     (autobus jede kolem Městského hřbitova i Zem. tech. školy → nastupuje se u bližší), a vystoupit
     na zastávce nejbližší cíli, pokud se tím příjezd zhorší nejvýš o 4 minuty */
  const tidy = (c, S) => {
   const sw = new Map(S), fi = c.legs.findIndex(l => !l.walk);
   if (fi < 0) return;
   const f = c.legs[fi], fp = f.p;
   /* z obce: na stejném spoji nastoupit na zastávce obce nejblíž jejímu centru (Zlín střed, ne Zlín-Dlouhá),
      dřívější zastávka jen tehdy, když spoj odjíždí nejdřív v zadaný čas */
   const w0leg = fi === 1 && c.legs[0].walk && c.legs[0].from < 0;
   if (townF && (fi === 0 || w0leg)) {
    let bk = f.bi, bd = dF(f.from);
    const base = t0Of(f);
    for (let k = 0; k < f.ai; k++) {
     if (k === f.bi) continue;
     const pl = D.pl.get(fp.s[k]), si = pl ? n.stIdx.get(pl.st) : undefined;
     if (si == null || !sw.has(si) || !D.canBoard(fp, k) || (k < f.bi && base + fp.dep[f.prof][k] < t)) continue;
     const d = dF(si); if (d < bd - 50) { bk = k; bd = d; }
    }
    if (bk !== f.bi) { const pl = D.pl.get(fp.s[bk]); f.bi = bk; f.from = n.stIdx.get(pl.st); }
    /* nastupuje se přímo na zastávce obce – žádná docházka (ani symbolická minuta) */
    if (w0leg) { c.legs[0].to = f.from; c.legs[0].dist = 0; c.legs[0].dur = 0; }
   }
   if (!townF && w0leg) {
    let bk = f.bi, bw = sw.has(f.from) ? sw.get(f.from) : 1e6, bd = dF(f.from);
    for (let k = f.bi + 1; k < f.ai; k++) {
     const pl = D.pl.get(fp.s[k]), si = pl ? n.stIdx.get(pl.st) : undefined;
     if (si == null || !sw.has(si) || !D.canBoard(fp, k)) continue;
     const w = sw.get(si), d = dF(si);
     if (w < bw || (w === bw && d < bd - 1)) { bk = k; bw = w; bd = d; }
    }
    if (bk !== f.bi) {
     const pl = D.pl.get(fp.s[bk]), si = n.stIdx.get(pl.st);
     f.bi = bk; f.from = si; c.legs[0].to = si; c.legs[0].dist = bw * WALK; c.legs[0].dur = Math.max(1, bw);
    }
   }
   let li = -1; for (let i = c.legs.length - 1; i >= 0; i--) if (!c.legs[i].walk) { li = i; break; }
   const L = c.legs[li], lp = L.p, base = t0Of(L);
   let curW = c.egress || 0; for (let i = li + 1; i < c.legs.length; i++) curW += c.legs[i].dur || 0;
   let ak = -1, aw = curW, ad = li === c.legs.length - 1 ? dT(L.to) : 1e6, atot = 0;
   for (let k = L.bi + 1; k < lp.s.length; k++) {
    if (k === L.ai && li === c.legs.length - 1) continue;
    const pl = D.pl.get(lp.s[k]), si = pl ? n.stIdx.get(pl.st) : undefined;
    if (si == null || !dstW.has(si) || !D.canAlight(lp, k)) continue;
    const w = dstW.get(si), d = dT(si), tot = base + lp.arr[L.prof][k] + w;
    if (tot > c.arr + 4) continue;
    if (w < aw || (w === aw && d < ad - 1)) { ak = k; aw = w; ad = d; atot = tot; }
   }
   if (ak >= 0) {
    const pl = D.pl.get(lp.s[ak]), si = n.stIdx.get(pl.st);
    L.ai = ak; L.to = si; c.legs.length = li + 1; c.egress = aw; c.end = si; c.arr = atot;
   }
  };
  if (!src.length || !dst.length) return {err: 'V okolí nejsou žádné zastávky.'};
  const lbQ = lbFor(n, dst); J.lb = lbQ; await J.tick();
  /* nejpozdější spoj mezi stanicemi fromS → toS, který přijede nejpozději v limB (autobus) / limT (vlak) a odjede po minDep */
  const isTrain = p => (D.ln.get(p.l) || {}).k === 'vlak';
  const latest = (fromS, toS, limB, limT, minDep) => {
   let best = null;
   for (const code of n.stPats[fromS]) {
    const q = n.pats[(code / 1024) | 0], i = code % 1024, p = q.p, T = p.T;
    if (!D.canBoard(p, i) || regBad(n, q, fromS, toS)) continue;
    let k = -1; for (let x = i + 1; x < q.seq.length; x++) if (q.seq[x] === toS && D.canAlight(p, x)) { k = x; break; }
    if (k < 0) continue;
    const lim = q.train ? limT : limB;
    for (let dd = 1; dd >= -1; dd--) {
     const d = qday + dd, off = dd * 1440;
     let lo = 0, hi = p.nt; while (lo < hi) { const m = (lo + hi) >> 1; if (T[3 * m] + off <= lim) lo = m + 1; else hi = m; }
     for (let j = lo - 1; j >= 0; j--) {
      const st = T[3 * j] + off, prof = T[3 * j + 1];
      if (st + q.mx[i] <= (best ? best.dep : minDep)) break;
      const dep = st + p.dep[prof][i], arr = st + p.arr[prof][k];
      if (arr > lim || dep <= minDep || (best && dep <= best.dep)) continue;
      if (!D.svcOn(T[3 * j + 2], d)) continue;
      best = {p, j, day: d, prof, bi: i, ai: k, dep};
     }
    }
   }
   return best;
  };
  /* jako IDOS: poslední jízda zůstane, předchozí jízdy se posunou na nejpozdější spoje, které přestup ještě stihnou
     (ne „autobus teď a hodinu čekat na nádraží“, ale „autobus, který na vlak právě navazuje“) */
  const later = (c) => {
   const idx = []; c.legs.forEach((l, i) => { if (!l.walk) idx.push(i); });
   for (let r = idx.length - 2; r >= 0; r--) {
    const L = c.legs[idx[r]], N = c.legs[idx[r + 1]];
    let walk = 0; for (let i = idx[r] + 1; i < idx[r + 1]; i++) walk += (c.legs[i].dur || 0) + 1;
    const nDep = t0Of(N) + N.p.dep[N.prof][N.bi], nTrain = isTrain(N.p);
    const b = latest(L.from, L.to, nDep - walk - (nTrain ? 4 : 2), nDep - walk - 4, t0Of(L) + L.p.dep[L.prof][L.bi] + .01);
    if (b) Object.assign(L, {p: b.p, j: b.j, day: b.day, prof: b.prof, bi: b.bi, ai: b.ai});
   }
  };
  /* spojení bez zbytečností (RAPTOR nastupuje na první zastávce vzoru, kde to jde – pak vznikají cesty tam a zpět):
     1) jízda, která sama dojede do cíle (nebo do zastávky pozdější jízdy) nejvýš o 3 (2) minuty později → další jízdy pryč;
     2) přestup na spoj, který jede zastávkou, kde už předchozí spoj byl → přestoupit tam (bez cesty tam a zpět a bez pěšího přesunu) */
  const stAt = (p, k) => { const pl = D.pl.get(p.s[k]); return pl ? n.stIdx.get(pl.st) : undefined; };
  const chgOf = (a, b) => isTrain(a.p) || isTrain(b.p) ? 4 : 2;
  const untangle = (c, S) => {
   const sw = new Map(S); let chg = false;
   for (let guard = 0; guard < 8; guard++) {
    const idx = []; c.legs.forEach((l, i) => { if (!l.walk) idx.push(i); });
    let done = false;
    /* 3) pozdější jízda jede výchozí zastávkou (třeba po objetí smyčky) → nastoupit na ni rovnou, bez předchozích jízd */
    const dep0 = c.legs[idx[0]] ? t0Of(c.legs[idx[0]]) + c.legs[idx[0]].p.dep[c.legs[idx[0]].prof][c.legs[idx[0]].bi] - (c.legs[0].walk ? c.legs[0].dur : 0) : 0;
    for (let r = idx.length - 1; r >= 1 && !done; r--) {
     const B = c.legs[idx[r]], bB = t0Of(B); let bm = -1, bd = -1e9;
     for (let m = 0; m < B.ai; m++) {
      if (m === B.bi) continue; const sm = stAt(B.p, m); if (sm == null || !sw.has(sm) || !D.canBoard(B.p, m)) continue;
      const d = bB + B.p.dep[B.prof][m] - sw.get(sm); if (d >= t && d >= dep0 - 3 && d > bd) { bm = m; bd = d; }
     }
     if (bm >= 0) { const sm = stAt(B.p, bm), w = sw.get(sm); B.bi = bm; B.from = sm;
      c.legs.splice(0, idx[r], {walk: true, from: -1, to: sm, dist: w * WALK, dur: Math.max(1, w)}); done = true; }
    }
    for (let r = 0; r < idx.length - 1 && !done; r++) {
     const A = c.legs[idx[r]], bA = t0Of(A);
     let bk = -1, bw = 1e9, bt = 0;
     for (let k = A.ai + 1; k < A.p.s.length; k++) {
      const si = stAt(A.p, k); if (si == null || !dstW.has(si) || !D.canAlight(A.p, k)) continue;
      const w = dstW.get(si), tot = bA + A.p.arr[A.prof][k] + w;
      if (tot <= c.arr + 3 && (w < bw || (w === bw && tot < bt))) { bk = k; bw = w; bt = tot; }
     }
     if (bk >= 0) { A.ai = bk; A.to = stAt(A.p, bk); c.legs.length = idx[r] + 1; c.egress = bw; c.end = A.to; c.arr = bt; done = true; break; }
     for (let q = idx.length - 1; q > r + 1 && !done; q--) {
      const J = c.legs[idx[q]], arrJ = t0Of(J) + J.p.arr[J.prof][J.ai], N = idx[q + 1] != null ? c.legs[idx[q + 1]] : null;
      for (let k = A.ai + 1; k < A.p.s.length; k++) {
       if (stAt(A.p, k) !== J.to || !D.canAlight(A.p, k)) continue;
       const arrK = bA + A.p.arr[A.prof][k];
       let walk = 0; if (N) for (let i = idx[q] + 1; i < idx[q + 1]; i++) walk += c.legs[i].dur || 0;
       const ok = arrK <= arrJ + 2 && (!N ? true : arrK + walk + (walk ? 0 : chgOf(A, N)) <= t0Of(N) + N.p.dep[N.prof][N.bi] + .01);
       if (ok) { A.ai = k; A.to = J.to; c.legs.splice(idx[r] + 1, idx[q] - idx[r]); if (!N) c.arr += arrK - arrJ; done = true; }
       break;
      }
     }
    }
    for (let r = 0; r < idx.length - 1 && !done; r++) {
     const A = c.legs[idx[r]], B = c.legs[idx[r + 1]], bA = t0Of(A), bB = t0Of(B);
     for (let m = B.ai - 1; m > B.bi && !done; m--) {
      const sm = stAt(B.p, m); if (sm == null || sm === B.from || !D.canBoard(B.p, m)) continue;
      for (let k = A.bi + 1; k <= A.ai; k++) {
       if (stAt(A.p, k) !== sm || !D.canAlight(A.p, k)) continue;
       if (bA + A.p.arr[A.prof][k] + chgOf(A, B) <= bB + B.p.dep[B.prof][m] + .01) {
        A.ai = k; A.to = sm; B.bi = m; B.from = sm; c.legs.splice(idx[r] + 1, idx[r + 1] - idx[r] - 1); done = true;
       }
       break;
      }
     }
    }
    if (!done) break;
    chg = true;
   }
   return chg;
  };
  const direct = MG.dist(from.lat, from.lon, to.lat, to.lon), want = opt.count || 5;
  /* vyřadit spojení, ke kterým existuje jiné, které odjíždí stejně nebo později a je lepší:
     – se stejným počtem jízd přijede stejně nebo dřív,
     – s menším počtem přestupů přijede nejvýš o 3 minuty později,
     – s více přestupy ušetří (pozdější odjezd + dřívější příjezd) víc než 5 minut za každý přestup navíc */
  const rides = c => c.legs.filter(l => !l.walk).length;
  /* chůze celkem (k první zastávce, přestupy, od poslední zastávky do cíle) */
  const walkT = c => (c.legs[0].walk ? 0 : (c.acc && c.acc[1]) || 0) + c.legs.reduce((x, l) => x + (l.walk ? l.dur || 0 : 0), 0) + (c.egress || 0);
  /* spojení, které odjíždí nejvýš o 3 minuty dřív, se stejně nebo méně přestupy a stejně nebo méně chůze,
     a přijede výrazně dřív (o 1 min + 2 min za každou minutu dřívějšího odjezdu), je lepší
     (201 ze Zem. tech. školy 5:42 → 6:01 proti 202 z Purkyňovy 5:44 → 6:07 s delší chůzí na obou koncích) */
  const softDom = (b, a) => { const dd = a.dep - b.dep; return b !== a && dd > 0 && dd <= 3 && rides(b) <= rides(a) && walkT(b) <= walkT(a) + 1 && b.arr <= a.arr - 1 - 2 * dd; };
  const dom = (b, a) => {
   if (b === a) return false;
   if (b.dep < a.dep) return softDom(b, a);
   const rb = rides(b), ra = rides(a);
   if (rb < ra) return b.arr <= a.arr + 3;
   if (rb === ra) return sameRidesDom(b, a);
   return b.arr <= a.arr && (b.dep - a.dep) + (a.arr - b.arr) > 5 * (rb - ra) + 2 * Math.max(0, walkTot(b) - walkTot(a) - 1);
  };
  const prune = (list) => list.filter(a => !list.some(b => dom(b, a)));
  const maxWait = c => { let mw = 0, prev = null, walk = 0;
   for (const l of c.legs) { if (l.walk) { if (prev) walk += l.dur || 0; continue; }
    if (prev) mw = Math.max(mw, t0Of(l) + l.p.dep[l.prof][l.bi] - (t0Of(prev) + prev.p.arr[prev.prof][prev.ai]) - walk);
    prev = l; walk = 0; }
   return mw; };
  let early = [];
  const collect = async (S) => {
   const results = []; let tt = t; early = [];
   /* kdy spoj opustí poslední výchozí zastávku: autobus projíždějící obcí by se jinak nacházel znovu a znovu */
   const srcW = new Map(S);
   const leave = (c, l) => { const base = l.p.T[3 * l.j] + (l.day - qday) * 1440; let best = c.dep;
    for (let k = l.bi; k < l.p.s.length; k++) { const pl = D.pl.get(l.p.s[k]), si = pl ? n.stIdx.get(pl.st) : undefined; if (si == null || !srcW.has(si)) { if (k > l.bi) break; continue; } best = Math.max(best, base + l.p.dep[l.prof][k] - srcW.get(si)); }
    return best; };
   const fin = c => {
    const firstRide = c.legs.find(l => !l.walk);
    const dep = firstRide.p.T[3 * firstRide.j] + (firstRide.day - qday) * 1440 + firstRide.p.dep[firstRide.prof][firstRide.bi];
    const firstWalk = c.legs[0].walk ? c.legs[0].dur : (S.find(x => x[0] === firstRide.from) || [0, 0])[1];
    c.dep = dep - (firstWalk || 0); c.rideDep = dep;
    c.acc = S.find(x => x[0] === (c.legs[0].walk ? c.legs[0].to : firstRide.from)) || [0, 0];
    c.board = firstRide.from;
    c.key = c.legs.filter(l => !l.walk).map(l => l.p.i + ':' + l.j).join('|');
    return c;
   };
   for (let it = 0; it < want * 4 && prune(results).length < want; it++) {
    /* časový rozpočet: aspoň jedno spuštění vždy, další jen do vyčerpání rozpočtu */
    if (it > 0 && J.over() && (prune(results).length >= 3 || J.hard())) break;
    J.cfg = resume; J.lb = lbQ;
    const r = await run(n, S, dst, tt, qday, 6, J); resume();
    if (!r.length) break;
    for (const c of r) {
     if (!c.legs.some(l => !l.walk)) continue;
     tidy(c, S); untangle(c, S);
     /* první hledání: i varianta „vyrazit hned“ (bez posunu jízd) */
     if (it === 0) early.push(fin(Object.assign({}, c, {legs: c.legs.map(l => Object.assign({}, l))})));
     /* posun na pozdější spoj může vybrat spoj jiné trasy (jede přes zastávku, kudy jede i další) → znovu rozplést */
     later(c); if (untangle(c, S)) later(c); fin(c);
     if (!results.some(x => x.key === c.key)) results.push(c);
    }
    /* další hledání od minuty po nejdřívějším nalezeném odjezdu (jinak se najde stále totéž spojení) */
    const firsts = r.map(c => { const l = c.legs.find(x => !x.walk); return l ? leave(c, l) : c.dep; }).filter(isFinite);
    if (!firsts.length) break;
    tt = Math.max(tt + 1, Math.min(...firsts) + 1);
   }
   return results;
  };
  /* nastupuje se na nejbližší zastávce k zadanému místu (a na zastávkách jen o kousek dál – do 60 m,
     nástupiště stejného jména do 150 m). Vzdálenější zastávka jen tehdy, když s ní cestující dorazí
     výrazně dřív: aspoň o 8 minut, a o 3 minuty víc za každou minutu chůze navíc nad 3 minuty */
  const near0 = src.slice().sort((x, y) => dF(x[0]) - dF(y[0]) || x[1] - y[1]);
  const nm = i => { const g = n.stArr[i], s0 = D.st.get(g); return s0 ? s0.name : ''; };
  const d0 = dF(near0[0][0]), w0 = near0[0][1], nm0 = nm(near0[0][0]);
  const prim = new Set();
  for (const [s] of near0) if (townF || dF(s) <= d0 + 60 || (nm(s) === nm0 && dF(s) <= d0 + 150)) prim.add(s);
  const srcP = src.filter(x => prim.has(x[0]));
  let results = srcP.length < src.length ? await collect(srcP) : [], early0 = early;
  if (srcP.length < src.length) {
   const alt = [];
   for (const c of (results.length && J.over() ? [] : await collect(src))) {
    if (prim.has(c.board) || results.some(x => x.key === c.key)) continue;
    const rival = results.filter(x => x.dep >= c.dep - 5);
    const bestArr = rival.length ? Math.min(...rival.map(x => x.arr)) : Infinity;
    const extra = Math.max(0, (c.acc[1] || 0) - w0);
    if (c.arr <= bestArr - (8 + 3 * Math.max(0, extra - 3))) results.push(c);
    /* nebo bez přestupu (s méně přestupy) za pár minut chůze navíc: „dojít o zastávku dál a jet rovnou“ */
    else if (rival.length && extra <= 6) { const b0 = rival.reduce((a, x) => x.arr < a.arr ? x : a); if (rides(c) < rides(b0) && c.arr <= b0.arr + 2) results.push(c); else alt.push(c); }
    else if (extra <= 8) alt.push(c);
   }
   /* širší nabídka: spojení z o kousek vzdálenější zastávky (do 8 minut chůze navíc) i tehdy, když ho žádné jiné
      nepřekoná – nic neodjíždí stejně nebo později a nepřijede stejně nebo dřív se stejně nebo méně přestupy
      (např. každých 15 minut přímá 201 ze Zem. tech. školy vedle 204 z bližší Englišovy) */
   for (const c of alt) {
    if (results.some(x => x.key === c.key)) continue;
    if (!results.some(b => (b.dep >= c.dep && b.arr <= c.arr && (rides(b) < rides(c) || (rides(b) === rides(c) && ((b.dep === c.dep && b.arr === c.arr) || sameRidesDom(b, c))))) || softDom(b, c)) && !alt.some(b => b !== c && b.dep >= c.dep && b.arr <= c.arr && rides(b) <= rides(c) && (b.dep > c.dep || b.arr < c.arr || rides(b) < rides(c)))) results.push(c);
   }
  } else { results = await collect(src); early0 = early; }
  resume();
  /* z centra obce (do centra) nic nejede: znovu ze všech zastávek obce */
  if ((coreF || coreT) && !results.length && !(J.signal && J.signal.aborted)) return searchOnce(from, to, ymd, t, Object.assign({}, opt, {allTown: true}), J);
  /* jako IDOS: podle odjezdu; ze spojení se stejným odjezdem to s dřívějším příjezdem */
  results.sort((a, b) => a.dep - b.dep || a.arr - b.arr || a.rounds - b.rounds);
  results = prune(results);
  /* bez „vyrazit večer a přečkat noc na nádraží“: když jiné spojení odjíždí později, přijede nejvýš o 15 min později
     a trvá méně než polovinu, nemá smysl ukazovat to dřívější s dlouhým čekáním */
  const dur = c => c.arr - c.dep;
  results = results.filter(c => !results.some(b => b !== c && b.dep > c.dep && b.arr <= c.arr + 15 && dur(b) * 2 < dur(c)));
  /* ani spojení s čekáním na přestup přes 2 hodiny (přes noc na zastávce), když jsou i jiná */
  if (results.some(c => maxWait(c) <= 120)) results = results.filter(c => maxWait(c) <= 120);
  /* seznam začíná co nejblíž zadanému času: když první spojení odjíždí až za víc než 8 minut,
     přidá se nahoru i varianta „vyrazit hned“ (ze spojení, která odjíždějí nejdřív, to s nejlepším příjezdem) */
  const ev = early0.filter(x => x.dep >= t - 1 && !results.some(y => y.key === x.key));
  if (ev.length && results.length) {
   const m = Math.min(...ev.map(x => x.dep));
   const e0 = ev.filter(x => x.dep <= m + 5).sort((a, b) => (a.arr + 5 * rides(a)) - (b.arr + 5 * rides(b)) || a.dep - b.dep)[0];
   /* jen bez dlouhého čekání na přestup (jinak je to totéž spojení s hodinou čekání na nádraží) a nikdy s přečkáním noci
      (večer vyrazit, 5 hodin čekat v Plotištích a přijet ve 4:46 místo prvního ranního spojení) */
   const w0 = maxWait(e0);
   if (results[0].dep - e0.dep > 8 && w0 <= 120 && (e0.arr < results[0].arr || (e0.arr <= results[0].arr + 30 && w0 <= 15))) { e0.early = true; results.unshift(e0); }
  }
  const walkOnly = direct < 1500 ? {walk: true, dur: Math.ceil(direct / WALK), dist: direct} : null;
  return {results: results.slice(0, want), n, src, dst, walkOnly, qday, want, mhdAt: cfg.mhdAt};
 };

 /* regionální linky uvnitř města: hledá se dvakrát – bez omezení (A) a bez regionálních jízd uvnitř města, kde aspoň na jednom
    konci jezdí MHD (B). Spojení z A s takovou jízdou zůstane jen tam, kde MHD (B) kolem stejného odjezdu přijede
    o víc než 15 minut později nebo nejede vůbec (v noci) – jinak má přednost MHD (Opava, Nemocnice → Východní nádraží trolejbusem,
    ne linkou 241). Tvrdý zákaz by vedl k nesmyslům: přejet cíl regionálkou a vracet se MHD (Suché Lazce → Východní nádraží). */
 const ridesN = c => c.legs.filter(l => !l.walk).length;
 const isReg = l => { const k = (D.ln.get(l.p.l) || {}).k; return k === 'regio' || k === 'mezi'; };
 /* regionální jízda začíná a končí ve stejném městě – sama, nebo jako výlet ven z města a zpět dalšími jízdami
    (732 Chomutov → Jirkov a MHD zpět do Chomutova);
    mhd = jen tam, kde aspoň na jednom konci jezdí MHD */
 const regLoop = (n, c, mhd) => {
  const L = c.legs.filter(l => !l.walk);
  for (let i = 0; i < L.length; i++) {
   if (!isReg(L[i])) continue;
   const a = L[i].from, ca = n.cityOf[a]; if (ca < 0) continue;
   for (let j = i; j < L.length; j++) {
    const b = L[j].to;
    if (b !== a && n.cityOf[b] === ca && (!mhd || (n.mhdAt && (n.mhdAt[a] >= MHD_MIN || n.mhdAt[b] >= MHD_MIN)))) return true;
   }
  }
  return false;
 };
 const regIn = (n, c) => regLoop(n, c, true);
 R.regIn = regIn;
 const searchReg = async (from, to, ymd, t, opt, J) => {
  opt = opt || {}; J = J || mkJob(opt);
  const oA = Object.assign({}, opt, {noReg: true});
  const A = await searchOnce(from, to, ymd, t, oA, J);
  if (A.n && A.mhdAt) A.n.mhdAt = A.mhdAt;
  if (opt.noReg || A.err || !A.results || !A.results.some(c => regIn(A.n, c))) return A;
  /* po vyčerpání rozpočtu bez druhého hledání: MHD varianty se hledají jen mezi nalezenými spojeními */
  const B = J.over() ? {results: []} : await searchOnce(from, to, ymd, t, Object.assign({}, opt, {noReg: false}), J);
  if (!B || !B.results) return A;
  const n = A.n, want = A.want || 5, regCity = c => regLoop(n, c, false);
  n.mhdAt = A.mhdAt;
  let As = A.results.slice();
  const merge = () => {
   const all = []; for (const c of B.results.concat(As)) if (!all.some(x => x.key === c.key)) all.push(c);
   /* „MHD varianta“ = bez regionální jízdy uvnitř jednoho města (ani na okraji, kde MHD jezdí málo) */
   const mhdAlt = all.filter(b => !regCity(b));
   /* regionálka uvnitř města s MHD jen tam, kde MHD do 20 minut od jejího odjezdu nejede
      nebo přijede o víc než 15 minut později (v noci, okrajové části) */
   let out = all.filter(c => !regIn(n, c) || !mhdAlt.some(b => Math.abs(b.dep - c.dep) <= 20 && b.arr <= c.arr + 15));
   /* z hledání bez regionálek uvnitř města vyřadit nesmysly typu „přejet cíl regionálkou a vrátit se MHD“,
      když existuje jiná rozumná varianta */
   if (out.some(x => !regCity(x))) out = out.filter(b => !regCity(b) || As.some(a => a.key === b.key));
   /* bez spojení, která jiné přebije (odjede stejně nebo později, přijede stejně nebo dřív, ne víc přestupů) */
   const keep = out.filter(x => x.early || !out.some(y => y !== x && y.dep >= x.dep && y.arr <= x.arr && (ridesN(y) < ridesN(x) ? walkTot(y) <= walkTot(x) + 2 : ridesN(y) === ridesN(x) && sameRidesDom(y, x))));
   keep.sort((a, b) => (a.early ? -1 : 0) - (b.early ? -1 : 0) || a.dep - b.dep || a.arr - b.arr);
   return keep;
  };
  let keep = merge();
  /* MHD nahradila víc regionálek, než kolik spojů zbylo (průmyslová zóna, kam MHD jezdí jen na směny):
     dohledat další spoje za posledním odjezdem, ať nabídka nemá několikahodinovou díru */
  for (let r = 0; r < 2 && keep.length < want && As.length >= want && !J.over(); r++) {
   const t2 = Math.max(...As.map(c => c.dep)) + 1;
   if (t2 >= 1440) break;
   const A2 = await searchOnce(from, to, ymd, t2, oA, J);
   n.mhdAt = A.mhdAt;
   if (!A2 || !A2.results) break;
   const add = A2.results.filter(c => !c.early && c.dep >= t2 - .01 && !As.some(a => a.key === c.key));
   if (!add.length) break;
   As = As.concat(add); keep = merge();
  }
  return Object.assign({}, A, {results: keep.slice(0, want)});
 };

 /* z obce (do obce) jako v IDOS: když všechna spojení jedou jen autobusem, zkusí se i vlak (a naopak) – z „Opavy“ do Velkých
    Hoštic vlak S11 z Opavy východ vedle autobusu 140 z Východního nádraží. Přidají se varianty, které přijedou nejvýš
    o 10 minut později než nejlepší spojení s podobným odjezdem a nemají víc přestupů */
 const isTrainLeg = l => !l.walk && (D.ln.get(l.p.l) || {}).k === 'vlak';
 R.search = async (from, to, ymd, t, opt) => {
  opt = opt || {};
  const J = mkJob(opt);
  const res = await searchReg(from, to, ymd, t, opt, J);
  if (res && !res.err) res.partial = J.cut;
  const town = (from && from.stops && from.stops.length) || (to && to.stops && to.stops.length);
  if (!town || opt.ban || !res || res.err || !res.results || !res.results.length || J.over()) return res;
  const R0 = res.results, nT = R0.filter(c => c.legs.some(isTrainLeg)).length;
  const ban = nT * 4 <= R0.length ? 'bus' : nT * 4 >= R0.length * 3 ? 'train' : null;
  if (!ban) return res;
  const X = await searchOnce(from, to, ymd, t, Object.assign({}, opt, {noReg: true, ban}), J);
  if (!X || !X.results || !X.results.length) return res;
  const rides = c => c.legs.filter(l => !l.walk).length;
  const add = X.results.filter(c => {
   if (c.early || R0.some(r => r.key === c.key)) return false;
   const near = R0.filter(r => Math.abs(r.dep - c.dep) <= 30);
   if (!near.length) return c.dep <= Math.max(...R0.map(r => r.dep));
   const b = near.reduce((a, r) => r.arr < a.arr ? r : a);
   return c.arr <= b.arr + 10 && rides(c) <= rides(b) + (c.arr < b.arr - 10 ? 1 : 0);
  });
  if (!add.length) return res;
  const all = R0.concat(add).sort((a, b) => (a.early ? -1 : 0) - (b.early ? -1 : 0) || a.dep - b.dep || a.arr - b.arr);
  return Object.assign({}, res, {results: all.slice(0, Math.max(res.want || 0, R0.length))});
 };
})();
