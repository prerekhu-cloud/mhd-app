/* Zvuk jízdy vozidlem (3D jízda): syntéza přímo v prohlížeči (Web Audio), žádné nahrávky.
   Každý druh vozidla zní jinak a zvuk se řídí rychlostí a zrychlením:
   - autobus a dálkový autobus: naftový motor (otáčky podle rychlosti a rychlostního stupně, řazení), turbo, pneumatiky
   - trolejbus: tichý pískot střídače (výška podle rychlosti), valení pneumatik, v zastávce kompresor
   - tramvaj: pískot motorů, hukot kol po kolejích, rázy na stycích kolejnic
   - elektrický vlak: trakční motory, kola po kolejích, rázy podvozků na stycích
   - motorový vlak: velký naftový motor (nízké otáčky), kola po kolejích, rázy
   - metro: výrazný pískot střídače a hukot v tunelu
   V zastávce se ozve syčení vzduchu (brzdy / dveře). */

let ctx = null;
export function audioCtx() {
 try { ctx = ctx || new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state === 'suspended') ctx.resume(); } catch (_) { ctx = null; }
 return ctx;
}
let noiseBuf = null;
function noise(c) {
 if (!noiseBuf) {
  const n = c.sampleRate * 2, b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
  /* hnědý šum (víc basů než bílý) – zní jako valení a vzduch */
  let last = 0; for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; last = (last + .02 * w) / 1.02; d[i] = last * 3.5; }
  noiseBuf = b;
 }
 const s = c.createBufferSource(); s.buffer = noiseBuf; s.loop = true; s.loopStart = Math.random(); return s;
}
let whiteBuf = null;
function white(c) {
 if (!whiteBuf) { const n = c.sampleRate, b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; whiteBuf = b; }
 const s = c.createBufferSource(); s.buffer = whiteBuf; s.loop = true; return s;
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/* druh zvuku podle 3D modelu (spec.kind z models3d.js) */
export function soundKind(spec) {
 const k = spec && spec.kind || 'bus';
 if (k === 'trol') return 'trol';
 if (k === 'tram') return 'tram';
 if (k === 'metro') return 'metro';
 if (/^train/.test(k)) return spec.dsl || /d$/.test(k) ? 'dmu' : 'emu';
 return k === 'coach' ? 'coach' : 'bus';
}

export function makeEngine(kind) {
 const c = audioCtx(); if (!c) return null;
 const out = c.createGain(); out.gain.value = 0; out.connect(c.destination);
 const comp = c.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 4; comp.connect(out);
 const nodes = [], st = {d: 0, v: 0, gear: 1, clk: 0, last: c.currentTime, stopped: false};
 const g = (v, to) => { const x = c.createGain(); x.gain.value = v; x.connect(to || comp); return x; };
 const osc = (type, f, to) => { const o = c.createOscillator(); o.type = type; o.frequency.value = f; o.connect(to); o.start(); nodes.push(o); return o; };
 const src = (s, to) => { s.connect(to); s.start(); nodes.push(s); return s; };
 const lp = (f, q, to) => { const x = c.createBiquadFilter(); x.type = 'lowpass'; x.frequency.value = f; x.Q.value = q || .7; if (to) x.connect(to); return x; };
 const bp = (f, q, to) => { const x = c.createBiquadFilter(); x.type = 'bandpass'; x.frequency.value = f; x.Q.value = q || 1; if (to) x.connect(to); return x; };
 const set = (p, v, t) => { try { p.setTargetAtTime(v, c.currentTime, t || .08); } catch (_) { p.value = v; } };

 const rail = kind === 'tram' || kind === 'emu' || kind === 'dmu' || kind === 'metro';
 const diesel = kind === 'bus' || kind === 'coach' || kind === 'dmu';
 const P = {};
 /* valení: pneumatiky (šum v nižších pásmech) nebo kola po kolejích (hukot + kovový tón) */
 P.rollG = g(0); P.rollF = lp(300, .8, P.rollG); src(noise(c), P.rollF);
 if (rail) { P.railG = g(0); P.railF = bp(820, 6, P.railG); src(white(c), P.railF); }
 if (diesel) {
  /* naftový motor: zapalování jako pulzy (pila) přes dolní propust + „bublání“ šumu modulované zapalováním */
  const cyl = kind === 'dmu' ? 12 : 6;
  P.cyl = cyl; P.engG = g(0); P.engF = lp(320, 2.2, P.engG);
  P.fire = osc('sawtooth', 40, P.engF); P.fire2 = osc('square', 20, g(.18, P.engF));
  P.chugG = g(0); P.chugAM = c.createGain(); P.chugAM.gain.value = 0; P.chugAM.connect(P.chugG); src(noise(c), bp(160, 1.2, P.chugAM));
  P.lfoG = c.createGain(); P.lfoG.gain.value = .5; P.lfoG.connect(P.chugAM.gain); P.lfo = osc('square', 20, P.lfoG);
  /* turbo */
  P.turG = g(0); P.tur = osc('sine', 2600, P.turG);
 }
 if (!diesel || kind === 'dmu') {
  /* elektrické vozidlo (a u motorového vlaku hydrodynamická převodovka): pískot střídače / motorů */
  P.whG = g(0); P.whF = lp(4000, .5, P.whG); P.wh1 = osc(kind === 'metro' ? 'sawtooth' : 'triangle', 300, P.whF); P.wh2 = osc('sine', 900, g(.35, P.whF));
  if (kind === 'trol' || kind === 'metro') P.wh3 = osc('sine', 1800, g(.15, P.whF));
 }
 /* klid: u trolejbusu a tramvaje tichý brum měničů a ventilace */
 P.humG = g(0); osc('sine', kind === 'trol' || kind === 'tram' || kind === 'metro' ? 100 : 50, P.humG);

 const click = (t, vol, f) => {
  /* ráz kola na styku kolejnic: krátký kovový úder */
  const s = white(c), b = bp(f || 1700, 3, null), e = c.createGain(); s.connect(b); b.connect(e); e.connect(comp);
  e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(vol, t + .004); e.gain.exponentialRampToValueAtTime(.0008, t + .09);
  const lo = c.createOscillator(), le = c.createGain(); lo.type = 'sine'; lo.frequency.value = 75; lo.connect(le); le.connect(comp);
  le.gain.setValueAtTime(0, t); le.gain.linearRampToValueAtTime(vol * .9, t + .006); le.gain.exponentialRampToValueAtTime(.0008, t + .14);
  s.start(t); s.stop(t + .12); lo.start(t); lo.stop(t + .16);
 };
 const api = {
  kind,
  /* v = rychlost (m/s), a = zrychlení (m/s²), dt = krok (s) */
  update(v, a, dt) {
   if (st.stopped) return; const t = c.currentTime, vk = v * 3.6, mv = clamp(v / 14, 0, 1), load = clamp(a / 1.1, -1, 1);
   set(P.rollG.gain, (rail ? .1 : .16) * Math.pow(mv, 1.2)); set(P.rollF.frequency, 160 + vk * 9);
   if (P.railG) set(P.railG.gain, .022 * mv);
   if (diesel) {
    /* rychlostní stupně: otáčky klesnou po přeřazení */
    const tops = kind === 'dmu' ? [0, 30, 60, 200] : kind === 'coach' ? [0, 12, 24, 38, 55, 75, 200] : [0, 14, 27, 42, 60, 200];
    let gear = st.gear; while (gear < tops.length - 1 && vk > tops[gear] + 2) gear++; while (gear > 1 && vk < tops[gear - 1] - 2) gear--; st.gear = gear;
    const lo = tops[gear - 1], hi = tops[gear], fr = clamp((vk - lo) / Math.max(1, hi - lo), 0, 1);
    const idle = kind === 'dmu' ? 600 : 700, max = kind === 'dmu' ? 1800 : 2100;
    const rpm = v < .3 ? idle : idle + (max - idle) * (.18 + .82 * fr) * (.75 + .25 * Math.max(0, load));
    const fire = rpm / 60 * P.cyl / 2;
    set(P.fire.frequency, fire, .05); set(P.fire2.frequency, fire / 2, .05); set(P.lfo.frequency, fire / 2, .05);
    set(P.engF.frequency, 180 + rpm * .22 + Math.max(0, load) * 260, .08);
    set(P.engG.gain, (kind === 'dmu' ? .34 : .28) * (.45 + .55 * Math.max(0, load) + .2 * fr));
    set(P.chugG.gain, .22 * (.5 + .5 * Math.max(0, load)));
    set(P.turG.gain, .012 * clamp((rpm - 1100) / 900, 0, 1) * Math.max(0, load), .2); set(P.tur.frequency, 1800 + rpm * .9, .2);
   }
   if (P.wh1) {
    /* pískot: výška roste s rychlostí, hlasitý při rozjezdu a elektrodynamickém brzdění */
    const base = kind === 'metro' ? 240 : kind === 'trol' ? 420 : kind === 'tram' ? 300 : 260;
    const f = base + vk * (kind === 'metro' ? 26 : kind === 'trol' ? 22 : 17);
    set(P.wh1.frequency, f, .06); set(P.wh2.frequency, f * 3.02, .06); if (P.wh3) set(P.wh3.frequency, f * 4.5 + 300, .06);
    const k = kind === 'dmu' ? .25 : kind === 'trol' ? .55 : 1;
    set(P.whG.gain, v < .2 ? 0 : k * (.018 + .06 * Math.abs(load) * (1 - mv * .4) + .012 * mv));
   }
   set(P.humG.gain, v < .3 ? (kind === 'trol' || kind === 'tram' || kind === 'metro' ? .03 : .015) : .008);
   /* rázy na stycích kolejnic: každých ~25 m dvojice úderů (oba podvozky) */
   if (rail && v > 1.2) {
    st.clk += v * dt; const L = kind === 'tram' ? 18 : 25;
    if (st.clk >= L) { st.clk -= L; const vol = clamp(.05 + v / 120, .05, .2); click(t + .01, vol); const gap = (kind === 'tram' ? 1.9 : 2.6) / v; if (gap < .6) click(t + .01 + gap, vol * .85, 1500); }
   }
   st.v = v;
  },
  /* syčení vzduchu (brzdy, dveře) v zastávce */
  hiss() {
   if (st.stopped) return; const t = c.currentTime, s = white(c), h = c.createBiquadFilter(), e = c.createGain();
   h.type = 'highpass'; h.frequency.value = 2400; s.connect(h); h.connect(e); e.connect(comp);
   e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(.09, t + .05); e.gain.exponentialRampToValueAtTime(.001, t + .7); s.start(t); s.stop(t + .75);
  },
  on() { st.stopped = false; set(out.gain, .9, .3); },
  off() { set(out.gain, 0, .15); },
  stop() {
   if (st.stopped) return; st.stopped = true; set(out.gain, 0, .1);
   setTimeout(() => { for (const n of nodes) { try { n.stop(); } catch (_) {} try { n.disconnect(); } catch (_) {} } try { comp.disconnect(); out.disconnect(); } catch (_) {} }, 400);
  },
 };
 return api;
}
