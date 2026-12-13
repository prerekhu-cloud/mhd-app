#!/usr/bin/env python3
"""Návaznosti spojů z jízdních řádů (GTFS CIS JŘ, transfers.txt) pro data mhdGO.

V jízdních řádech je u řady spojů dané, že na sebe čekají nebo že vůz pokračuje jako jiná linka:
  transfer_type 1 – garantovaná návaznost: navazující spoj počká (max_waiting_time = nejvýš kolik minut),
  transfer_type 4 – vůz pokračuje jako další spoj (např. trolejbus 201 končí na Praskově a jede dál jako 203),
                    cestující zůstane sedět.
Aplikace pak takový přestup nepovažuje za „nenavazující“ ani „ohrožený zpožděním“ a vyhledávání ho najde
i s nulovým časem na přestup.

Navíc ruční pravidla z navaznosti_rucni.json (uzly, kde na sebe linky čekají, ale CIS JŘ to neuvádí).

Spoje se párují se spoji v cz.json podle linky, času odjezdu z výchozí zastávky a výchozí a cílové stanice
(cz.json nemá id spojů GTFS). Výstup data/nv.json:
  {"v": 1, "built": ..., "nv": [[vzor z, index zastávky z, vzor do, index zastávky do, typ, max čekání, j z, j do, j z, j do, …], …]}

  python3 pipeline/navaznosti.py <adresář nebo zip GTFS CIS JŘ> <adresář s cz.json a core.json>
"""
import base64, collections, csv, io, json, os, re, sys, time, unicodedata, zipfile

import pandas as pd

src, data = sys.argv[1], sys.argv[2]
t0 = time.time()
def log(*a): print('[%6.1fs]' % (time.time() - t0), *a, flush=True)
def fold(s):
    s = unicodedata.normalize('NFKD', s or '').encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z0-9]+', ' ', s).strip()

zf = zipfile.ZipFile(src) if src.endswith('.zip') else None
def opn(name):
    if zf: return io.TextIOWrapper(zf.open(name), encoding='utf-8-sig')
    return open(os.path.join(src, name), encoding='utf-8-sig')
def rd(name): return list(csv.DictReader(opn(name)))

