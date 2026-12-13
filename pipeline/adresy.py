#!/usr/bin/env python3
"""Místní rejstřík adres s čísly domů pro našeptávač: adresní místa z OpenStreetMap (v ČR import RÚIAN) po okresech.

„Krnovská 10“ nebo „Otice 123“ tak aplikace najde hned a i bez internetu (Photon se ptá jen jako záloha).
Okres a obec podle addr:city, jinak podle nejbližších zastávek (jako mista.py).

Výstup data/adresy/<okres>/<písmeno>.json – písmeno = první znak ulice (bez diakritiky; obce bez ulic podle
názvu obce, čísla „_“), aby se načetla jen malá část:
  {"v": 1, "o": [obce],
   "s": [[ulice, obec, lat*1e5, lon*1e5, [[číslo, dlat, dlon], …]], …]}
číslo = "čp/čo" nebo "čp" (č. ev. jako "ev.12"); dlat/dlon = posun od prvního bodu ulice v 1e-5°.

  python3 pipeline/adresy.py <cz.osm.pbf> <adresář se stops.json> <výstupní adresář (data/adresy)>
"""
import collections, json, math, os, re, shutil, sys, time, unicodedata
import osmium

pbf, data, out = sys.argv[1], sys.argv[2], sys.argv[3]
t0 = time.time()
def log(*a): print('[%6.1fs]' % (time.time() - t0), *a, flush=True)
def fold(s):
    s = unicodedata.normalize('NFKD', s or '').encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z0-9]+', ' ', s).strip()

# ---------- okres a obec podle nejbližších zastávek (jako mista.py) ----------
RAIL = re.compile(r'(zast[áa]vka|n[áa]dra[žz][íi]|hl\.\s?n\.|\bžst\.?|\bzast\.|\bodb\.|seřaďovací)', re.I)
ST = []
for s in json.load(open(os.path.join(data, 'stops.json'), encoding='utf-8'))['st']:
    g, name, lat, lon, ok = s[0], s[1], s[2], s[3], s[4]
    town = re.sub(r'\s*\[[^\]]*\]', '', name.split(',')[0]).strip() if ',' in name else ''
    if RAIL.search(name) and ',' not in name: town = ''
    ST.append((lat, lon, ok, town))
G = 0.02
GRID = collections.defaultdict(list)
for i, (la, lo, ok, tw) in enumerate(ST): GRID[(int(la / G), int(lo / G))].append(i)
KX, KY = 111320 * math.cos(math.radians(49.8)), 110574
def where(la, lo, maxd=6000):
    i, j = int(la / G), int(lo / G); c = []
    for a in (i - 2, i - 1, i, i + 1, i + 2):
        for b in (j - 2, j - 1, j, j + 1, j + 2):
            for k in GRID.get((a, b), ()):
                s = ST[k]; d = math.hypot((s[0] - la) * KY, (s[1] - lo) * KX)
                if d <= maxd: c.append((d, k))
    if not c: return None, ''
    c.sort(); ns = [ST[k] for d, k in c[:5]]
    votes = collections.Counter()
    for r, s in enumerate(ns):
        if s[3]: votes[s[3]] += 1.0 / (1 + r)
    return ns[0][2], (votes.most_common(1)[0][0] if votes else '')

# ---------- adresní místa ----------
A = {}      # (ulice, číslo, obec) -> (lat, lon)
def num(t):
    cp = (t.get('addr:conscriptionnumber') or '').strip(); co = (t.get('addr:streetnumber') or '').strip()
    hn = (t.get('addr:housenumber') or '').strip()
    pv = (t.get('addr:provisionalnumber') or '').strip()
    if cp and co: return cp + '/' + co
    if cp: return cp
    if hn: return hn.replace(' ', '')
    if co: return co
    if pv: return 'ev.' + pv
    return ''
def take(t, la, lo):
    n = num(t)
    if not n or len(n) > 14: return
    st = (t.get('addr:street') or t.get('addr:place') or '').strip()
    city = (t.get('addr:city') or '').strip()
    if not st: st = city
    if not st: return
    A.setdefault((st, n, city), (la, lo))
KEYS = ('addr:housenumber', 'addr:conscriptionnumber', 'addr:streetnumber', 'addr:provisionalnumber')
nn = nw = 0
for o in osmium.FileProcessor(pbf).with_locations().with_filter(osmium.filter.KeyFilter(*KEYS)):
    if o.is_node(): take(o.tags, o.location.lat, o.location.lon); nn += 1
    elif o.is_way():
        try: pts = [(n.lat, n.lon) for n in o.nodes]
        except osmium.InvalidLocationError: continue
        if len(pts) > 1 and pts[0] == pts[-1]: pts = pts[:-1]
        if not pts: continue
        take(o.tags, sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts)); nw += 1
log('adresních bodů (uzly %d, budovy %d)' % (nn, nw), 'adres', len(A))

# ---------- po okresech a písmenech ----------
OUT = collections.defaultdict(lambda: collections.defaultdict(lambda: {'o': {}, 's': {}}))
skip = 0
for (st, n, city), (la, lo) in A.items():
    ok, tw = where(la, lo)
    if ok is None or ok < 0: skip += 1; continue
    town = city or tw
    f = fold(st); ch = f[0] if f and 'a' <= f[0] <= 'z' else '_'
    o = OUT[ok][ch]
    ti = o['o'].setdefault(town, len(o['o']))
    o['s'].setdefault((st, ti), []).append((n, la, lo))
log('mimo okresy (daleko od zastávek)', skip)
def nkey(n):
    m = re.match(r'(?:ev\.)?(\d+)', n)
    return (n.startswith('ev.'), int(m.group(1)) if m else 0, n)
if os.path.isdir(out): shutil.rmtree(out)
tot = nf = 0
for ok, sh in OUT.items():
    os.makedirs(os.path.join(out, str(ok)), exist_ok=True)
    for ch, o in sh.items():
        S = []
        for (st, ti), pts in sorted(o['s'].items(), key=lambda x: fold(x[0][0])):
            pts.sort(key=lambda p: nkey(p[0]))
            la0, lo0 = round(pts[0][1] * 1e5), round(pts[0][2] * 1e5)
            S.append([st, ti, la0, lo0, [[n, round(la * 1e5) - la0, round(lo * 1e5) - lo0] for n, la, lo in pts]])
        s = json.dumps({'v': 1, 'o': list(o['o']), 's': S}, ensure_ascii=False, separators=(',', ':'))
        open(os.path.join(out, str(ok), ch + '.json'), 'w', encoding='utf-8').write(s); tot += len(s.encode()); nf += 1
log('okresů', len(OUT), 'souborů', nf, 'celkem %.1f MB' % (tot / 1e6))
