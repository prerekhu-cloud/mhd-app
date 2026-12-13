#!/usr/bin/env python3
"""Trasy linek ze zmapovaných relací OpenStreetMap místo dopočítaných (fáze po national.py).

Dopočítaná trasa (Valhalla) vede nejkratší cestou mezi zastávkami – někdy po polní nebo zrušené silnici,
kudy autobus nejezdí, a kde výpočet selhal, je mezi zastávkami jen přímka. Relace linky v OSM
(type=route, route=bus/trolleybus/tram…) zachycuje ulice, kudy linka opravdu jezdí.

Pro každý vzor autobusu, trolejbusu a tramvaje (mimo PID – ten má trasy z PID GTFS) hledá relace se stejným
číslem linky a po úsecích mezi zastávkami (do 70 m, ve správném pořadí) bere úsek relace, pokud v něm relace
nemá díru a nedělá zajížďku. Takové úseky nahradí v geometrii vzoru v shp/<dlaždice>.json a připíše id relace
(třetí položka). Kde vhodná relace není, zůstane dopočítaná trasa.

Potom najde úseky (z relace i dopočítané), které aspoň 120 m vedou po nevhodné cestě: polní/lesní (track),
pěší, cyklistické, ve stavbě, se zákazem vjezdu (access/vehicle/motor_vehicle=no, private, agricultural…)
nebo po bývalé hlavní silnici přeřazené na neklasifikovanou či účelovou (was:/disused:/abandoned:highway),
a přepočítá je po dnešní silniční síti (Dijkstra, zastávky přichycené k nejbližší silnici do 60 m).
Výsledek se použije, jen když není o moc delší (≤ 1,8× + 400 m); jinak zůstane původní úsek.

  python3 pipeline/osm_routes.py <cz.osm.pbf> <adresář s cz.json a shp/>   (potřebuje pyosmium, numpy)
Nakonec odstraní háčky: dopočtená trasa, která u zastávky otočí vůz o 180° a vrátí ho stejnou ulicí, se přepočítá
tak, aby vůz zastávkou projel a pokračoval dál; háček bez zastávky (zajede do ulice a vrátí se) se vystřihne.
Nemožné objížďky (úsek mnohem delší než vzdušná čára, který by vůz podle jízdního řádu musel jet nad 60 km/h v MHD
či 95 km/h jinde – např. 28 km místo 1 km) se přepočtou po silnicích, v nouzi i po účelových a polních cestách
(dražších), a když ani tak, nakreslí se přímo.

  OSMR_DEBUG=243,217 – výpis pro linky; OSMR_DUMP=soubor.json – nevhodné úseky a jejich přepočet;
  OSMR_ONLY=51106,51137 – ladění jen na těchto vzorech (výsledek do only_parts.json, shp/ se nemění)
"""
import glob, json, math, os, sys, time
import numpy as np
import osmium

pbf, data = sys.argv[1], sys.argv[2]
t0 = time.time()
def log(*a): print('[%6.1fs]' % (time.time() - t0), *a, flush=True)

MODES = {'bus', 'trolleybus', 'tram', 'light_rail', 'share_taxi', 'minibus', 'coach'}
FOR_KIND = {'tram': {'tram', 'light_rail'}, 'trol': {'trolleybus', 'bus'},
            'mhd': {'bus', 'trolleybus', 'share_taxi', 'minibus'}, 'regio': {'bus', 'share_taxi', 'minibus', 'coach'},
            'mezi': {'bus', 'coach'}}
MAXD = 70        # zastávka nejdál od trasy relace (m)
DEBUG = set(os.environ.get('OSMR_DEBUG', '').split(',')) - {''}   # čísla linek k výpisu důvodů
ONLY = {int(x) for x in os.environ.get('OSMR_ONLY', '').split(',') if x}   # ladění: jen tyto vzory (nic se neukládá)
GAP = 40         # díra v relaci (m) – taková relace se pro úsek nepoužije

# ---------------- 1) relace linek ----------------
rels = {}
for o in osmium.FileProcessor(pbf, osmium.osm.RELATION).with_filter(osmium.filter.KeyFilter('route')):
    t = o.tags
    if t.get('type') != 'route' or t.get('route') not in MODES: continue
    ways = [m.ref for m in o.members if m.type == 'w' and not m.role.startswith('platform')]
    if not ways: continue
    rels[o.id] = {'route': t.get('route'), 'ref': t.get('ref', ''), 'name': t.get('name', ''), 'ways': ways}
need = {w for r in rels.values() for w in r['ways']}
# cesty v relacích autobusů a trolejbusů: autobus tam smí, i když značky říkají jinak (pěší zóna s výjimkou pro MHD bez bus=yes)
RELW = {w for r in rels.values() if r['route'] not in ('tram', 'light_rail') for w in r['ways']}
log('relace', len(rels), 'cest', len(need))

# ---------------- 2) geometrie cest ----------------
W = {}
fp = osmium.FileProcessor(pbf).with_locations().with_filter(osmium.filter.EntityFilter(osmium.osm.WAY)).with_filter(osmium.filter.IdFilter(need))
for o in fp:
    try: W[o.id] = [(n.ref, n.lat, n.lon) for n in o.nodes]
    except osmium.InvalidLocationError: pass
log('cesty s geometrií', len(W))

LAT0 = 49.8; KX = 111320 * math.cos(math.radians(LAT0)); KY = 110574
def xy(lat, lon): return (lon * KX, lat * KY)
def dist(a, b): return math.hypot((a[1] - b[1]) * KX, (a[0] - b[0]) * KY)

