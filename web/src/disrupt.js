/* výluky a mimořádnosti u konkrétních spojů (přes worker mhdgo-live ?alerts=1):
   hlášení PID (pid.cz) se párují podle linky, oblasti (Praha a Středočeský kraj) a času jízdy,
   hlášení DÚK (sys: 'DÚK') podle linky DÚK, hlášení ODIS a IDS JMK podle linky (u ODIS i druhu vozidla), u vlaků podle označení linky (U6) v Ústeckém kraji,
   železniční hlášení ČD (cd.cz) podle stanic v nadpisu a času jízdy */
import {MG, D, C} from './core.js';
import {msOf} from './alerts.js';

let list = [], at = 0, busy = null;
const PID_KRAJ = new Set(['PHA', 'STC']);

/* načtení nejvýš jednou za 5 minut; po načtení událost „disrupt“ */
export function loadDisrupt() {
 if (!MG.cfg.WORKER || busy || Date.now() - at < 5 * 60000) return busy;
 const u = MG.cfg.WORKER + (MG.cfg.WORKER.includes('?') ? '&' : '?') + 'alerts=1';
 busy = fetch(u).then(r => r.ok ? r.json() : null).then(j => {
  if (j && Array.isArray(j.alerts)) { list = j.alerts.filter(a => a && a.title && ((Array.isArray(a.lines) && a.lines.length) || a.rail)).map(a => Object.assign({}, a, {title: String(a.title).replace(/^(výluka|mimořádnost)\s*[:–-]?\s*/i, '') || a.title})); MG.emit('disrupt'); }
 }).catch(() => {}).finally(() => { at = Date.now(); busy = null; });
 return busy;
}

/* místa z nadpisu hlášení („Nákladové nádraží Žižkov – Ohrada: …“, „Praha Masarykovo nádraží“) */
const places = t => String(t || '').split(/\s[-–]\s|:|,|\(|\)/).map(x => MG.fold(x)).filter(x => x.length >= 4);
const stopHit = (name, ps) => { const f = MG.fold(name), parts = String(name).split(','), last = MG.fold(parts[parts.length - 1]); return ps.some(x => x === last || x === f || f.endsWith(' ' + x)); };
/* týká se hlášení úseku jízdy? když nadpis jmenuje zastávky linky, musí aspoň jedna ležet na úseku od nástupu po výstup */
function onSegment(a, p, bi, ai) {
 const ps = places(a.title); if (!ps.length) return true;
 let onLine = false;
 for (let k = 0; k < p.s.length; k++) { const pl = D.pl.get(p.s[k]); if (pl && stopHit(D.stName(pl.st), ps)) { if (k >= bi && k <= ai) return true; onLine = true; } }
 return !onLine;
}
const krajOf = pl => { if (!pl) return null; const oi = D.okresAt(pl.lat, pl.lon); const k = oi >= 0 ? D.kraj(oi) : null; return k ? k.code : null; };
const inPid = pl => PID_KRAJ.has(krajOf(pl));
const norm = s => String(s || '').replace(/\s+/g, '').toUpperCase();

/* železniční hlášení (ČD): stanice jmenované v nadpisu a textu („Překážka na trati – Trať 021: úsek Častolovice – Kostelec
   nad Orlicí“, „Kolín - Pardubice hl.n.“). Hledají se jen mezi stanicemi, kde staví vlaky. Vlak musí na úseku od nástupu
   po výstup projet aspoň dvěma z nich (jmenuje-li hlášení jen jednu, tou jednou) */
let trSet = null, trN = -1;
const trainStations = () => {
 if (trSet && trN === D.pt.size) return trSet;
 trSet = new Set();
 for (const p of D.pt.values()) { const L = D.ln.get(p.l); if (!L || L.k !== 'vlak') continue; for (const s of p.s) { const pl = D.pl.get(s); if (pl) trSet.add(MG.fold(D.stName(pl.st))); } }
 trN = D.pt.size; return trSet;
};
const abbr = x => x.replace(/\bhl n\b/g, 'hlavni nadrazi').replace(/\bzast\b/g, 'zastavka').replace(/\bn\b/g, 'nad');
export function railSt(a) {
 const S = trainStations(); if (a._stn && a._stnN === S.size) return a._stn;
 const w = abbr(MG.fold(a.title + ' ' + (a.text || ''))).split(' '), out = new Set();
 for (let i = 0; i < w.length; i++) for (let n = 6; n >= 1; n--) {
  if (i + n > w.length) continue;
  const g = w.slice(i, i + n).join(' ');
  if (g.length >= 3 && S.has(g)) { out.add(g); i += n - 1; break; }
 }
 a._stn = [...out]; a._stnN = S.size; return a._stn;
}
function railOnSegment(a, p, bi, ai) {
 const want = railSt(a); if (!want.length) return false;
 const seg = new Set();
 for (let k = bi; k <= ai; k++) { const pl = D.pl.get(p.s[k]); if (!pl) continue; const f = MG.fold(D.stName(pl.st)); if (want.includes(f)) seg.add(f); }
 return seg.size >= Math.min(2, want.length);
}
/* hlášení pro jednu jízdu spojení (R = výsledek hledání, l = jízda) */
export function disruptFor(R, l) {
 if (!list.length || !l || l.walk) return [];
 const L = D.ln.get(l.p.l); if (!L) return [];
 const pb = D.pl.get(l.p.s[l.bi]), pa = D.pl.get(l.p.s[l.ai]);
 const train = L.k === 'vlak';
 const t = C.legTimes(R, l), t0 = msOf(R.ymd, t.dep), t1 = msOf(R.ymd, t.arr);
 const when = a => (!a.from || a.from <= t1) && (!a.to || a.to >= t0);
 const rail = train ? list.filter(a => a.rail && when(a) && railOnSegment(a, l.p, l.bi, l.ai)) : [];
 const name = norm(train ? (L.lab || '') : L.n); if (!name) return rail;
 /* systém hlášení: PID (Praha a Středočeský kraj), DÚK (Ústecký kraj) */
 const okSys = a => {
  const sys = a.sys || 'PID';
  if (sys === 'PID') return train ? inPid(pb) || inPid(pa) : L.sys === 'PID';
  if (sys === 'DÚK') return train ? krajOf(pb) === 'ULK' || krajOf(pa) === 'ULK' : L.sys === 'DÚK';
  if (sys === 'ODIS' || sys === 'IDS JMK') { const k = sys === 'ODIS' ? 'MSK' : 'JHM'; return train ? krajOf(pb) === k || krajOf(pa) === k : L.sys === sys; }
  return !train && L.sys === sys;
 };
 /* druh vozidla u linky (ODIS: tramvaj 1 ≠ autobus 1) */
 const kindOk = (a, x) => { const k = a.lk && a.lk[x]; if (!k) return true; return k === 'bus' ? !['tram', 'trol', 'vlak', 'metro'].includes(L.k) : k === L.k || (k === 'vlak' && train); };
 return list.filter(a => !a.rail && a.lines.some(x => norm(x) === name && kindOk(a, x)) && okSys(a) && when(a) && onSegment(a, l.p, l.bi, l.ai)).concat(rail);
}
export const disruptConn = (R, c) => c.legs.filter(l => !l.walk).flatMap(l => disruptFor(R, l).map(a => ({a, l})));
