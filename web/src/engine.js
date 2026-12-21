/* Zvuk jízdy vozidlem (3D jízda): syntéza přímo v prohlížeči (Web Audio), žádné nahrávky.
   Zvuky jsou poskládané z fyzikálních dějů, ne z „bzučících“ oscilátorů:
   - naftový motor: jeden pracovní cyklus všech válců (zážehové pulzy s rezonancí výfuku, každý válec trochu jiný)
     se přehrává ve smyčce rychlostí podle otáček; zvlášť zvuk bez zátěže a pod zátěží (prolínají se podle plynu),
     klepání vstřikování, turbo s doběhem, řazení automatické převodovky (otáčky klesnou, krátce bez tahu)
   - elektrická vozidla: střídač (VVVF) – při rozjezdu stálý tón nosné frekvence s postranními pásmy,
     pak synchronní režimy, kdy tón roste s rychlostí a po stupních klesá (typický „zpívající“ rozjezd),
     magnetický hukot motoru, převodovka; hlasitost podle tahu a elektrodynamického brzdění
   - kolejová vozidla: valení kol, zvonění kolejnice, rázy obou podvozků na stycích kolejnic, pískání kol v obloucích
   - silniční: valení pneumatik, vítr při vyšší rychlosti
   - v zastávce syčení vzduchu (brzdy, dveře); celé je to slyšet „zevnitř vozu“ (tlumení a malá ozvěna kabiny). */

let ctx = null;
export function audioCtx() {
 try { ctx = ctx || new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state === 'suspended') ctx.resume(); } catch (_) { ctx = null; }
 return ctx;
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/* deterministická náhoda (stejný zvuk při každém spuštění) */
const rng = seed => { let s = seed >>> 0 || 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; };

/* ---------- předpočítané zvuky (jednou za běh aplikace) ---------- */
const BUF = new Map();
function cached(c, key, make) { if (!BUF.has(key)) BUF.set(key, make()); return BUF.get(key); }
/* růžový šum (valení, vzduch) */
function pinkBuf(c) {
 return cached(c, 'pink', () => {
  const n = c.sampleRate * 3, b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0), R = rng(7);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < n; i++) { const w = R() * 2 - 1; b0 = .99886 * b0 + w * .0555179; b1 = .99332 * b1 + w * .0750759; b2 = .969 * b2 + w * .153852; b3 = .8665 * b3 + w * .3104856; b4 = .55 * b4 + w * .5329522; b5 = -.7616 * b5 - w * .016898; d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * .5362) * .11; b6 = w * .115926; }
  /* plynulý přechod konce do začátku smyčky */
  const f = Math.round(c.sampleRate * .05); for (let i = 0; i < f; i++) { const k = i / f; d[n - f + i] = d[n - f + i] * (1 - k) + d[i] * k; }
  return b;
 });
}
function whiteBuf(c) {
 return cached(c, 'white', () => { const n = c.sampleRate, b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0), R = rng(11); for (let i = 0; i < n; i++) d[i] = R() * 2 - 1; return b; });
}
/* jeden pracovní cyklus čtyřdobého motoru (2 otáčky) při 1000 ot/min: cyl zážehů s rezonancí výfukového potrubí */
function dieselBuf(c, cyl, hard, seed) {
 return cached(c, 'd' + cyl + (hard ? 'h' : 's') + seed, () => {
  const sr = c.sampleRate, T = 0.12, n = Math.round(T * sr), b = c.createBuffer(1, n, sr), d = b.getChannelData(0), R = rng(seed);
  for (let k = 0; k < cyl; k++) {
   const t0 = Math.round((k / cyl + (R() - .5) * .018) * n), amp = .7 + R() * .6;
   const f1 = 70 + R() * 40, f2 = 190 + R() * 90, tau = (hard ? .0075 : .011) * sr, len = Math.min(n, Math.round(tau * 7));
   let lp = 0;
   for (let i = 0; i < len; i++) {
    const t = i / sr, env = Math.exp(-i / tau) * (1 - Math.exp(-i / (sr * .0006)));
    lp += ((R() * 2 - 1) - lp) * (hard ? .35 : .18);
    const v = Math.sin(2 * Math.PI * f1 * t) * .9 + Math.sin(2 * Math.PI * f2 * t) * (hard ? .45 : .25) + lp * (hard ? 1.4 : .7);
    d[(t0 + i) % n] += amp * env * v;
   }
  }
  let m = 0; for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(d[i])); for (let i = 0; i < n; i++) d[i] /= m || 1;
  return b;
 });
}
/* ráz kola na styku kolejnic: tupý úder, klepnutí a krátké zazvonění kovu */
function clackBuf(c, heavy) {
 return cached(c, 'clack' + (heavy ? 'h' : ''), () => {
  const sr = c.sampleRate, n = Math.round(sr * .22), b = c.createBuffer(1, n, sr), d = b.getChannelData(0), R = rng(heavy ? 5 : 3);
  let lp = 0;
  for (let i = 0; i < n; i++) {
   const t = i / sr; lp += ((R() * 2 - 1) - lp) * .25;
   d[i] = Math.sin(2 * Math.PI * (heavy ? 58 : 72) * t) * Math.exp(-t / .045) * 1.1 + lp * Math.exp(-t / .012) * 1.3 + Math.sin(2 * Math.PI * 2150 * t) * Math.exp(-t / .03) * .12 + Math.sin(2 * Math.PI * 940 * t) * Math.exp(-t / .02) * .2;
  }
  return b;
 });
}
/* malá ozvěna kabiny */
function roomIR(c) {
 return cached(c, 'room', () => {
  const sr = c.sampleRate, n = Math.round(sr * .45), b = c.createBuffer(2, n, sr);
  for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch), R = rng(21 + ch); let lp = 0; for (let i = 0; i < n; i++) { lp += ((R() * 2 - 1) - lp) * .3; d[i] = lp * Math.exp(-i / (sr * .09)) * (i < sr * .004 ? 0 : 1); } }
  return b;
 });
}