def stitch(ways):
    """Cesty relace za sebou do jedné čáry podle společných uzlů. Kruhový objezd celý jako jedna cesta
    se projede jen od vjezdu k výjezdu. Vrací (body [(lat, lon)], díry [(index bodu, délka v m)])."""
    ws = [W[w] for w in ways if w in W and len(W[w]) > 1]
    if not ws: return [], []
    seq, gaps = [], []
    for k, w in enumerate(ws):
        nxt = ws[k + 1] if k + 1 < len(ws) else None
        closed = w[0][0] == w[-1][0]
        if closed:
            if not seq: continue
            ring = w[:-1]; ids = [q[0] for q in ring]
            if seq[-1][0] not in ids: gaps.append((len(seq), dist(seq[-1][1:], ring[0][1:])))
            i = ids.index(seq[-1][0]) if seq[-1][0] in ids else 0
            j = i
            if nxt is not None:
                ends = {nxt[0][0], nxt[-1][0]}
                for s in range(1, len(ring) + 1):
                    if ring[(i + s) % len(ring)][0] in ends: j = (i + s) % len(ring); break
            s = 1
            while True:
                q = ring[(i + s) % len(ring)]; seq.append(q)
                if (i + s) % len(ring) == j: break
                s += 1
            continue
        if not seq:
            if nxt is not None and (w[0][0] == nxt[0][0] or w[0][0] == nxt[-1][0]) and not (w[-1][0] == nxt[0][0] or w[-1][0] == nxt[-1][0]):
                w = w[::-1]
            elif nxt is not None and not (w[-1][0] in (nxt[0][0], nxt[-1][0])):
                a, b = w[0][1:], w[-1][1:]; c, d = nxt[0][1:], nxt[-1][1:]
                if min(dist(a, c), dist(a, d)) < min(dist(b, c), dist(b, d)): w = w[::-1]
            seq.extend(w); continue
        last = seq[-1]
        if w[0][0] == last[0]: seq.extend(w[1:])
        elif w[-1][0] == last[0]: seq.extend(w[::-1][1:])
        else:
            d0, d1 = dist(last[1:], w[0][1:]), dist(last[1:], w[-1][1:])
            if d1 < d0: w = w[::-1]; d0 = d1
            gaps.append((len(seq), d0)); seq.extend(w)
    pts = [(q[1], q[2]) for q in seq]
    return pts, [(i, d) for i, d in gaps if d > GAP]

# ---------------- 3) data mhdGO ----------------
cz = json.load(open(os.path.join(data, 'cz.json'), encoding='utf-8'))
PL = {p[0]: (p[2], p[3]) for p in cz['pl']}
LN = {l['i']: l for l in cz['ln']}
def decode(s):
    out = []; i = la = lo = 0
    while i < len(s):
        for w in (0, 1):
            sh = r = 0
            while True:
                b = ord(s[i]) - 63; i += 1; r |= (b & 31) << sh; sh += 5
                if b < 32: break
            d = ~(r >> 1) if r & 1 else r >> 1
            if w: lo += d
            else: la += d
        out.append((la / 1e5, lo / 1e5))
    return out
def encode(pts):
    o = []; pa = pb = 0
    def e(v):
        v = ~(v << 1) if v < 0 else v << 1; s = ''
        while v >= 32: s += chr((32 | (v & 31)) + 63); v >>= 5
        return s + chr(v + 63)
    for la, lo in pts:
        a, b = int(round(la * 1e5)), int(round(lo * 1e5)); o.append(e(a - pa) + e(b - pb)); pa, pb = a, b
    return ''.join(o)

def norm(r): return r.strip().upper().replace(' ', '')
byref = {}
lines_rel = {}
for rid, r in rels.items():
    pts, gaps = stitch(r['ways'])
    if len(pts) < 2: continue
    X = np.array([xy(a, b) for a, b in pts])
    r['pts'], r['X'], r['gaps'] = pts, X, gaps
    r['bb'] = (X[:, 0].min(), X[:, 1].min(), X[:, 0].max(), X[:, 1].max())
    for ref in r['ref'].split(';'):
        if ref.strip(): byref.setdefault(norm(ref), []).append(rid)
log('relace s trasou', sum(1 for r in rels.values() if 'pts' in r))

def candidates(X, cum, segA, AB, L2, q):
    """Kandidátní průměty zastávky q na čáru (různá místa, kde kolem ní trasa vede): [(vzdálenost, úsek, t, poloha)]."""
    t = np.clip(((q - segA) * AB).sum(1) / L2, 0, 1)
    proj = segA + AB * t[:, None]; d = np.hypot(*(proj - q).T)
    ok = np.where(d <= MAXD)[0]
    if not len(ok): return []
    cs = []; run = [ok[0]]
    for j in ok[1:]:
        if j == run[-1] + 1: run.append(j)
        else: cs.append(run); run = [j]
    cs.append(run)
    best = []
    for rr in cs:
        j = rr[int(np.argmin(d[rr]))]; best.append((float(d[j]), int(j), float(t[j]), float(cum[j] + t[j] * np.sqrt(L2[j]))))
    best.sort(); return best[:10]

def dp(cands):
    """Neklesající pořadí průmětů s nejmenším součtem vzdáleností (jako cut_shape v shapes.py)."""
    INF = 1e18
    back = [[(c[0], None) for c in cands[0]]]
    for k in range(1, len(cands)):
        cur = []
        for c in cands[k]:
            bv, bi = INF, None
            for pi, pc in enumerate(cands[k - 1]):
                v = back[-1][pi][0]
                if v < INF and pc[3] <= c[3] + 1 and v < bv: bv, bi = v, pi
            cur.append((bv + c[0] if bi is not None else INF, bi))
        back.append(cur)
    last = min(range(len(back[-1])), key=lambda i: back[-1][i][0])
    if back[-1][last][0] >= INF: return None
    pos = [None] * len(cands); ci = last
    for k in range(len(cands) - 1, -1, -1):
        c = cands[k][ci]; pos[k] = (c[1], c[2], c[3], c[0]); ci = back[k][ci][1]
    return pos

def project_all(X, stops):
    """Průměty zastávek; zastávky, kolem kterých relace nevede, mají None. Pořadí se hlídá v každém
    souvislém běhu zastávek, kolem kterých relace vede. Vrací seznam [(úsek, t, poloha, vzdálenost) | None]."""
    segA = X[:-1]; AB = X[1:] - segA; L2 = (AB ** 2).sum(1); L2[L2 == 0] = 1e-9
    cum = np.concatenate([[0], np.cumsum(np.sqrt(L2))])
    cands = [candidates(X, cum, segA, AB, L2, q) for q in stops]
    pos = [None] * len(stops); k = 0
    while k < len(stops):
        if not cands[k]: k += 1; continue
        e = k
        while e + 1 < len(stops) and cands[e + 1]: e += 1
        if e > k:
            r = dp(cands[k:e + 1])
            if r: pos[k:e + 1] = r
        k = e + 1
    return pos

def seglens(pts, x):
    c = [0.0]
    for i in range(1, len(pts)): c.append(c[-1] + dist(pts[i - 1], pts[i]))
    return [c[x[k + 1]] - c[x[k]] for k in range(len(x) - 1)]

