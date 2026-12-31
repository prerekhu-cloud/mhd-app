/* Hlas pana Linky: diktování otázky, čtení odpovědí nahlas a živý rozhovor.
   V aplikaci pro Android jde přes nativní most (rozpoznávání řeči přímo v aplikaci a TextToSpeech),
   v prohlížeči přes Web Speech API. Kde prohlížeč rozpoznávání řeči neumí (Firefox…), nahraje se věta
   z mikrofonu (konec věty pozná podle ticha) a přepíše ji worker pana Linky (Whisper na Cloudflare Workers AI).
   Pan Linka je pán: vybírá se mužský hlas daného jazyka (podle jména hlasu), jinak se hlas trochu sníží. */
import {MG} from './core.js';

const NA = () => (typeof window !== 'undefined' && window.MhdGoAndroid) || null;
const SR = () => window.SpeechRecognition || window.webkitSpeechRecognition || null;
const LOC = {cs: 'cs-CZ', sk: 'sk-SK', en: 'en-GB', de: 'de-DE', pl: 'pl-PL', fr: 'fr-FR', it: 'it-IT', es: 'es-ES', pt: 'pt-PT', nl: 'nl-NL', hu: 'hu-HU', sl: 'sl-SI', hr: 'hr-HR', sr: 'sr-RS', ro: 'ro-RO', bg: 'bg-BG', el: 'el-GR', uk: 'uk-UA', ru: 'ru-RU', be: 'be-BY', da: 'da-DK', no: 'nb-NO', sv: 'sv-SE', fi: 'fi-FI', et: 'et-EE', lv: 'lv-LV', lt: 'lt-LT', ca: 'ca-ES', gl: 'gl-ES', sq: 'sq-AL', mk: 'mk-MK', bs: 'bs-BA', tr: 'tr-TR'};
export const locOf = (lang) => LOC[lang] || lang || 'cs-CZ';
const W = () => { const u = (MG.cfg && MG.cfg.AI_WORKER) || ''; return u && !u.endsWith('/') ? u + '/' : u; };
const canRecord = () => typeof navigator !== 'undefined' && !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia) && typeof MediaRecorder !== 'undefined' && !!W();

export const canListen = () => !!(NA() && (NA().voiceStart || NA().liveStart)) || !!SR() || canRecord();
/* jednotný hlas pana Linky z workeru (/ai/tts), když je tam nastavený klíč; jinak mužský hlas zařízení */
let cloudBad = 0;
const cloud = () => !!(MG.ai && MG.ai.status && MG.ai.status.tts) && !!W() && navigator.onLine !== false && Date.now() - cloudBad > 300000;
export const canSpeak = () => cloud() || !!(NA() && NA().speak) || (typeof speechSynthesis !== 'undefined' && typeof SpeechSynthesisUtterance !== 'undefined');
/* živý rozhovor: poslouchání bez systémového okna a čtení nahlas */
export const canLive = () => canSpeak() && (!!(NA() && NA().liveStart) || !!SR() || canRecord() || !!(NA() && NA().voiceStart));