/* druh zvuku podle 3D modelu (spec.kind z models3d.js) */
export function soundKind(spec) {
 const k = spec && spec.kind || 'bus';
 if (k === 'trol') return 'trol';
 if (k === 'tram') return 'tram';
 if (k === 'metro') return 'metro';
 if (/^train/.test(k)) return spec.dsl || /d$/.test(k) ? 'dmu' : 'emu';
 return k === 'coach' ? 'coach' : 'bus';
}

/* parametry střídače: nosná při rozjezdu, el. frekvence motoru na 1 km/h, synchronní stupně, hlasitost */
const VVVF = {
 tram: {fc: 1050, kf: 1.55, steps: [15, 9, 5, 3], lo: 700, hi: 1650, vol: .05},
 trol: {fc: 2350, kf: 1.45, steps: [27, 15, 9], lo: 1500, hi: 3200, vol: .022},
 metro: {fc: 620, kf: 1.35, steps: [21, 15, 9, 5, 3], lo: 520, hi: 1300, vol: .07},
 emu: {fc: 850, kf: .9, steps: [15, 9, 5, 3], lo: 600, hi: 1500, vol: .045},
 dmu: null,
};

/* celková hlasitost podle druhu (elektrická vozidla jsou tišší – zesílit, aby byla slyšet stejně jako autobus) */
const LVL = {bus: .8, coach: .8, dmu: .7, trol: 2.4, tram: 1.9, metro: 1.6, emu: 1.9};