def simplify(pts, tol=2.0):
    if len(pts) <= 2: return pts
    X = np.array([xy(a, b) for a, b in pts]); keep = np.zeros(len(pts), bool); keep[0] = keep[-1] = True
    st = [(0, len(pts) - 1)]
    while st:
        a, b = st.pop()
        if b <= a + 1: continue
        A, B = X[a], X[b]; AB = B - A; L = math.hypot(*AB); seg = X[a + 1:b]
        d = np.hypot(*(seg - A).T) if L < 1e-6 else np.abs(AB[0] * (seg[:, 1] - A[1]) - AB[1] * (seg[:, 0] - A[0])) / L
        i = int(np.argmax(d))
        if d[i] > tol: keep[a + 1 + i] = True; st += [(a, a + 1 + i), (a + 1 + i, b)]
    return [p for p, k in zip(pts, keep) if k]

def rel_segments(r, stops_ll, cur):
    """Úseky vzoru (mezi po sobě jdoucími zastávkami), které jde vést po relaci r: {k: (body, vzdálenost zastávek)}
    a důvody, proč ostatní nejdou. Úsek se nepoužije, když je v něm díra v relaci nebo zajížďka."""
    X = r['X']; S = np.array([xy(a, b) for a, b in stops_ll])
    bb = r['bb']
    inside = (S[:, 0] >= bb[0] - MAXD) & (S[:, 0] <= bb[2] + MAXD) & (S[:, 1] >= bb[1] - MAXD) & (S[:, 1] <= bb[3] + MAXD)
    if inside.sum() < 2: return {}, ['mimo']
    pos = project_all(X, S)
    cum = np.concatenate([[0], np.cumsum(np.hypot(*(X[1:] - X[:-1]).T))])
    P = r['pts']
    def at(p):
        i, t = p[0], p[1]; a, b = P[i], P[i + 1]
        return (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)
    out, why = {}, []
    for k in range(len(stops_ll) - 1):
        a, b = pos[k], pos[k + 1]
        if a is None or b is None: continue
        if any(a[2] - 1 < cum[gi] < b[2] + 1 for gi, gd in r['gaps']): why.append('díra v úseku %d' % k); continue
        lr = b[2] - a[2]; st = dist(stops_ll[k], stops_ll[k + 1])
        if lr > max(1.35 * cur[k] + 250, 1.6 * st + 400): why.append('zajížďka v úseku %d: %d m místo %d m' % (k, lr, cur[k])); continue
        seg = [at(a)] + [P[j] for j in range(a[0] + 1, b[0] + 1)] + [at(b)]
        out[k] = (simplify(seg, 2.0), a[3] + b[3])
    return out, why

# ---------------- 4) vzory: úseky po relacích ----------------
tiles = {}
def tile(t):
    if t not in tiles: tiles[t] = json.load(open(os.path.join(data, 'shp', '%d.json' % t), encoding='utf-8'))
    return tiles[t]
stat = {'vzory': 0, 'kandidati': 0, 'nahrazeno': 0, 'bez_relace': 0, 'useky': 0, 'useky_osm': 0, 'cele': 0}
PARTS = {}        # id vzoru -> [dlaždice, úseky (seznamy bodů), id relace nebo None, změněno, indexy úseků z relace]
for p in cz['pt']:
    L = LN.get(p['l'])
    if not L or L.get('sys') == 'PID' or L['k'] not in FOR_KIND or p.get('gt') is None or p['gt'] < 0: continue
    if ONLY and p['i'] not in ONLY: continue
    T = tile(p['gt']); e = T.get(str(p['i']))
    if not e: continue
    stat['vzory'] += 1
    stops_ll = [PL[g] for g in p['s']]
    old = decode(e[0]); cur = seglens(old, e[1])
    if len(cur) != len(stops_ll) - 1: continue
    parts = [old[e[1][k]:e[1][k + 1] + 1] for k in range(len(cur))]
    PARTS[p['i']] = [p['gt'], parts, None, False, set()]
    refs = {norm(L.get('n', ''))} | {norm(c) for c in (L.get('cis') or [])}
    cand = [rid for ref in refs for rid in byref.get(ref, []) if 'pts' in rels[rid] and rels[rid]['route'] in FOR_KIND[L['k']]]
    if not cand: stat['bez_relace'] += 1; continue
    stat['kandidati'] += 1
    got, why = {}, []
    for rid in sorted(set(cand)):
        segs, w = rel_segments(rels[rid], stops_ll, cur)
        why += [(rid, rels[rid]['name'][:40], x) for x in w if x != 'mimo']
        for k, (pts_, d) in segs.items():
            if k not in got or d < got[k][1]: got[k] = (pts_, d, rid)
    if L.get('n') in DEBUG:
        print('--', L['n'], L.get('sys'), p['i'], 'úseky z OSM %d/%d' % (len(got), len(cur)), why[:5])
    if not got: continue
    for k, v in got.items(): parts[k] = v[0]
    PARTS[p['i']][2] = max(set(v[2] for v in got.values()), key=lambda r_: sum(1 for v in got.values() if v[2] == r_))
    PARTS[p['i']][3] = True; PARTS[p['i']][4] = set(got)
    stat['nahrazeno'] += 1; stat['useky_osm'] += len(got); stat['useky'] += len(cur)
    if len(got) == len(cur): stat['cele'] += 1
log(stat)
del W

# pomocné výpočty po čáře (i pro háčky v 5b)
def cumd(pp):
    c = [0.0]
    for i in range(1, len(pp)): c.append(c[-1] + dist(pp[i - 1], pp[i]))
    return c
def at_d(pp, c, d):
    """bod ve vzdálenosti d po čáře a index úseku, ve kterém leží"""
    if d <= 0: return pp[0], 0
    if d >= c[-1]: return pp[-1], len(pp) - 2
    lo, hi = 0, len(c) - 1
    while hi - lo > 1:
        m = (lo + hi) // 2
        if c[m] <= d: lo = m
        else: hi = m
    f = (d - c[lo]) / ((c[hi] - c[lo]) or 1)
    return (pp[lo][0] + (pp[hi][0] - pp[lo][0]) * f, pp[lo][1] + (pp[hi][1] - pp[lo][1]) * f), lo
HTOL, HSTEP, HMAX = 12.0, 5.0, 800.0
def retrace_len(A, cA, B, cB):
    """jak daleko vede konec čáry A a začátek čáry B po sobě (A končí a B začíná ve stejném bodě)"""
    r = 0.0; d = HSTEP
    while d <= HMAX and d <= cA[-1] and d <= cB[-1]:
        if dist(at_d(A, cA, cA[-1] - d)[0], at_d(B, cB, d)[0]) > HTOL: break
        r = d; d += HSTEP
    return r