/* --- diktování --- */
let rec = null, pend = null, partCb = null, stt = null;
/* chyby z aplikace pro Android (kódy, ať je přeloží web) */
const NERR = {'#mic': 'Mikrofon není povolený.', '#audio': 'Mikrofon není dostupný.', '#busy': 'Rozpoznávání řeči je zaneprázdněné, zkuste to znovu.', '#net': 'Rozpoznávání řeči teď nefunguje, zkontrolujte připojení.', '#err': 'Hlas se nepodařilo rozpoznat.'};
window.mhdgoVoice = (txt, err) => { const p = pend; pend = null; partCb = null; if (!p) return; if (err) p.rej(new Error(NERR[err] || err)); else p.res(String(txt || '')); };
window.mhdgoVoicePart = (txt) => { if (partCb) partCb(String(txt || '')); };
/* opt.live: rozpoznávání bez systémového okna (Android: SpeechRecognizer v aplikaci) */
export function listen(lang, onPart, opt) {
 stopSpeak();
 const L = locOf(lang), live = opt && opt.live;
 if (NA() && (live && NA().liveStart || NA().voiceStart)) return new Promise((res, rej) => {
  if (pend) pend.rej(new Error('zrušeno')); pend = {res, rej}; partCb = onPart || null;
  try { if (live && NA().liveStart) NA().liveStart(L); else NA().voiceStart(L); } catch (e) { pend = null; rej(e); }
 });
 const R = SR();
 if (!R) return canRecord() ? listenRec(lang, onPart, opt) : Promise.reject(new Error('Hlasové zadávání tento prohlížeč neumí.'));
 return new Promise((res, rej) => {
  try { if (rec) rec.abort(); } catch (_) {}
  const r = rec = new R(); let fin = '', done = false;
  r.lang = L; r.interimResults = true; r.continuous = false; r.maxAlternatives = 1;
  r.onresult = e => { let t = ''; for (let i = 0; i < e.results.length; i++) { t += e.results[i][0].transcript; if (e.results[i].isFinal) fin = t; } onPart && onPart(t); };
  r.onerror = e => { if (done) return; done = true; rec = null; if (e.error === 'no-speech' || e.error === 'aborted') { res(''); return; } rej(new Error(e.error === 'not-allowed' || e.error === 'service-not-allowed' ? 'Mikrofon není povolený.' : 'Hlas se nepodařilo rozpoznat.')); };
  r.onend = () => { if (done) return; done = true; rec = null; res(fin); };
  try { r.start(); } catch (e) { done = true; rec = null; rej(e); }
 });
}
export function stopListen() {
 try { if (rec) rec.stop(); } catch (_) {}
 if (stt) stt.stop();
 if (pend && NA()) { try { if (NA().liveStop) NA().liveStop(); else if (NA().voiceStop) NA().voiceStop(); } catch (_) {} }
}
/* úplné zrušení (bez výsledku) */
export function abortListen() {
 try { if (rec) rec.abort(); } catch (_) {}
 if (stt) stt.abort();
 if (pend) { const p = pend; pend = null; partCb = null; try { if (NA() && NA().liveAbort) NA().liveAbort(); else if (NA() && NA().liveStop) NA().liveStop(); } catch (_) {} p.res(''); }
}

/* nahrávka jedné věty z mikrofonu: začne hlasem, skončí po ~1 s ticha (nebo po 15 s) → přepis na workeru */
let micStream = null;
async function listenRec(lang, onPart, opt) {
 if (!micStream || !micStream.active) micStream = await navigator.mediaDevices.getUserMedia({audio: {echoCancellation: true, noiseSuppression: true, autoGainControl: true}}).catch(e => { throw new Error(e && e.name === 'NotAllowedError' ? 'Mikrofon není povolený.' : 'Mikrofon není dostupný.'); });
 const AC = window.AudioContext || window.webkitAudioContext, ac = new AC(), an = ac.createAnalyser(); an.fftSize = 1024;
 const srcN = ac.createMediaStreamSource(micStream); srcN.connect(an);
 const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find(m => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m)) || '';
 const mr = new MediaRecorder(micStream, mime ? {mimeType: mime} : undefined), chunks = [];
 mr.ondataavailable = e => e.data && e.data.size && chunks.push(e.data);
 let aborted = false;
 const blob = await new Promise(res => {
  const buf = new Float32Array(an.fftSize), t0 = performance.now(); let voiced = 0, quiet = 0, started = false, last = t0, noise = .008;
  stt = {stop: () => { try { mr.stop(); } catch (_) {} }, abort: () => { aborted = true; try { mr.stop(); } catch (_) {} }};
  mr.onstop = () => res(new Blob(chunks, {type: mr.mimeType || mime || 'audio/webm'}));
  mr.start(250);
  onPart && onPart('…');
  const tick = () => {
   if (mr.state !== 'recording') return;
   const now = performance.now(), dt = now - last; last = now;
   an.getFloatTimeDomainData(buf); let s = 0; for (const x of buf) s += x * x; const rms = Math.sqrt(s / buf.length);
   if (!started) noise = noise * .95 + rms * .05;
   const loud = rms > Math.max(.012, noise * 2.6);
   if (loud) { voiced += dt; quiet = 0; if (voiced > 160) started = true; } else { quiet += dt; if (!started) voiced = Math.max(0, voiced - dt); }
   const el = now - t0;
   if ((started && quiet > 1100) || el > 15000 || (!started && el > 7000)) { if (!started) aborted = true; try { mr.stop(); } catch (_) {} return; }
   requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
 });
 stt = null; try { srcN.disconnect(); ac.close(); } catch (_) {}
 if (aborted || !blob.size) return '';
 onPart && onPart('…');
 const wav = await toWav16k(blob).catch(() => null);
 const r = await fetch(W() + 'ai/stt?lang=' + encodeURIComponent((lang || 'cs').slice(0, 2)), {method: 'POST', headers: {'Content-Type': wav ? 'audio/wav' : blob.type}, body: wav || blob});
 const j = await r.json().catch(() => ({}));
 if (!r.ok) throw new Error(j.error || 'Hlas se nepodařilo přepsat.');
 return String(j.text || '').trim();
}
/* nahrávka → WAV 16 kHz mono (Whisper ho přečte vždy, menší než původní formát) */
async function toWav16k(blob) {
 const AC = window.AudioContext || window.webkitAudioContext, ac = new AC();
 const ab = await ac.decodeAudioData(await blob.arrayBuffer()); try { ac.close(); } catch (_) {}
 const n = Math.ceil(ab.duration * 16000), oc = new OfflineAudioContext(1, n, 16000), s = oc.createBufferSource(); s.buffer = ab; s.connect(oc.destination); s.start();
 const r = await oc.startRendering(), d = r.getChannelData(0), out = new DataView(new ArrayBuffer(44 + d.length * 2));
 const w = (o, t) => { for (let i = 0; i < t.length; i++) out.setUint8(o + i, t.charCodeAt(i)); };
 w(0, 'RIFF'); out.setUint32(4, 36 + d.length * 2, true); w(8, 'WAVE'); w(12, 'fmt '); out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 1, true);
 out.setUint32(24, 16000, true); out.setUint32(28, 32000, true); out.setUint16(32, 2, true); out.setUint16(34, 16, true); w(36, 'data'); out.setUint32(40, d.length * 2, true);
 for (let i = 0; i < d.length; i++) out.setInt16(44 + i * 2, Math.max(-1, Math.min(1, d[i])) * 32767, true);
 return new Blob([out.buffer], {type: 'audio/wav'});
}