# ---------- cz.json: spoje podle (linka, odjezd, první a poslední stanice) ----------
cz = json.load(open(os.path.join(data, 'cz.json'), encoding='utf-8'))
ST = {s[0]: fold(s[1]) for s in cz['st']}
PLST = {p[0]: p[1] for p in cz['pl']}
LN = {l['i']: l for l in cz['ln']}
IDX = collections.defaultdict(list)     # (linka, odjezd, první, poslední stanice) -> [(vzor, j)]
IDX2 = collections.defaultdict(list)    # (odjezd, první, poslední) – linka se jmenuje jinak (např. „MHD 1“ a „1“)
for p in cz['pt']:
    L = LN[p['l']]; s = p['s']; t = p['t']
    first, last = ST.get(PLST.get(s[0])), ST.get(PLST.get(s[-1]))
    for j in range(len(t) // 3):
        IDX[(fold(L.get('n')), t[3 * j], first, last)].append((p['i'], j))
        IDX2[(t[3 * j], first, last)].append((p['i'], j))
PT = {p['i']: p for p in cz['pt']}
# kalendáře spojů (core.json: bitová maska dnů od d0) – návaznost jen mezi spoji, které jedou ve stejný den
_core = json.load(open(os.path.join(data, 'core.json'), encoding='utf-8'))
SVC = [int.from_bytes(base64.b64decode(x), 'little') for x in _core['svc']]
def mask(pi, j): return SVC[PT[pi]['t'][3 * j + 2]]
NAMES = {}
def names_of(pi):
    if pi not in NAMES: NAMES[pi] = [ST.get(PLST.get(x)) for x in PT[pi]['s']]
    return NAMES[pi]
def times(pi, j):
    """příjezdy a odjezdy spoje j vzoru pi (minuty od půlnoci dne spoje)"""
    p = PT[pi]; st, prof = p['t'][3 * j], p['t'][3 * j + 1]; pr = p['p'][prof]
    dep = []; x = st
    for d in pr[0]: x += d; dep.append(x)
    arr = [a - b for a, b in zip(dep, pr[1])] if len(pr) > 1 else dep
    return arr, dep
log('spoje v cz.json', sum(len(v) for v in IDX.values()))

# ---------- GTFS ----------
stops = {r['stop_id']: r for r in rd('stops.txt')}
def st_name(sid):
    r = stops.get(sid) or {}
    par = stops.get(r.get('parent_station') or '')
    return fold((par or r).get('stop_name', ''))
routes = {r['route_id']: r for r in rd('routes.txt')}
trips = {r['trip_id']: r['route_id'] for r in rd('trips.txt')}
TRF = []
for r in rd('transfers.txt'):
    ty = r.get('transfer_type') or ''
    if ty not in ('1', '4') or not r.get('from_trip_id') or not r.get('to_trip_id'): continue
    w = r.get('max_waiting_time') or ''
    TRF.append((r['from_trip_id'], r['to_trip_id'], r['from_stop_id'], r['to_stop_id'], int(ty), int(w) if w.isdigit() else 0))
need = {x[0] for x in TRF} | {x[1] for x in TRF}
log('návaznosti', len(TRF), collections.Counter(x[4] for x in TRF), 'spojů', len(need))

SEQ = {}
needi = {int(x) for x in need if x.isdigit()}
for ch in pd.read_csv(opn('stop_times.txt'), usecols=['trip_id', 'stop_id', 'departure_time', 'stop_sequence'],
                      dtype={'trip_id': 'int64', 'stop_id': 'string', 'departure_time': 'string', 'stop_sequence': 'int64'}, chunksize=2_000_000):
    ch = ch[ch['trip_id'].isin(needi)]
    for tid, sid, dep, sq in ch.itertuples(index=False):
        SEQ.setdefault(str(tid), []).append((sq, sid, dep))
log('zastávky spojů', len(SEQ))

def secs(h):
    a, b, c = (h or '0:0:0').split(':'); return int(a) * 3600 + int(b) * 60 + int(c)
MATCH = {}
def match(tid):
    if tid in MATCH: return MATCH[tid]
    rows = sorted(SEQ.get(tid, ())); out = []
    if rows:
        r = routes.get(trips.get(tid, ''), {})
        start, first, last = int(round(secs(rows[0][2]) / 60.0)), st_name(rows[0][1]), st_name(rows[-1][1])
        out = list(IDX.get((fold(r.get('route_short_name')), start, first, last), ()))
        if not out:   # linka v cz.json pojmenovaná jinak: jen se stejným pořadím stanic
            names = [st_name(x[1]) for x in rows]
            out = [(pi, j) for pi, j in IDX2.get((start, first, last), ()) if names_of(pi) == names]
    MATCH[tid] = out
    return out

def stop_k(pi, sid, last):
    """index zastávky přestupu ve vzoru (u smyčky: vystupuje se při posledním, nastupuje při prvním výskytu)"""
    nm = st_name(sid); ks = [k for k, x in enumerate(names_of(pi)) if x == nm]
    return (ks[-1] if last else ks[0]) if ks else None

# Uloží se návaznosti, na kterých záleží: vůz pokračuje (typ 4) vždy; garantovaná návaznost (typ 1) jen do
# 15 min rezervy podle jízdního řádu – s větší rezervou se přestup zpožděním prakticky neohrozí
MAXSLACK = 15
NV = collections.defaultdict(list); seen = set(); ok = miss = far = 0
for ft, tt, fs, ts, ty, w in TRF:
    A, B = match(ft), match(tt)
    if not A or not B: miss += 1; continue
    hit = False
    for fp, fj in A:
        fk = stop_k(fp, fs, True)
        if fk is None: continue
        fa = times(fp, fj)[0][fk]
        for tp, tj in B:
            tk = stop_k(tp, ts, False)
            if tk is None: continue
            sl = times(tp, tj)[1][tk] - fa
            if sl < -5 or sl > 24 * 60 or not mask(fp, fj) & mask(tp, tj): continue   # nejedou ve stejný den
            hit = True
            if ty == 1 and sl > MAXSLACK: far += 1; continue
            k = (fp, fk, tp, tk, ty, w, fj, tj)
            if k in seen: continue
            seen.add(k); NV[(fp, fk, tp, tk, ty, w)] += [fj, tj]
    ok += hit; miss += not hit
log('spárováno', ok, 'nespárováno', miss, 'vynecháno s rezervou nad %d min' % MAXSLACK, far, 'dvojic vzorů', len(NV), 'návazností', len(seen))

# ---------- ruční pravidla (pipeline/navaznosti_rucni.json): linky, které na sebe v uzlu čekají ----------
# Spoje různých linek z pravidla, které na stanici přijedou a odjedou nejvýš `max` minut po sobě (podle jízdního řádu),
# dostanou garantovanou návaznost (typ 1). Kde už je „vůz pokračuje“ (typ 4) z CIS JŘ, zůstane ten.
cont = {(k[0], k[6], k[2], k[7]) for k in seen if k[4] == 4}
rules = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'navaznosti_rucni.json'), encoding='utf-8'))['pravidla']
for r in rules:
    stn, lines, mx, w = fold(r['st']), {fold(x) for x in r['l']}, int(r.get('max', 3)), int(r.get('w', 0))
    arr, dep = [], []    # (vzor, j, k, čas, linka)
    for pi, p in PT.items():
        ln = fold(LN[p['l']].get('n'))
        if ln not in lines: continue
        nm = names_of(pi)
        for k, x in enumerate(nm):
            if x != stn: continue
            for j in range(len(p['t']) // 3):
                a_, d_ = times(pi, j)
                if k > 0: arr.append((pi, j, k, a_[k], ln))
                if k < len(nm) - 1: dep.append((pi, j, k, d_[k], ln))
    dep.sort(key=lambda x: x[3]); dts = [x[3] for x in dep]
    import bisect
    n0 = len(seen)
    for fp, fj, fk, fa, fl in arr:
        for tp, tj, tk, td, tl in dep[bisect.bisect_left(dts, fa):bisect.bisect_right(dts, fa + mx)]:
            if tl == fl or (fp, fj, tp, tj) in cont or not mask(fp, fj) & mask(tp, tj): continue
            key = (fp, fk, tp, tk, 1, w, fj, tj)
            if key in seen: continue
            seen.add(key); NV[(fp, fk, tp, tk, 1, w)] += [fj, tj]
    log('ruční pravidlo', r['st'], '+'.join(r['l']), 'příjezdů', len(arr), 'odjezdů', len(dep), 'návazností', len(seen) - n0)
# kompaktně: [vzor z, zastávka z, vzor do, zastávka do, typ, max čekání, j z, j do, j z, j do, …]
out = {'v': 1, 'built': cz.get('built'), 'nv': [list(k) + v for k, v in sorted(NV.items())]}
s = json.dumps(out, separators=(',', ':'))
open(os.path.join(data, 'nv.json'), 'w', encoding='utf-8').write(s)
log('nv.json %.2f MB' % (len(s) / 1e6))