# ---------------- 4b) úsek z relace jiné linky mezi stejnými zastávkami ----------------
# Kudy vede úsek mezi dvěma po sobě jdoucími zastávkami (stejná stanoviště), zmapovali v OSM často u jiné linky –
# např. městská linka má relaci a regionální ne. Dopočtený úsek se nahradí úsekem z relace (nejkratším z nich),
# pokud není o moc delší než dopočtený (jinak jde zřejmě o jinou cestu, třeba objížďku).
def plen(pp): return sum(dist(pp[i], pp[i + 1]) for i in range(len(pp) - 1))
PSI = {}
for p in cz['pt']:
    if p['i'] in PARTS: L = LN[p['l']]; PSI[p['i']] = (p['s'], 'tram' if L['k'] == 'tram' else 'road', L.get('n'))
PAIR = {}
for pid, (t, parts, rid, ch, relk) in PARTS.items():
    s, g, _ = PSI[pid]
    for k in relk:
        if len(parts[k]) < 2: continue
        key = (g, s[k], s[k + 1]); L_ = plen(parts[k])
        if key not in PAIR or L_ < PAIR[key][0]: PAIR[key] = (L_, parts[k])
npair = nrej = 0
for pid, (t, parts, rid, ch, relk) in PARTS.items():
    s, g, ln_ = PSI[pid]
    for k in range(len(parts)):
        if k in relk or len(parts[k]) < 2: continue
        e = PAIR.get((g, s[k], s[k + 1]))
        if not e or e[0] > 1.4 * plen(parts[k]) + 250: continue
        new = [tuple(q) for q in e[1]]
        # musí navazovat: konce u stejných zastávek a bez otočky na styku se sousedními úseky
        if dist(new[0], parts[k][0]) > 40 or dist(new[-1], parts[k][-1]) > 40: nrej += 1; continue
        if k > 0 and len(parts[k - 1]) >= 2 and retrace_len(parts[k - 1], cumd(parts[k - 1]), new, cumd(new)) >= 30: nrej += 1; continue
        if k + 1 < len(parts) and len(parts[k + 1]) >= 2 and retrace_len(new, cumd(new), parts[k + 1], cumd(parts[k + 1])) >= 30: nrej += 1; continue
        parts[k] = new; relk.add(k); PARTS[pid][3] = True; npair += 1
        if ln_ in DEBUG: print('   úsek z relace jiné linky', ln_, pid, k)
log('úseky převzaté z relací jiných linek', npair, 'nenavazují', nrej, 'dvojic zastávek s relací', len(PAIR))

# ---------------- 5) úseky po zrušených, polních nebo zakázaných cestách ----------------
# Dopočítaná trasa (i stará relace) někdy vede po cestě, která už silnicí není (was:highway=…, např. bývalá
# II/443 u Otic), po polní cestě nebo tam, kam je vjezd zakázán. Takový úsek se přepočítá vlastním hledáním
# nejkratší cesty po silnicích z OSM bez těchto cest (s mírnou přednost hlavnějším silnicím).
DRIVE = {'motorway': 1.0, 'motorway_link': 1.0, 'trunk': 1.0, 'trunk_link': 1.0, 'primary': 1.0, 'primary_link': 1.0,
         'secondary': 1.0, 'secondary_link': 1.0, 'tertiary': 1.0, 'tertiary_link': 1.0, 'unclassified': 1.15,
         'residential': 1.3, 'living_street': 2.0, 'service': 2.5, 'road': 1.5, 'busway': 1.0, 'bus_guideway': 1.0}
NOWAY = {'no', 'agricultural', 'forestry', 'private', 'agricultural;forestry', 'forestry;agricultural', 'delivery'}
def bus_ok(t): return t.get('bus') in ('yes', 'designated') or t.get('psv') in ('yes', 'designated')
def bad_way(t):
    hw = t.get('highway')
    if bus_ok(t): return False
    if hw in ('track', 'construction', 'proposed', 'path', 'footway', 'cycleway', 'bridleway', 'steps', 'pedestrian', 'raceway'): return True
    # bývalá hlavní silnice přeřazená až na účelovou/neklasifikovanou (obchvat, zrušený úsek); přeřazení
    # např. silnice II. třídy na III. třídu je běžné a autobusy tam dál jezdí
    if hw in ('unclassified', 'service', 'road') and any(k in t for k in ('was:highway', 'disused:highway', 'abandoned:highway')): return True
    return any(t.get(k) in NOWAY for k in ('access', 'vehicle', 'motor_vehicle'))
def why_bad(t):
    for k in ('was:highway', 'disused:highway', 'abandoned:highway'):
        if k in t and t.get('highway') in ('unclassified', 'service', 'road'): return k
    for k in ('access', 'vehicle', 'motor_vehicle'):
        if t.get(k) in NOWAY: return k + '=' + t[k]
    return 'highway=' + str(t.get('highway'))
R5 = 1e5
def rk(lat, lon): return (int(round(lat * R5)), int(round(lon * R5)))
segs = {}         # (body úseku) -> id úseku
SEGS = []         # id úseku -> [body, [(vzor, k)]]
VX = {}           # zaokrouhlený bod -> [(id úseku, index bodu)]
for pid, (t, parts, rid, ch, relk) in PARTS.items():
    for k, pp in enumerate(parts):
        if len(pp) < 2: continue
        key = tuple(rk(*q) for q in pp)
        sid = segs.get(key)
        if sid is None:
            sid = segs[key] = len(SEGS); SEGS.append([pp, []])
            for vi, q in enumerate(key): VX.setdefault(q, []).append((sid, vi))
        SEGS[sid][1].append((pid, k))
del segs
log('úseků', len(SEGS), 'bodů', len(VX))
hits = {}         # id úseku -> {id cesty: {indexy bodů}}
BT = {}           # id cesty -> proč je nevhodná (statistika)
DUMP = os.environ.get('OSMR_DUMP'); BTAG = {}; BADI = {}; DUMPED = []
for o in osmium.FileProcessor(pbf).with_locations().with_filter(osmium.filter.EntityFilter(osmium.osm.WAY)).with_filter(osmium.filter.KeyFilter("highway")):
    if not bad_way(o.tags) or o.id in RELW: continue
    try: nodes = [(n.lat, n.lon) for n in o.nodes]
    except osmium.InvalidLocationError: continue
    for la, lo in nodes:
        a, b = rk(la, lo)
        for da in (-1, 0, 1):
            for db in (-1, 0, 1):
                for sid, vi in VX.get((a + da, b + db), ()):
                    hits.setdefault(sid, {}).setdefault(o.id, set()).add(vi); BT[o.id] = why_bad(o.tags)
                    if DUMP: BTAG[o.id] = dict(o.tags)