/* --- čtení nahlas --- */
/* text pro řeč: bez markdownu, odkazů a symbolů; časy a zkratky tak, aby zněly přirozeně */
export function speakable(md) {
 return String(md || '')
  .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/https?:\/\/\S+/g, '')
  .replace(/[*_`#>|]+/g, '').replace(/^\s*[-•]\s+/gm, '').replace(/→/g, ' – ').replace(/~\s?/g, 'asi ')
  .replace(/\b(\d{1,2}):(\d{2})\b/g, (m, h, mi) => +h + ':' + mi)
  .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '').replace(/\n{2,}/g, '. ').replace(/\n/g, ', ').replace(/\s{2,}/g, ' ').trim();
}
let voices = [];
const loadVoices = () => { try { voices = speechSynthesis.getVoices() || []; } catch (_) { voices = []; } };
if (typeof speechSynthesis !== 'undefined') { loadVoices(); try { speechSynthesis.addEventListener('voiceschanged', loadVoices); } catch (_) {} }
/* hlasy v prohlížeči nemají údaj o pohlaví – poznají se podle jména (Microsoft, Google, Apple, Samsung…) */
const fold = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const MALE = new RegExp('\\b(male|man|muz|antonin|jakub|lukas|filip|marek|ondrej|tomas|jiri|petr|pavel|jan|martin|david|conrad|killian|florian|stefan|markus|hans|jonas|ryan|thomas|guy|davis|tony|andrew|brian|christopher|eric|roger|steffan|george|daniel|oliver|arthur|aaron|fred|gordon|rishi|reed|eddy|ralph|albert|bruce|alex|henri|remy|paul|claude|thierry|nicolas|diego|alvaro|jorge|pablo|carlos|enrique|juan|giuseppe|benigno|cosimo|gianni|luca|duarte|antonio|fernando|maarten|arnaud|colin|tamas|rok|srecko|emil|borislav|nestoras|andrei|emil|christoph|kristjan|leonas|nils|mads|jeppe|finn|harri|sverre|mattias|ahmet|gonzalo|enric|roi|alfredo|davide|ostap|dmitry|dmitri|maxim|yuri|milos|ivan|sergey|igor|lado|petar|goran|kai|jens|oskar|lars|mikkel|erik|magnus|jakob|ales|vasil|kostas|nikos|halil|tolga|xander|bart|frank|gerard|jacek|krzysztof|adam|piotr|tomasz|ondra|vit|zdenek|karel|josef|miroslav|bohdan|taras|mykola|lukasz|matej|gintaras|rokas|kalle|onni|aku|selim|ilir|nikola|aleksandar|stevan|zoran|dragan|branko|gorazd)\\b');
const FEMALE = new RegExp('\\b(female|woman|zena|vlasta|zuzana|iveta|viktoria|katja|amala|sonia|libby|maisie|zofia|agnieszka|paulina|ewa|denise|elvira|elsa|isabella|alice|kate|serena|laura|sara|helena|anna|maria|marie|tereza|eliska|petra|hedda|hilde|ingrid|nora|ida|sofie|christel|liv|noora|selma|tanja|helle|zira|hazel|susan|linda|catherine|natasha|heera|aria|jenny|michelle|emma|ana|lucia|elena|dalia|francisca|ximena|paloma|irene|carla|chiara|raquel|fernanda|colette|fenna|yvonne|hortense|julie|celeste|brigitte|vivienne|eloise|katarina|svetlana|dariya|polina|irina|ekaterina|milena|kalina|athina|emel|seda|filiz|ioana|alina|noemi|krisztina|ema|gabriela|sabina|hana|vesna|biljana|ona|everita|anu|kerli|lea|amelie|louisa|klarissa|ingrid|zuzka|jana|lenka|monika)\\b');
const isMale = v => { const n = fold(v.name) + ' ' + fold(v.voiceURI); return MALE.test(n) && !/\bfemale\b/.test(n); };
const isFemale = v => FEMALE.test(fold(v.name) + ' ' + fold(v.voiceURI));
/* nejpříjemnější mužský hlas: neuronové / „Natural“ / Google / Premium mají přednost před robotickými */
function bestVoice(L) {
 const lg = L.slice(0, 2).toLowerCase(), cand = voices.filter(v => (v.lang || '').toLowerCase().replace('_', '-').startsWith(lg));
 const sc = v => { const n = v.name || ''; let s = 0;
  if (isMale(v)) s += 9; else if (isFemale(v)) s -= 6;
  if (/natural|neural|online/i.test(n)) s += 6; if (/premium|enhanced|wavenet|studio/i.test(n)) s += 5; if (/google/i.test(n)) s += 3;
  if ((v.lang || '').toLowerCase().replace('_', '-') === L.toLowerCase()) s += 2; if (/compact|espeak/i.test(n)) s -= 6; if (v.default) s += 1; return s; };
 return cand.sort((a, b) => sc(b) - sc(a))[0] || null;
}
/* ženský hlas → o něco nižší výška, aby pan Linka nezněl jako paní */
const pitchFor = v => !v ? .86 : isMale(v) ? .98 : .82;
export function voiceInfo(lang) { if (!voices.length) loadVoices(); const v = bestVoice(locOf(lang)); return v ? {name: v.name, male: isMale(v)} : null; }

export function speak(md, lang, onEnd) {
 const t = speakable(md); if (!t) { onEnd && onEnd(); return; }
 const L = locOf(lang);
 if (cloud()) { speakStream.start(); speakStream.end(t, lang, onEnd); return; }
 if (NA() && NA().speak) { window.mhdgoSpoke = () => { onEnd && onEnd(); }; try { NA().speak(t, L); } catch (_) { onEnd && onEnd(); } return; }
 if (typeof speechSynthesis === 'undefined') { onEnd && onEnd(); return; }
 try { speechSynthesis.cancel(); } catch (_) {}
 if (!voices.length) loadVoices();
 /* delší text po větách – některé prohlížeče dlouhou promluvu po ~15 s utnou */
 const parts = t.match(/[^.!?]+[.!?]*/g) || [t], v = bestVoice(L), pt = pitchFor(v);
 parts.forEach((p, i) => { const u = new SpeechSynthesisUtterance(p.trim()); u.lang = L; if (v) u.voice = v; u.rate = 1.02; u.pitch = pt; if (i === parts.length - 1) u.onend = u.onerror = () => onEnd && onEnd(); speechSynthesis.speak(u); });
}
export function stopSpeak() { sq.stop(); if (cq.a) { cq.a.pause(); cq.a.onended && cq.a.onended(); } cq.chain = Promise.resolve(); try { if (NA() && NA().speakStop) NA().speakStop(); } catch (_) {} try { if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel(); } catch (_) {} }

/* --- čtení odpovědi už během psaní (živý rozhovor): po celých větách, jak přicházejí --- */
const sq = {gen: 0, said: 0, open: 0, ended: false, done: null, stop() { this.gen++; this.open = 0; this.ended = false; this.done = null; this.buf = ''; }};
window.mhdgoSpokeId = (id) => { const [g] = String(id || '').split(':'); if (+g !== sq.gen) return; sq.open = Math.max(0, sq.open - 1); if (sq.ended && !sq.open && sq.done) { const d = sq.done; sq.done = null; d(); } };
/* věty z workeru: stahují se napřed, hrají po sobě; když věta nejde stáhnout, přečte ji hlas zařízení */
const cq = {a: null, chain: Promise.resolve()};
function cloudSay(t, L) {
 const g = sq.gen; sq.open++;
 const p = fetch(W() + 'ai/tts', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({text: t, lang: L.slice(0, 2)})}).then(r => { if (!r.ok) throw new Error('tts ' + r.status); return r.blob(); }).catch(() => { cloudBad = Date.now(); return null; });
 cq.chain = cq.chain.then(async () => {
  const b = await p; if (g !== sq.gen) return;
  let ok = false;
  if (b) { const a = cq.a || (cq.a = new Audio()), u = URL.createObjectURL(b); ok = await new Promise(res => { a.onended = () => res(true); a.onerror = () => res(false); a.src = u; const pl = a.play(); if (pl) pl.catch(() => res(false)); }); a.onended = a.onerror = null; URL.revokeObjectURL(u); }
  if (g !== sq.gen) return;
  if (!ok) sysSay(t, L);
  window.mhdgoSpokeId(g + ':c');
 });
}
function enqueue(text, L) {
 const t = speakable(text); if (!t) return;
 if (!cloud()) return sysSay(t, L);
 for (const x of t.match(/[^]{1,500}(?=\s|$)|[^]{1,500}/g) || []) if (x.trim()) cloudSay(x.trim(), L);
}
function sysSay(t, L) {
 const g = sq.gen; sq.open++;
 if (NA() && NA().speakAdd) { try { NA().speakAdd(t, L, g + ':' + sq.open + ':' + Date.now()); } catch (_) { sq.open--; } return; }
 if (NA() && NA().speak) { sq.buf = (sq.buf || '') + ' ' + t; sq.open--; return; }   /* starší aplikace: přečte se celé na konci */
 if (typeof speechSynthesis === 'undefined') { sq.open--; return; }
 if (!voices.length) loadVoices();
 const v = bestVoice(L), u = new SpeechSynthesisUtterance(t); u.lang = L; if (v) u.voice = v; u.rate = 1.04; u.pitch = pitchFor(v);
 u.onend = u.onerror = () => window.mhdgoSpokeId(g + ':x');
 speechSynthesis.speak(u);
}
/* konec věty: tečka / otazník / vykřičník s mezerou, nebo nový řádek (ne desetinná čárka ani čas 14:05) */
const sentEnd = s => { let k = -1; const re = /[.!?…](?=\s)|\n/g; let m; while ((m = re.exec(s))) k = m.index + 1; return k; };
export const speakStream = {
 start() { stopSpeak(); try { if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel(); } catch (_) {} sq.said = 0; sq.buf = ''; return sq.gen; },
 /* full = celý dosavadní text odpovědi */
 push(full, lang) { const rest = String(full || '').slice(sq.said), k = sentEnd(rest); if (k > 0 && k > 12) { enqueue(rest.slice(0, k), locOf(lang)); sq.said += k; } },
 end(full, lang, onDone) {
  const rest = String(full || '').slice(sq.said); sq.said = String(full || '').length;
  if (rest.trim()) enqueue(rest, locOf(lang));
  if (NA() && NA().speak && !NA().speakAdd && !cloud()) { const t = (sq.buf || '').trim(); sq.buf = ''; if (!t) { onDone && onDone(); return; } window.mhdgoSpoke = () => onDone && onDone(); try { NA().speak(t, locOf(lang)); } catch (_) { onDone && onDone(); } return; }
  sq.ended = true;
  if (!sq.open) { onDone && onDone(); return; }
  sq.done = onDone || null;
 },
 stop() { stopSpeak(); },
};
