/* Vytáhne české texty rozhraní ze zdrojových kódů (JSX text, řetězce, šablony a spojování „a“ + x + „b“)
   do web/src/i18n/src.json. Překladač v i18n.js překládá jen texty z této sady – názvy zastávek a linek
   tak zůstanou česky. Spouští se při každém sestavení (npm run build). */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {parse} from '@babel/parser';

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, '..', '..');
const FILES = [];
const walk = d => { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) { if (f !== 'bits' && f !== 'i18n') walk(p); } else if (/\.(jsx?|mjs)$/.test(f) && !/^(towns|models3d|linka-img|lp3d)\.js$/.test(f)) FILES.push(p); } };
walk(path.join(root, 'web/src'));
for (const f of ['util.js', 'data.js', 'assist.js', 'live.js', 'raptor.js']) FILES.push(path.join(root, 'app/js', f));

const CZ = /[áčďéěíňóřšťúůýžÁČĎÉĚÍŇÓŘŠŤÚŮÝŽ]/;
const WORDS = /\b(a|v|ve|na|do|z|ze|za|od|po|pro|se|je|není|jsou|bez|při|k|ke|o|s|u|min|km|zastávk\w*|spoj\w*|odjezd\w*|příjezd\w*|linka|linky|jízd\w*|vozid\w*|mapa|hledat|zpět|dnes|zítra|včera|teď|nyní|zrušit|uložit|smazat|zavřít|další|předchozí|nastavení|oblíbené|domů|práce|poloha|chůze|pěšky|přestup\w*|výluk\w*|zpoždění|včas|jen|nebo|pak|mhd|zvuk\w*|okres|obec)\b/i;
const out = new Set();
const norm = s => s.replace(/\s+/g, ' ').trim();
function add(s) {
 s = norm(s);
 if (s.length < 2 || s.length > 400 || !/[A-Za-zÀ-ž]{2}/.test(s)) return;
 if (/^(https?:|data:|\/|\.|#|fa-|@cf\/|[a-z]+:\/\/)/.test(s) || /^[\w.:#-]+$/.test(s) && !CZ.test(s) && !/^[A-ZÁ-Ž][a-zá-ž]+$/.test(s)) return;
 if (/[<>{};=]|=>|\$\{|\\n|\bfunction\b|\bvar\(|\bpx\b|rgba?\(|^\w+\(/.test(s.replace(/\{\d+\}/g, ''))) return;
 if (!CZ.test(s) && !WORDS.test(s) && !/^[A-ZÁ-Ž][a-zá-ž]{2,}( [a-zá-ž]+)*[.!?…:]?$/.test(s)) return;
 if (/^[\w-]+\/(\{\d+\}\.json)?$|\.json$/.test(s)) return;   /* cesty k datům (okres/{0}.json) */
 if (/^\{\d+\}$/.test(s) || /^(Bearer|Enter|Escape|Feature|Point|Notification|Praha|Vysočina|Opava|Ostrava|Brno|Plzeň|Olomouc|Liberec|Jihlava|Zlín|Pardubice|Hradec Králové|České Budějovice|Ústí nad Labem|Karlovy Vary|Bus|Tram|Trol)$/.test(s)) return;
 out.add(s);
}
const isStr = n => n && (n.type === 'StringLiteral' || n.type === 'TemplateLiteral' && n.expressions.length === 0);
const strOf = n => n.type === 'StringLiteral' ? n.value : n.quasis.map(q => q.value.cooked).join('');
function tmplOf(n) { let s = '', k = 0; n.quasis.forEach((q, i) => { s += q.value.cooked; if (i < n.expressions.length) s += '{' + (k++) + '}'; }); return s; }
function flatPlus(n, acc) { if (n.type === 'BinaryExpression' && n.operator === '+') { flatPlus(n.left, acc); flatPlus(n.right, acc); } else acc.push(n); return acc; }
function plusTmpl(n) { const parts = flatPlus(n, []); if (!parts.some(isStr)) return null; let s = '', k = 0; for (const p of parts) s += isStr(p) ? strOf(p) : '{' + (k++) + '}'; return s; }
function jsxTmpl(children) {
 let s = '', k = 0, txt = 0;
 for (const c of children) {
  if (c.type === 'JSXText') { s += c.value; if (c.value.trim()) txt++; }
  else if (c.type === 'JSXExpressionContainer') { if (c.expression.type === 'JSXEmptyExpression') continue; if (isStr(c.expression)) { s += strOf(c.expression); txt++; } else s += '{' + (k++) + '}'; }
  else return null;
 }
 return txt && k ? s : null;
}
function visit(n, parent) {
 if (!n || typeof n.type !== 'string') return;
 switch (n.type) {
  case 'StringLiteral': if (!(parent && (parent.type === 'ImportDeclaration' || parent.type === 'ExportNamedDeclaration' || parent.type === 'ExportAllDeclaration'))) add(n.value); break;
  case 'TemplateLiteral': add(tmplOf(n)); for (const q of n.quasis) add(q.value.cooked || ''); break;
  case 'JSXText': add(n.value); break;
  case 'BinaryExpression': if (n.operator === '+' && !(parent && parent.type === 'BinaryExpression' && parent.operator === '+')) { const t = plusTmpl(n); if (t) add(t); } break;
  case 'JSXElement': case 'JSXFragment': { const t = jsxTmpl(n.children); if (t) add(t); break; }
  case 'ObjectProperty': if (n.key && n.key.type === 'StringLiteral' && CZ.test(n.key.value)) add(n.key.value); break;
 }
 for (const k in n) {
  if (k === 'loc' || k === 'start' || k === 'end' || k === 'leadingComments' || k === 'trailingComments' || k === 'extra') continue;
  const v = n[k];
  if (Array.isArray(v)) v.forEach(c => c && typeof c.type === 'string' && visit(c, n));
  else if (v && typeof v.type === 'string') visit(v, n);
 }
}
for (const f of FILES) {
 const code = fs.readFileSync(f, 'utf8');
 let ast; try { ast = parse(code, {sourceType: 'module', plugins: ['jsx'], errorRecovery: true}); } catch (e) { console.warn('i18n: přeskočeno', path.relative(root, f), e.message); continue; }
 visit(ast.program, null);
}
/* slova bez diakritiky, která obecná pravidla nepoznají (počasí, podtitul načítací obrazovky z index.html) */
for (const s of ['jasno', 'skoro jasno', 'polojasno', 'mlha', 'spojení a více']) out.add(s);
const list = [...out].sort();
fs.mkdirSync(path.join(root, 'web/src/i18n'), {recursive: true});
const dst = path.join(root, 'web/src/i18n/src.json'), json = JSON.stringify(list);
if (!fs.existsSync(dst) || fs.readFileSync(dst, 'utf8') !== json) fs.writeFileSync(dst, json);
console.log('i18n: ' + list.length + ' textů rozhraní');