export function makeEngine(kind) {
 const c = audioCtx(); if (!c) return null;
 const lim = c.createDynamicsCompressor(); lim.threshold.value = -6; lim.knee.value = 2; lim.ratio.value = 14; lim.attack.value = .002; lim.release.value = .12; lim.connect(c.destination);
 const out = c.createGain(); out.gain.value = 0; out.connect(lim);
 /* „zevnitř vozu“: tlumení výšek, komprese, trocha ozvěny */
 const comp = c.createDynamicsCompressor(); comp.threshold.value = -20; comp.ratio.value = 3.5; comp.attack.value = .01; comp.release.value = .2; comp.connect(out);
 const cabin = c.createBiquadFilter(); cabin.type = 'lowpass'; cabin.frequency.value = kind === 'metro' ? 6500 : 5200; cabin.Q.value = .5; cabin.connect(comp);
 const bus = c.createGain(); bus.connect(cabin);
 try { const rv = c.createConvolver(), wet = c.createGain(); rv.buffer = roomIR(c); wet.gain.value = kind === 'metro' ? .3 : .16; bus.connect(rv); rv.connect(wet); wet.connect(cabin); } catch (_) {}
 const nodes = [], st = {v: 0, gear: 1, clk: 0, shiftT: 0, spool: 0, stopped: false, turn: 0, mode: -1, pLoad: 0};
 const g = (v, to) => { const x = c.createGain(); x.gain.value = v; x.connect(to || bus); return x; };
 const osc = (type, f, to) => { const o = c.createOscillator(); o.type = type; o.frequency.value = f; o.connect(to); o.start(); nodes.push(o); return o; };
 const loop = (buf, to, rate) => { const s = c.createBufferSource(); s.buffer = buf; s.loop = true; if (rate) s.playbackRate.value = rate; s.connect(to); s.start(0, Math.random() * buf.duration); nodes.push(s); return s; };
 const filt = (type, f, q, to, gain) => { const x = c.createBiquadFilter(); x.type = type; x.frequency.value = f; x.Q.value = q || .7; if (gain != null) x.gain.value = gain; if (to) x.connect(to); return x; };
 const set = (p, v, t) => { try { p.setTargetAtTime(v, c.currentTime, t || .08); } catch (_) { p.value = v; } };

 const rail = kind === 'tram' || kind === 'emu' || kind === 'dmu' || kind === 'metro';
 const diesel = kind === 'bus' || kind === 'coach' || kind === 'dmu';
 const P = {};
 /* valení: pneumatiky (široký šum s vrcholem kolem 0,9 kHz) nebo kola po kolejích (hukot + zvonění kolejnice) */
 P.rollG = g(0); P.rollF = filt('bandpass', rail ? 420 : 850, rail ? .9 : .6, P.rollG); loop(pinkBuf(c), P.rollF);
 P.rollLo = g(0); loop(pinkBuf(c), filt('lowpass', rail ? 160 : 120, .8, P.rollLo), .5);
 if (rail) { P.ringG = g(0); loop(whiteBuf(c), filt('bandpass', kind === 'tram' ? 1900 : 1600, 14, P.ringG)); }
 else { P.windG = g(0); loop(pinkBuf(c), filt('highpass', 1300, .5, P.windG), 1.3); }
 if (diesel) {
  /* motor: měkký (bez zátěže) a tvrdý (pod zátěží) cyklus; výfuk = dolní propust, rezonance karoserie */
  const cyl = kind === 'dmu' ? 12 : 6;
  P.rpm0 = 1000; P.exh = filt('lowpass', 500, 1.1, null); P.body = filt('peaking', kind === 'dmu' ? 75 : 105, 1.4, null, 7);
  P.exh.connect(P.body); P.engG = g(0); P.body.connect(P.engG);
  P.softG = c.createGain(); P.softG.connect(P.exh); P.hardG = c.createGain(); P.hardG.gain.value = 0; P.hardG.connect(P.exh);
  P.soft = loop(dieselBuf(c, cyl, false, kind === 'coach' ? 31 : 17), P.softG, .7); P.hard = loop(dieselBuf(c, cyl, true, kind === 'coach' ? 37 : 23), P.hardG, .7);
  /* klepání vstřikování (typický naftový „klap“) */
  P.clatG = g(0); P.clat = loop(dieselBuf(c, cyl, true, 41), filt('highpass', 1900, .7, P.clatG), .7);
  /* turbo: tichý pískot s doběhem */
  P.turG = g(0); P.tur = osc('sine', 2500, P.turG); P.turN = g(0); loop(whiteBuf(c), filt('bandpass', 3200, 4, P.turN));
  /* motorový vlak: hydrodynamická převodovka (hučení podle otáček) */
  if (kind === 'dmu') { P.hydG = g(0); P.hyd = osc('triangle', 300, filt('lowpass', 900, .7, P.hydG)); }
 }
 const V = VVVF[kind];
 if (V) {
  /* střídač: nosná s frekvenční modulací (postranní pásma), druhá harmonická; magnetický hukot motoru; převodovka */
  P.whG = g(0); P.whF = filt('lowpass', 5000, .5, P.whG);
  P.car = osc('sine', V.fc, P.whF); P.car2 = osc('triangle', V.fc * 2, g(.25, P.whF));
  P.modG = c.createGain(); P.modG.gain.value = 0; P.modG.connect(P.car.frequency); P.mod = osc('sine', 20, P.modG);
  P.mod2G = c.createGain(); P.mod2G.gain.value = 0; P.mod2G.connect(P.car2.frequency); P.mod.connect(P.mod2G);
  P.magG = g(0); P.mag = osc('sawtooth', 40, filt('lowpass', 700, 1.2, P.magG));
  P.gearG = g(0); P.gear = osc('sine', 200, P.gearG);
 }
 /* pískání kol v obloucích */
 if (rail) { P.sqG = g(0); P.sq = osc('sine', kind === 'tram' ? 3900 : 3300, P.sqG); P.sqL = c.createGain(); P.sqL.gain.value = 60; P.sqL.connect(P.sq.frequency); osc('sine', 6.5, P.sqL); }
 /* klid: brum měničů / ventilace, u autobusu volnoběh je v motoru */
 P.humG = g(0); osc('sine', kind === 'trol' || kind === 'tram' || kind === 'metro' || kind === 'emu' ? 100 : 50, filt('lowpass', 400, .7, P.humG));
 P.fanG = g(0); loop(pinkBuf(c), filt('bandpass', 700, .5, P.fanG), .8);

 const clack = (t, vol, heavy) => {
  const s = c.createBufferSource(), e = c.createGain(); s.buffer = clackBuf(c, heavy); s.playbackRate.value = .92 + Math.random() * .16; e.gain.value = vol; s.connect(e); e.connect(bus); s.start(t);
 };
 /* geometrie podvozků: rozvor, vzdálenost podvozků (posluchač sedí nad předním) */
 const GEO = kind === 'tram' ? {ax: 1.8, bg: 11, joint: 30} : kind === 'metro' ? {ax: 2.2, bg: 12.6, joint: 25} : {ax: 2.6, bg: 17.5, joint: 25};
 const api = {
  kind,
  /* v = rychlost (m/s), a = zrychlení (m/s²), dt = krok (s), turn = rychlost otáčení (°/s) */
  update(v, a, dt, turn) {
   if (st.stopped) return; const t = c.currentTime, vk = v * 3.6, mv = clamp(v / 16, 0, 1);
   let load = clamp(a / 1.1, -1, 1);
   st.turn += ((turn || 0) - st.turn) * Math.min(1, (dt || .016) * 3);
   set(P.rollG.gain, (rail ? .12 : .13) * Math.pow(mv, 1.3)); set(P.rollF.frequency, (rail ? 300 : 600) + vk * (rail ? 6 : 7));
   set(P.rollLo.gain, (rail ? .25 : .2) * Math.pow(mv, 1.1));
   if (P.ringG) set(P.ringG.gain, .012 * Math.pow(mv, 1.5));
   if (P.windG) set(P.windG.gain, .05 * Math.pow(clamp((vk - 35) / 50, 0, 1), 2));
   if (diesel) {
    /* automatická převodovka: při přeřazení na chvíli bez tahu a otáčky klesnou */
    const tops = kind === 'dmu' ? [0, 35, 70, 200] : kind === 'coach' ? [0, 14, 28, 45, 64, 85, 200] : [0, 16, 31, 48, 66, 200];
    let gear = st.gear; while (gear < tops.length - 1 && vk > tops[gear] + 2) gear++; while (gear > 1 && vk < tops[gear - 1] - 3) gear--;
    if (gear !== st.gear) { st.gear = gear; st.shiftT = t + (kind === 'dmu' ? .6 : .38); }
    const shifting = t < st.shiftT; if (shifting) load = Math.min(load, .05);
    const lo = tops[gear - 1], hi = tops[gear], fr = clamp((vk - lo) / Math.max(1, hi - lo), 0, 1);
    const idle = kind === 'dmu' ? 600 : kind === 'coach' ? 620 : 680, max = kind === 'dmu' ? 1850 : 2150;
    const pos = Math.max(0, load);
    const rpm = v < .3 && pos < .1 ? idle : idle + (max - idle) * (.15 + .8 * fr) * (.78 + .22 * pos);
    const rate = rpm / P.rpm0;
    set(P.soft.playbackRate, rate, .09); set(P.hard.playbackRate, rate, .09); set(P.clat.playbackRate, rate, .09);
    set(P.softG.gain, 1 - .7 * pos, .1); set(P.hardG.gain, .15 + .95 * pos, .1);
    set(P.exh.frequency, 260 + rpm * .18 + pos * 900, .1);
    set(P.engG.gain, (kind === 'dmu' ? .5 : .42) * (.5 + .4 * pos + .2 * fr), .12);
    set(P.clatG.gain, (kind === 'dmu' ? .012 : .02) * (.6 + .4 * rate), .1);
    /* turbo: roztáčí se pomalu pod zátěží, dobíhá; při ubrání plynu krátké „ššš“ */
    st.spool += ((pos > .3 && rpm > 1100 ? 1 : 0) - st.spool) * Math.min(1, dt * (pos > .3 ? .9 : .6));
    set(P.turG.gain, .007 * st.spool, .1); set(P.tur.frequency, 1700 + 2600 * st.spool + rpm * .4, .15); set(P.turN.gain, .006 * st.spool, .1);
    if (st.pLoad > .45 && load < .1 && st.spool > .5) api.puff(.04 * st.spool);
    if (P.hydG) { set(P.hydG.gain, .03 * mv * (.5 + .5 * pos)); set(P.hyd.frequency, 120 + rpm * .2); }
   }
   if (V) {
    /* střídač: asynchronní nosná při rozjezdu, pak synchronní stupně (tón roste a po stupních klesá) */
    const fm = vk * V.kf;
    let fc = V.fc, k = 0;
    if (fm > V.lo / V.steps[0]) {
     let m = st.mode < 0 ? 0 : st.mode;
     while (m < V.steps.length - 1 && V.steps[m] * fm > V.hi) m++;
     while (m > 0 && V.steps[m - 1] * fm < V.lo * 1.08) m--;
     st.mode = m; k = V.steps[m]; fc = k * fm;
    } else st.mode = -1;
    const single = fm * V.steps[V.steps.length - 1] > V.hi;     /* nejvyšší rychlost: jen harmonické motoru */
    set(P.car.frequency, single ? fm * 6 : fc, .03); set(P.car2.frequency, single ? fm * 12 : fc * 2, .03);
    set(P.mod.frequency, Math.max(4, fm * 2), .05); set(P.modG.gain, k ? fc * .06 : 220, .05); set(P.mod2G.gain, k ? fc * .12 : 440, .05);
    const effort = v < .15 ? 0 : clamp(.2 + Math.abs(load) * 1.1, 0, 1.2) * (single ? .45 : 1);
    set(P.whG.gain, V.vol * effort, .07);
    set(P.mag.frequency, Math.max(20, fm * 2), .05); set(P.magG.gain, v < .15 ? 0 : .035 * (.3 + Math.abs(load)) * (.4 + .6 * mv), .08);
    set(P.gear.frequency, 40 + vk * (kind === 'tram' ? 11 : 8), .05); set(P.gearG.gain, .006 * Math.pow(mv, 1.4) * (.5 + .5 * Math.abs(load)), .1);
   }
   if (P.sqG) { const sq = v > 1.5 ? clamp((Math.abs(st.turn) - (kind === 'tram' ? 5 : 3)) / 10, 0, 1) : 0; set(P.sqG.gain, (kind === 'tram' ? .018 : .01) * sq * (.6 + .4 * Math.sin(t * 1.7)), .15); }
   const still = v < .3;
   set(P.humG.gain, still ? (diesel && kind !== 'dmu' ? .01 : .035) : .01);
   set(P.fanG.gain, still ? .018 : .008);
   /* rázy na stycích: přední podvozek (pod posluchačem) hlasitě, zadní slaběji */
   if (rail && v > 1) {
    st.clk += v * dt;
    if (st.clk >= GEO.joint) {
     st.clk -= GEO.joint * (.9 + Math.random() * .2);
     const vol = clamp(.08 + v / 110, .08, .3) * (kind === 'tram' ? .7 : 1), t0 = t + .01;
     clack(t0, vol, kind !== 'tram'); clack(t0 + GEO.ax / v, vol * .9, kind !== 'tram');
     clack(t0 + GEO.bg / v, vol * .45, false); clack(t0 + (GEO.bg + GEO.ax) / v, vol * .4, false);
    }
   }
   st.pLoad = load; st.v = v;
  },
  /* krátký výdech vzduchu (turbo / ventil) */
  puff(vol) {
   const t = c.currentTime, s = c.createBufferSource(), h = filt('bandpass', 2600, .8, null), e = c.createGain(); s.buffer = whiteBuf(c);
   s.connect(h); h.connect(e); e.connect(bus); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(vol, t + .03); e.gain.exponentialRampToValueAtTime(.0005, t + .45); s.start(t); s.stop(t + .5);
  },
  /* syčení vzduchu (brzdy, dveře) v zastávce */
  hiss() {
   if (st.stopped) return; const t = c.currentTime, s = c.createBufferSource(), h = filt('highpass', 2200, .6, null), e = c.createGain(); s.buffer = whiteBuf(c); s.loop = true;
   s.connect(h); h.connect(e); e.connect(bus);
   e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(.06, t + .04); e.gain.setTargetAtTime(.03, t + .1, .15); e.gain.exponentialRampToValueAtTime(.0008, t + 1.1); s.start(t); s.stop(t + 1.15);
  },
  on() { st.stopped = false; audioCtx(); set(out.gain, LVL[kind] || 1, .3); },
  off() { set(out.gain, 0, .15); },
  stop() {
   if (st.stopped) return; st.stopped = true; set(out.gain, 0, .1);
   setTimeout(() => { for (const n of nodes) { try { n.stop(); } catch (_) {} try { n.disconnect(); } catch (_) {} } try { comp.disconnect(); out.disconnect(); lim.disconnect(); } catch (_) {} }, 400);
  },
 };
 return api;
}
