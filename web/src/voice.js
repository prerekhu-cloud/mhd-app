/* Hlas pana Linky: diktování otázky a čtení odpovědí nahlas.
   V aplikaci pro Android jde přes nativní most (systémové rozpoznávání řeči a TextToSpeech),
   v prohlížeči přes Web Speech API. Vybírá se nejpříjemnější dostupný hlas daného jazyka. */
const NA = () => (typeof window !== 'undefined' && window.MhdGoAndroid) || null;
const SR = () => window.SpeechRecognition || window.webkitSpeechRecognition || null;
const LOC = {cs: 'cs-CZ', sk: 'sk-SK', en: 'en-GB', de: 'de-DE', pl: 'pl-PL', fr: 'fr-FR', it: 'it-IT', es: 'es-ES', pt: 'pt-PT', nl: 'nl-NL', hu: 'hu-HU', sl: 'sl-SI', hr: 'hr-HR', sr: 'sr-RS', ro: 'ro-RO', bg: 'bg-BG', el: 'el-GR', uk: 'uk-UA', ru: 'ru-RU', lt: 'lt-LT', lv: 'lv-LV', et: 'et-EE', fi: 'fi-FI', sv: 'sv-SE', da: 'da-DK', no: 'nb-NO', ga: 'ga-IE', mt: 'mt-MT', sq: 'sq-AL', mk: 'mk-MK', bs: 'bs-BA', is: 'is-IS', lb: 'lb-LU', ca: 'ca-ES', tr: 'tr-TR', be: 'be-BY'};
export const locOf = (lang) => LOC[lang] || lang || 'cs-CZ';

export const canListen = () => !!(NA() && NA().voiceStart) || !!SR();
export const canSpeak = () => !!(NA() && NA().speak) || (typeof speechSynthesis !== 'undefined' && typeof SpeechSynthesisUtterance !== 'undefined');

/* --- diktování --- */
let rec = null, pend = null;
window.mhdgoVoice = (txt, err) => { const p = pend; pend = null; if (!p) return; if (err) p.rej(new Error(err)); else p.res(String(txt || '')); };
export function listen(lang, onPart) {
 stopSpeak();
 const L = locOf(lang);
 if (NA() && NA().voiceStart) return new Promise((res, rej) => { if (pend) pend.rej(new Error('zrušeno')); pend = {res, rej}; try { NA().voiceStart(L); } catch (e) { pend = null; rej(e); } });
 const R = SR(); if (!R) return Promise.reject(new Error('Hlasové zadávání tento prohlížeč neumí.'));
 return new Promise((res, rej) => {
  try { if (rec) rec.abort(); } catch (_) {}
  const r = rec = new R(); let fin = '', done = false;
  r.lang = L; r.interimResults = true; r.continuous = false; r.maxAlternatives = 1;
  r.onresult = e => { let t = ''; for (let i = 0; i < e.results.length; i++) { t += e.results[i][0].transcript; if (e.results[i].isFinal) fin = t; } onPart && onPart(t); };
  r.onerror = e => { if (done) return; done = true; rec = null; rej(new Error(e.error === 'not-allowed' ? 'Mikrofon není povolený.' : e.error === 'no-speech' ? 'Nic jsem neslyšel.' : 'Hlas se nepodařilo rozpoznat.')); };
  r.onend = () => { if (done) return; done = true; rec = null; res(fin); };
  r.start();
 });
}
export function stopListen() { try { if (rec) rec.stop(); } catch (_) {} if (pend && NA() && NA().voiceStop) try { NA().voiceStop(); } catch (_) {} }

/* --- čtení nahlas --- */
/* text pro řeč: bez markdownu, odkazů a symbolů; časy a zkratky tak, aby zněly přirozeně */
export function speakable(md) {
 return String(md || '')
  .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/https?:\/\/\S+/g, '')
  .replace(/[*_`#>]+/g, '').replace(/^\s*[-•]\s+/gm, '').replace(/→/g, ' – ').replace(/~\s?/g, 'asi ')
  .replace(/\b(\d{1,2}):(\d{2})\b/g, (m, h, mi) => +h + ':' + mi)
  .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '').replace(/\n{2,}/g, '. ').replace(/\n/g, ', ').replace(/\s{2,}/g, ' ').trim();
}
let voices = [];
const loadVoices = () => { try { voices = speechSynthesis.getVoices() || []; } catch (_) { voices = []; } };
if (typeof speechSynthesis !== 'undefined') { loadVoices(); try { speechSynthesis.addEventListener('voiceschanged', loadVoices); } catch (_) {} }
/* nejpříjemnější hlas: neuronové / „Natural“ / Google / Premium mají přednost před robotickými */
function bestVoice(L) {
 const lg = L.slice(0, 2).toLowerCase(), cand = voices.filter(v => (v.lang || '').toLowerCase().replace('_', '-').startsWith(lg));
 const sc = v => { const n = v.name || ''; let s = 0;
  if (/natural|neural|online/i.test(n)) s += 6; if (/premium|enhanced|wavenet|studio/i.test(n)) s += 5; if (/google/i.test(n)) s += 3;
  if ((v.lang || '').toLowerCase().replace('_', '-') === L.toLowerCase()) s += 2; if (/compact|espeak/i.test(n)) s -= 6; if (v.default) s += 1; return s; };
 return cand.sort((a, b) => sc(b) - sc(a))[0] || null;
}
export function speak(md, lang, onEnd) {
 const t = speakable(md); if (!t) { onEnd && onEnd(); return; }
 const L = locOf(lang);
 if (NA() && NA().speak) { window.mhdgoSpoke = () => { onEnd && onEnd(); }; try { NA().speak(t, L); } catch (_) { onEnd && onEnd(); } return; }
 if (typeof speechSynthesis === 'undefined') { onEnd && onEnd(); return; }
 try { speechSynthesis.cancel(); } catch (_) {}
 if (!voices.length) loadVoices();
 /* delší text po větách – některé prohlížeče dlouhou promluvu po ~15 s utnou */
 const parts = t.match(/[^.!?]+[.!?]*/g) || [t], v = bestVoice(L);
 parts.forEach((p, i) => { const u = new SpeechSynthesisUtterance(p.trim()); u.lang = L; if (v) u.voice = v; u.rate = 1.02; u.pitch = 1; if (i === parts.length - 1) u.onend = u.onerror = () => onEnd && onEnd(); speechSynthesis.speak(u); });
}
export function stopSpeak() { try { if (NA() && NA().speakStop) NA().speakStop(); } catch (_) {} try { if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel(); } catch (_) {} }