del VX
bad = []
BADW = {}         # id úseku -> důvod nejdelší nevhodné cesty
for sid, ws in hits.items():
    pp = SEGS[sid][0]; best = (0.0, None)
    for wid, vs in ws.items():
        L_ = sum(dist(pp[vi], pp[vi + 1]) for vi in vs if vi + 1 in vs)
        if L_ > best[0]: best = (L_, wid)
    if best[0] >= 120: bad.append(sid); BADW[sid] = BT[best[1]]; BADI[sid] = best[1]
del hits
log('úseky po zrušených/zakázaných cestách', len(bad))

# ---------------- 5b) háčky: trasa dojede kus cesty a vrátí se po ní zpět ----------------
# a) U zastávky uprostřed dopočtené trasy (úseky se počítají každý zvlášť, takže výpočet na zastávce klidně otočí
#    vůz o 180° a vrátí ho stejnou ulicí – autobus ale jede dál a objede blok). Takový háček se přepočítá tak,
#    aby vůz zastávkou projel a pokračoval (bez otáčení na místě); v slepé ulici (jinak to nejde) háček zůstane.
# b) Uvnitř úseku bez zastávky (vůz zajede do ulice a vrátí se, ač tam nic neobsluhuje) se háček vystřihne.
# Úseky z relací OSM (zmapované ručně) se u zastávek nechávají.
def cut_inner(pp):
    """vystřihne háčky uvnitř úseku (bez zastávky); vrací (nové body, počet)"""
    n_cut = 0
    while len(pp) > 3:
        c = cumd(pp); done = True
        for i in range(1, len(pp) - 1):
            ax, ay = (pp[i][1] - pp[i - 1][1]) * KX, (pp[i][0] - pp[i - 1][0]) * KY
            bx, by = (pp[i + 1][1] - pp[i][1]) * KX, (pp[i + 1][0] - pp[i][0]) * KY
            na, nb = math.hypot(ax, ay), math.hypot(bx, by)
            if na < 1e-6 or nb < 1e-6 or (ax * bx + ay * by) / (na * nb) > -0.85: continue
            A, B = pp[:i + 1], pp[i:]
            r = retrace_len(A, c[:i + 1], B, [x - c[i] for x in c[i:]])
            if r < 25 or c[i] - r < 5 or c[i] + r > c[-1] - 5: continue
            p0, i0 = at_d(pp, c, c[i] - r); p1, i1 = at_d(pp, c, c[i] + r)
            pp = pp[:i0 + 1] + [p0, p1] + pp[i1 + 1:]; n_cut += 1; done = False; break
        if done: break
    return pp, n_cut
HOOKS = []        # (vzor, k zastávky, délka háčku)
inner = 0
for pid, (t, parts, rid, ch, relk) in PARTS.items():
    for k in range(len(parts)):
        if k not in relk and len(parts[k]) > 3:
            npp, nc = cut_inner(parts[k])
            if nc: parts[k] = npp; PARTS[pid][3] = True; inner += nc
    for k in range(1, len(parts)):
        A, B = parts[k - 1], parts[k]
        if (k - 1) in relk or k in relk or len(A) < 2 or len(B) < 2: continue
        r = retrace_len(A, cumd(A), B, cumd(B))
        if r >= 30: HOOKS.append((pid, k, r))
log('háčky uvnitř úseků vystřiženy', inner, '; háčky u zastávek k přepočtu', len(HOOKS))

# ---------------- 5c) nemožné objížďky ----------------
# Dopočtená trasa mezi dvěma zastávkami je mnohem delší než vzdušná čára a vůz by ji podle jízdního řádu musel
# projet nemožnou rychlostí (MHD nad 60 km/h, jinde nad 95 km/h): výpočet obešel cestu, kudy autobus opravdu
# jede (v OSM chybí průjezd, zákaz vjezdu bez výjimky pro autobusy, pěší zóna…), např. 28 km místo 1 km.
# Přepočte se po silnicích, a když to nejde, i po účelových, polních a zakázaných cestách (s vyšší cenou);
# když ani tak, nakreslí se úsek přímo (lépe než desítky kilometrů okliky).
PTI = {p['i']: p for p in cz['pt']}
DET = []          # (vzor, úsek, minut jízdy, mez km/h)
for pid, (t, parts, rid, ch, relk) in PARTS.items():
    p = PTI[pid]; kind = LN[p['l']]['k']
    try: pr = p['p'][p['t'][1]][0]
    except (IndexError, KeyError, TypeError): continue
    dep = []; tt = 0
    for d in pr: tt += d; dep.append(tt)
    lim = 60 if kind in ('mhd', 'trol', 'tram') else 95
    for k, pp in enumerate(parts):
        if k in relk or len(pp) < 2 or k + 1 >= len(dep): continue
        L_, sd = plen(pp), dist(pp[0], pp[-1]); mins = max(.5, dep[k + 1] - dep[k])
        if L_ > 1.6 * sd + 300 and L_ / 1000 / (mins / 60) > lim: DET.append((pid, k, mins, lim))
        elif len(pp) == 2 and sd > 400 and kind != 'tram': DET.append((pid, k, mins, -lim))   # jen přímka: výpočet selhal
del PTI
log('nemožné objížďky a přímky (úseků)', len(DET), 'z toho přímek', sum(1 for d in DET if d[3] < 0))

