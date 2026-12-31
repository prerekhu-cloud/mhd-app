/* Kontrola překladů: které texty rozhraní (src.json + i18n/dict.js) chybí ve slovnících data/i18n/<jazyk>.json.
   Do nabídky jazyků (src/i18n/packs.json → __I18N_PACKS__) se dostanou jen jazyky, které mají přeloženo
   aspoň 95 % textů – nový text v kódu tak jazyk neshodí, jen se vypíše jako chybějící.
   node scripts/i18n-check.mjs [-v] [jazyk…]   (-v vypíše chybějící texty) */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), web = path.resolve(here, '..'), dataDir = path.resolve(web, '../data/i18n');
const SRC = JSON.parse(fs.readFileSync(path.join(web, 'src/i18n/src.json'), 'utf8'));
const D = (await import(path.join(web, 'src/i18n/dict.js'))).default;
/* texty, které se nepřekládají: názvy měst a jazyků, zkratky, třídy CSS, vlastní jména */
const CITY = /^(Aachen|Amsterdam|Antwerpen|Athens|Bamberg|Barcelona|Basel|Beograd|Berlin|Bern|Bratislava|Bremen|Brugge|Bruxelles|Budapest|Chemnitz|Dresden|Dublin|Edinburgh|Firenze|Gdańsk|Genova|Gent|Genève|Gliwice|Graz|Görlitz|Hamburg|Helsinki|Innsbruck|Katowice|Korneuburg|Košice|Kraków|Köln|København|Leipzig|Linz|Lisboa|Ljubljana|London|Luxembourg|Madrid|Milano|Monaco|München|Napoli|Nürnberg|Opole|Oslo|Paris|Passau|Poznań|Racibórz|Regensburg|Rīga|Roma|Salzburg|Stockholm|Strasbourg|Stuttgart|Szczecin|Tallinn|Torino|Trieste|Venezia|Vilnius|Warszawa|Wien|Wrocław|Zagreb|Zittau|Zürich|Łódź|Žilina|Niedersachsen)$/;
const LANGN = /^(Čeština|English|Deutsch|Slovenčina|Polski|Українська|Français|Español|Italiano|Português|Nederlands|Magyar|Română|Hrvatski|Slovenščina|Srpski|Bosanski|Македонски|Български|Ελληνικά|Shqip|Русский|Беларуская|Lietuvių|Latviešu|Eesti|Suomi|Svenska|Dansk|Norsk|Íslenska|Gaeilge|Cymraeg|Malti|Lëtzebuergesch|Català|Euskara|Galego|Türkçe|Tiếng Việt|Language)$/;
const JUNK = /^(\(min-width|icons\/|msg [au]$|od-dot|card od|feat linka|DÚK$|SŽ$|JŘ$|Transitous$|km\/h$|MHD Hradec Králové$|Olomoucký kraj|Plzeňský kraj|Ústecký kraj|Správa železnic$)/;
/* bez slov k překladu (čísla, jednotky, zkratky) */
const NEUTRAL = s => !s.replace(/\{\d+\}/g, '').replace(/CIS JŘ|JŘ|\bkm\/h|\bkm\b|\bmin\b/g, '').match(/\p{L}/u);
const all = new Set(SRC); for (const k in D.en) all.add(k);
export const KEYS = [...all].filter(s => !CITY.test(s) && !LANGN.test(s) && !JUNK.test(s) && !NEUTRAL(s)).sort((a, b) => a.localeCompare(b, 'cs'));

const args = process.argv.slice(2), verbose = args.includes('-v'), only = args.filter(a => a !== '-v');
const packs = [];
const files = fs.existsSync(dataDir) ? fs.readdirSync(dataDir).filter(f => /^[a-z]{2,3}\.json$/.test(f)).sort() : [];
for (const f of files) {
 const L = f.slice(0, -5), P = JSON.parse(fs.readFileSync(path.join(dataDir, f), 'utf8')), have = Object.assign({}, D[L] || {}, P);
 const miss = KEYS.filter(k => have[k] == null || have[k] === '');
 const bad = KEYS.filter(k => have[k] && (k.match(/\{\d+\}/g) || []).sort().join() !== (have[k].match(/\{\d+\}/g) || []).sort().join());
 const ok = miss.length <= KEYS.length * .05 && !bad.length;
 if (ok) packs.push(L);
 if (!only.length || only.includes(L)) {
  if (miss.length || bad.length || verbose) console.log(`i18n ${L}: ${KEYS.length - miss.length}/${KEYS.length}${bad.length ? `, ${bad.length} se špatnými {n}` : ''}${ok ? '' : ' – NENÍ V NABÍDCE'}`);
  if (verbose) for (const k of [...miss, ...bad]) console.log('   ', k);
 }
}
fs.writeFileSync(path.join(web, 'src/i18n/packs.json'), JSON.stringify(packs));
console.log('i18n: jazyky v nabídce: cs ' + packs.join(' '));