CELL = 0.02
def cells_of(pp, pad):
    la = [q[0] for q in pp]; lo = [q[1] for q in pp]
    pa, po = pad / KY, pad / KX
    return {(i, j) for i in range(int((min(la) - pa) // CELL), int((max(la) + pa) // CELL) + 1)
            for j in range(int((min(lo) - po) // CELL), int((max(lo) + po) // CELL) + 1)}
want = set()
for sid in bad: want |= cells_of(SEGS[sid][0], 1500)
for pid, k, r in HOOKS:
    want |= cells_of(PARTS[pid][1][k - 1][-2:] + PARTS[pid][1][k][:2], r + 1200)
    want |= cells_of(PARTS[pid][1][k - 1] + PARTS[pid][1][k], 800)      # celý úsek od předchozí po další zastávku
for pid, k, mins, lim in DET:
    pp = PARTS[pid][1][k]; want |= cells_of([pp[0], pp[-1]], max(1500, dist(pp[0], pp[-1])))
BADOK = {'track', 'pedestrian'}   # nevhodné cesty, po kterých smí jen nouzový výpočet objížděk (5c)
NODE, EDGES, BADE = {}, [], set()      # hrana: (uzel a, uzel b, cena, smí a->b, smí b->a); BADE = nevhodné
for o in osmium.FileProcessor(pbf).with_locations().with_filter(osmium.filter.EntityFilter(osmium.osm.WAY)).with_filter(osmium.filter.KeyFilter("highway")):
    t = o.tags; hw = t.get('highway'); inrel = o.id in RELW
    badw = not inrel and (hw not in DRIVE or bad_way(t))
    if badw and hw not in DRIVE and hw not in BADOK: continue
    if not inrel and hw == 'service' and t.get('service') in ('driveway', 'parking_aisle', 'drive-through') and not bus_ok(t): continue
    try: nodes = [(n.ref, n.lat, n.lon) for n in o.nodes]
    except osmium.InvalidLocationError: continue
    if not any((int(la // CELL), int(lo // CELL)) in want for _, la, lo in nodes): continue
    f = DRIVE.get(hw, 1.3) * (0.8 if bus_ok(t) or inrel else 1.0) * (3.0 if badw else 1.0)
    ow = t.get('oneway'); rb = t.get('junction') in ('roundabout', 'circular')
    if t.get('oneway:bus') == 'no' or t.get('oneway:psv') == 'no': ow = 'no'; rb = False
    fwd = ow in ('yes', 'true', '1') or rb; rev = ow == '-1'
    for n_, la, lo in nodes: NODE[n_] = (la, lo)
    for (a, la1, lo1), (b, la2, lo2) in zip(nodes, nodes[1:]):
        if a != b:
            if badw: BADE.add(len(EDGES))
            EDGES.append((a, b, dist((la1, lo1), (la2, lo2)) * f, not rev, not fwd))
ADJ, ADJB = {}, {}        # ADJB: hrany po nevhodných cestách (jen pro 5c)
for ei, (a, b, c, f_, r_) in enumerate(EDGES):
    A_ = ADJB if ei in BADE else ADJ
    if f_: A_.setdefault(a, []).append((b, c))
    if r_: A_.setdefault(b, []).append((a, c))
GS = 0.002
EG = {}                   # mřížka -> hrany (přichycení zastávky k nejbližší silnici, ne jen k uzlu)
for ei, (a, b, *_) in enumerate(EDGES):
    (la1, lo1), (la2, lo2) = NODE[a], NODE[b]
    for i in range(int(min(la1, la2) / GS), int(max(la1, la2) / GS) + 1):
        for j in range(int(min(lo1, lo2) / GS), int(max(lo1, lo2) / GS) + 1):
            EG.setdefault((i, j), []).append(ei)
log('silniční síť: uzlů', len(NODE), 'hran', len(EDGES))
def proj(q, A, B):
    ax, ay = (A[1] - q[1]) * KX, (A[0] - q[0]) * KY; dx, dy = (B[1] - A[1]) * KX, (B[0] - A[0]) * KY
    L2 = dx * dx + dy * dy; t = 0.0 if L2 == 0 else max(0.0, min(1.0, -(ax * dx + ay * dy) / L2))
    return math.hypot(ax + t * dx, ay + t * dy), t
def lerp(A, B, t): return (A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t)
def snap(q, r=60, bad=False):
    i, j = int(q[0] / GS), int(q[1] / GS); seen = set(); out = []
    for a in (i - 1, i, i + 1):
        for b in (j - 1, j, j + 1):
            for ei in EG.get((a, b), ()):
                if ei in seen or (not bad and ei in BADE): continue
                seen.add(ei); e = EDGES[ei]
                d, t = proj(q, NODE[e[0]], NODE[e[1]])
                if d <= r: out.append((d, t, ei))
    out.sort(); return out[:10]
import heapq
def route(a, b, limit, ban=None, bad=False):
    """ban = hrana (index), po které se nesmí jet ani na ni napojit (průjezd zastávkou bez otočení);
    bad = smí i po nevhodných cestách (dražších), jen pro nemožné objížďky"""
    S, T = [x for x in snap(a, bad=bad) if x[2] != ban], [x for x in snap(b, bad=bad) if x[2] != ban]
    bu = (EDGES[ban][0], EDGES[ban][1]) if ban is not None else None
    if not S or not T: return None
    best, prev, h = {}, {}, []
    # A*: odhad zbytku = vzdušná vzdálenost × nejnižší cena za metr (0,8 u silnic pro autobusy) – nepřecení
    def push(n_, c, p):
        if c < best.get(n_, 1e18): best[n_] = c; prev[n_] = p; heapq.heappush(h, (c + 0.8 * dist(NODE[n_], b), c, n_))
    for d, t, ei in S:
        x, y, c, f_, r_ = EDGES[ei]; P = lerp(NODE[x], NODE[y], t)
        if f_: push(y, d * 3 + (1 - t) * c, ('s', P))
        if r_: push(x, d * 3 + t * c, ('s', P))
    goal = {}
    for d, t, ei in T:
        x, y, c, f_, r_ = EDGES[ei]; P = lerp(NODE[x], NODE[y], t)
        if f_ and d * 3 + t * c < goal.get(x, (1e18,))[0]: goal[x] = (d * 3 + t * c, P)
        if r_ and d * 3 + (1 - t) * c < goal.get(y, (1e18,))[0]: goal[y] = (d * 3 + (1 - t) * c, P)
    found = None; fbest = 1e18; direct = None
    for ds, ts, es in S:                       # obě zastávky na téže hraně
        for dt, tt, et in T:
            if es != et: continue
            x, y, c, f_, r_ = EDGES[es]
            if (f_ and ts <= tt) or (r_ and ts >= tt):
                cc = ds * 3 + abs(tt - ts) * c + dt * 3
                if cc < fbest: fbest = cc; direct = [a, lerp(NODE[x], NODE[y], ts), lerp(NODE[x], NODE[y], tt), b]
    while h:
        f, c, u = heapq.heappop(h)
        if f >= fbest: break
        if c > best.get(u, 1e18) or c > limit: continue
        g = goal.get(u)
        if g and c + g[0] < fbest: fbest = c + g[0]; found = u; direct = None
        for v, w in (ADJ.get(u, []) + ADJB.get(u, []) if bad else ADJ.get(u, ())):
            if bu and (u, v) in (bu, bu[::-1]): continue
            push(v, c + w, u)
    if direct: return direct
    if found is None: return None
    path = []; u = found
    while not isinstance(u, tuple): path.append(NODE[u]); u = prev[u]
    return [a, u[1]] + path[::-1] + [goal[found][1], b]
from collections import Counter
FAIL, OKW = Counter(), Counter()
fixed = 0
for sid in bad:
    pp, users = SEGS[sid]
    Lold = sum(dist(pp[i], pp[i + 1]) for i in range(len(pp) - 1))
    r = route(pp[0], pp[-1], 3 * Lold + 2000)
    if DUMP: DUMPED.append({'sid': sid, 'why': BADW[sid], 'way': BADI[sid], 'tags': BTAG.get(BADI[sid]), 'old': pp, 'new': r, 'Lold': Lold, 'pids': [u[0] for u in users]})
    if not r: FAIL[('bez cesty' if snap(pp[0]) and snap(pp[-1]) else 'mimo síť', BADW[sid])] += 1; continue
    Lnew = sum(dist(r[i], r[i + 1]) for i in range(len(r) - 1))
    if Lnew > 1.8 * Lold + 400: FAIL[('dlouhá', BADW[sid])] += 1; continue
    OKW[BADW[sid]] += 1
    r = simplify(r, 2.0); fixed += 1
    for pid, k in users:
        PARTS[pid][1][k] = r; PARTS[pid][3] = True; PARTS[pid][4].discard(k)
    if DEBUG and fixed <= 40: print('   přepočteno', len(users), 'vzorů, %d m -> %d m' % (Lold, Lnew), pp[0], pp[-1])
log('přepočteno úseků', fixed, 'z', len(bad))
log('přepočteno podle důvodu', dict(OKW.most_common(12)))
log('nepřepočteno', dict(FAIL.most_common(16)))
if DUMP: json.dump(DUMPED, open(DUMP, 'w'))

# 5c) nemožné objížďky: přepočet po silnicích, pak i po nevhodných cestách, nakonec přímo
DF, DCACHE = Counter(), {}
for pid, k, mins, lim in DET:
    pp = PARTS[pid][1][k]
    if len(pp) < 2: continue
    L_, sd = plen(pp), dist(pp[0], pp[-1]); straight = lim < 0; lim = abs(lim)
    if straight and len(pp) != 2: DF['už není'] += 1; continue
    if not straight and not (L_ > 1.6 * sd + 300 and L_ / 1000 / (mins / 60) > lim): DF['už není'] += 1; continue
    key = (rk(*pp[0]), rk(*pp[-1]), round(L_))
    if key not in DCACHE:
        res = None
        for bad_ in (False, True):
            c = route(pp[0], pp[-1], 4 * sd + 3000, bad=bad_)
            if not c: continue
            Ln = plen(c)
            if straight and Ln < L_ + 5: res = 'rovná silnice'; break          # silnice tu opravdu vede rovně
            # objížďka: každá o pětinu kratší cesta je věrohodnější (i když ani ta se v jízdní době nestihne – minuty v JŘ
            # bývají zaokrouhlené); přímka: jen cesta, kterou lze v jízdní době ujet
            if (not straight and Ln < 0.8 * L_) or (straight and (Ln <= 1.6 * sd + 300 or Ln / 1000 / (mins / 60) <= lim * 1.25)):
                res = (simplify(c, 2.0), ('přímka ' if straight else '') + ('i po účelových cestách' if bad_ else 'po silnicích')); break
        if res is None and not straight and L_ > 3 * sd + 1000: res = ([pp[0], pp[-1]], 'přímo')
        DCACHE[key] = res
    res = DCACHE[key]
    if res == 'rovná silnice': DF[res] += 1; continue
    if res is None: DF['přímka zůstala' if straight else 'nepřepočteno'] += 1; continue
    PARTS[pid][1][k] = res[0]; PARTS[pid][3] = True; DF[res[1]] += 1
    if PSI[pid][2] in DEBUG: print('   objížďka', PSI[pid][2], pid, k, '%d m -> %d m (vzdušně %d m, %g min)' % (L_, plen(res[0]), sd, mins), res[1])
log('nemožné objížďky a přímky přepočteny', dict(DF))

# háčky u zastávek: projet zastávkou bez otočení (přes hranu silnice u zastávky jedním ze směrů)
def via_stop(p0, q, p1, limit, cands=None, good=None):
    """nejkratší cesta p0 -> hrana u zastávky -> p1; good(P, ju, jv) vybírá jen vyhovující (bez háčku)"""
    out = []
    for d, t, ei in (cands if cands is not None else snap(q, 40)[:4]):
        x, y, c, f_, r_ = EDGES[ei]
        for (u, v, ok) in ((x, y, f_), (y, x, r_)):
            if not ok: continue
            a = route(p0, NODE[u], limit, ei); b = route(NODE[v], p1, limit, ei)
            if not a or not b: continue
            P = a[:-1] + [NODE[u], NODE[v]] + b[1:]
            L_ = sum(dist(P[i], P[i + 1]) for i in range(len(P) - 1))
            out.append((L_, P, len(a) - 1, len(a)))
    out.sort(key=lambda x: x[0])
    if good:
        for o in out:
            if good(*o[1:]): return o
        return out[0] if out else None
    return out[0] if out else None
def rt(A, B): return retrace_len(A, cumd(A), B, cumd(B)) if len(A) >= 2 and len(B) >= 2 else 0.0
def hook_ok(nA, nB, parts, k):
    """bez háčku u zastávky, bez otočky uvnitř a bez nového (horšího) háčku u předchozí / další zastávky"""
    if rt(nA, nB) >= 30: return 'slepá ulice'
    if cut_inner(nA)[1] or cut_inner(nB)[1]: return 'otočka jinde'
    if k >= 2 and rt(parts[k - 2], nA) >= max(30, rt(parts[k - 2], parts[k - 1]) + 10): return 'háček vedle'
    if k + 1 < len(parts) and rt(nB, parts[k + 1]) >= max(30, rt(parts[k], parts[k + 1]) + 10): return 'háček vedle'
    return None
def split_at_stop(P, ju, jv, q):
    U, V = P[ju], P[jv]; dq, tq = proj(q, U, V); S = lerp(U, V, tq)       # bod zastávky = průmět na hranu u -> v
    return P[:ju + 1] + [S], [S] + P[jv:]
hk = 0; hw = 0; hc = 0; HF = Counter(); EXTRA = []
for pid, k, r in HOOKS:
    parts = PARTS[pid][1]; A, B = parts[k - 1], parts[k]; cA, cB = cumd(A), cumd(B)
    r = retrace_len(A, cA, B, cB)          # úseky mohl mezitím změnit přepočet výše
    if r < 30: HF['už není'] += 1; continue
    q = A[-1]; why = None
    # a) kousek před a za zastávkou: vůz zastávkou projede a objede blok
    back = min(cA[-1], r + 40); fwd = min(cB[-1], r + 40)
    p0, i0 = at_d(A, cA, cA[-1] - back); p1, i1 = at_d(B, cB, fwd)
    def good_a(P, ju, jv):
        hA, hB = split_at_stop(P, ju, jv, q)
        return not hook_ok(simplify(A[:i0 + 1] + hA, 2.0), simplify(hB + B[i1 + 1:], 2.0), parts, k)
    res = via_stop(p0, q, p1, 4 * (back + fwd) + 3000, None, good_a)
    if not res: why = 'bez cesty'
    elif res[0] > back + fwd + min(600.0, max(150.0, r)): why = 'dlouhá'      # objet blok smí, dlouhá smyčka ne (vůz se tam asi opravdu otáčí)
    else:
        hA, hB = split_at_stop(res[1], res[2], res[3], q)
        nA = simplify(A[:i0 + 1] + hA, 2.0); nB = simplify(hB + B[i1 + 1:], 2.0)
        why = hook_ok(nA, nB, parts, k)
    if why:
        # b) celý úsek od předchozí po další zastávku jinudy (např. linka k zastávce přijede z druhé strany),
        #    jen když není delší než dosavadní trasa s háčkem
        old = cA[-1] + cB[-1]
        good = lambda P, ju, jv: not hook_ok(*[simplify(x, 2.0) for x in split_at_stop(P, ju, jv, q)], parts, k)
        res = via_stop(A[0], q, B[-1], 1.25 * old + 600, None, good)
        if PSI[pid][2] in DEBUG: print('     a) %s, b) celý úsek' % why, res and '%d m' % res[0], 'stará %d m' % old, 'hrany u zastávky', [(round(d), EDGES[ei][3], EDGES[ei][4]) for d, t, ei in snap(q, 40)[:4]])
        if res and res[0] <= 1.1 * old + 150:
            hA, hB = split_at_stop(res[1], res[2], res[3], q)
            nA = simplify(hA, 2.0); nB = simplify(hB, 2.0)
            w2 = hook_ok(nA, nB, parts, k)
            if not w2: why = None; hw += 1
    if why and r >= 80:
        # c) zastávka má souřadnici mimo průjezdnou silnici (např. uprostřed pěší zóny) – trasa vede nejbližší
        #    průjezdnou cestou kolem ní; jen když jde kolem blízko (do 45 % délky háčku, nejvýš 200 m) a není delší
        old = cA[-1] + cB[-1]; lim = min(200.0, 0.45 * r)
        # nejdřív přes další ulice u zastávky (do lim) – projet jimi bez otočení
        far = [x for x in snap(q, lim) if x[0] > 40][:6]
        good = lambda P, ju, jv: not hook_ok(*[simplify(x, 2.0) for x in split_at_stop(P, ju, jv, q)], parts, k)
        res = via_stop(A[0], q, B[-1], 1.25 * old + 600, far, good) if far else None
        if PSI[pid][2] in DEBUG: print('     c) ulice do %d m:' % lim, len(far), res and '%d m' % res[0])
        if res and res[0] <= 1.1 * old + 150:
            hA, hB = split_at_stop(res[1], res[2], res[3], q)
            nA = simplify(hA, 2.0); nB = simplify(hB, 2.0)
            w3 = hook_ok(nA, nB, parts, k) if len(nA) >= 2 and len(nB) >= 2 else 'krátké'
            if PSI[pid][2] in DEBUG: print('     c) ulice:', w3 or 'ok', 'háček %d m' % retrace_len(nA, cumd(nA), nB, cumd(nB)))
            if not w3: why = None; hc += 1
    if why and r >= 80:
        P = route(A[0], B[-1], 1.25 * old + 600)
        if PSI[pid][2] in DEBUG: print('     c) cesta', P and '%d m' % plen(P), 'stará %d m' % old)
        if P and len(P) >= 2:
            j, (dq, tq) = min(((i, proj(q, P[i], P[i + 1])) for i in range(len(P) - 1)), key=lambda x: x[1][0])
            if PSI[pid][2] in DEBUG: print('     c) zastávka od cesty %d m' % dq)
            if dq <= lim and plen(P) <= 1.1 * old + 150:
                S = lerp(P[j], P[j + 1], tq)
                nA = simplify(P[:j + 1] + [S], 2.0); nB = simplify([S] + P[j + 1:], 2.0)
                if len(nA) >= 2 and len(nB) >= 2 and not hook_ok(nA, nB, parts, k): why = None; hc += 1
    if PSI[pid][2] in DEBUG: print('   háček', PSI[pid][2], pid, 'zastávka', k, '%d m' % r, why or 'opraveno', 'úseky %d+%d m' % (cA[-1], cB[-1]), 'zastávka', q)
    if why: HF[why] += 1; continue
    EXTRA.append(plen(nA) + plen(nB) - cA[-1] - cB[-1])
    parts[k - 1], parts[k] = nA, nB
    PARTS[pid][3] = True; hk += 1
log('z toho celým úsekem', hw, '; kolem zastávky mimo silnici', hc)
if EXTRA: EXTRA.sort(); log('změna délky po opravě háčku (m): medián %d, 90 %% %d, max %d' % (EXTRA[len(EXTRA) // 2], EXTRA[int(len(EXTRA) * .9)], EXTRA[-1]))
log('háčky u zastávek přepočteny', hk, 'z', len(HOOKS), dict(HF))

if ONLY:
    json.dump({pid: PARTS[pid][1] for pid in PARTS}, open(os.path.join(data, 'only_parts.json'), 'w'))
    log('ladění: úseky uloženy do only_parts.json, shp beze změny'); sys.exit(0)
# ---------------- 6) uložení ----------------
changed = set(); n = 0
for pid, (t, parts, rid, ch, relk) in PARTS.items():
    if not ch: continue
    pts = [tuple(parts[0][0])]; sx = [0]
    for s_ in parts:
        for q in s_[1:]:
            q = tuple(q)
            if dist(q, pts[-1]) > 0.3: pts.append(q)
        sx.append(len(pts) - 1)
    tiles[t][str(pid)] = [encode(pts), sx] + ([rid] if rid else [])
    changed.add(t); n += 1
for t in sorted(changed):
    json.dump(tiles[t], open(os.path.join(data, 'shp', '%d.json' % t), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
log('změněno vzorů', n, 'dlaždic', len(changed))
