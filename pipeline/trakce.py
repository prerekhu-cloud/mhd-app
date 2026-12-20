"""Trakční vedení z OSM (pbf ČR) pro 3D mapu → data/trakce.json:
   tram – tramvajové tratě (nad nimi trolej, na kterou sahá pantograf tramvaje),
   el   – elektrizované železniční tratě (railway=rail + electrified=contact_line/yes, bez vleček a kolejišť).
   Vlak na trati bez trolejového vedení je v 3D mapě motorový (bez pantografu).
   Trolejbusové vedení je zvlášť v data/trolej.json (pipeline/trolej.py).
Použití: python3 trakce.py cz.osm.pbf ../data/trakce.json"""
import sys, json, math
import osmium

def enc(pts):
    out, pa, pb = [], 0, 0
    def e(v):
        v = ~(v << 1) if v < 0 else v << 1
        s = ''
        while v >= 32:
            s += chr((32 | (v & 31)) + 63); v >>= 5
        return s + chr(v + 63)
    for la, lo in pts:
        a, b = round(la * 1e5), round(lo * 1e5)
        out.append(e(a - pa) + e(b - pb)); pa, pb = a, b
    return ''.join(out)

def simplify(pts, tol):
    """Douglas–Peucker v metrech (lokální rovina)"""
    if len(pts) < 3: return pts
    lat0 = pts[0][0]; kx = math.cos(math.radians(lat0)) * 111320; ky = 110540
    P = [((p[1]) * kx, (p[0]) * ky) for p in pts]
    keep = [False] * len(pts); keep[0] = keep[-1] = True
    st = [(0, len(pts) - 1)]
    while st:
        a, b = st.pop(); ax, ay = P[a]; bx, by = P[b]; dx, dy = bx - ax, by - ay; L = math.hypot(dx, dy) or 1e-9
        best, bi = -1, -1
        for i in range(a + 1, b):
            d = abs((P[i][0] - ax) * dy - (P[i][1] - ay) * dx) / L
            if d > best: best, bi = d, i
        if best > tol: keep[bi] = True; st.append((a, bi)); st.append((bi, b))
    return [p for p, k in zip(pts, keep) if k]

class H(osmium.SimpleHandler):
    def __init__(self):
        super().__init__(); self.tram = []; self.el = []
    def way(self, w):
        t = w.tags; r = t.get('railway')
        if r not in ('tram', 'rail'): return
        if r == 'rail':
            if t.get('electrified') not in ('contact_line', 'yes'): return
            if t.get('service') in ('yard', 'siding', 'spur', 'crossover') or t.get('usage') in ('industrial', 'military', 'test'): return
        elif t.get('service') in ('yard',) : return
        try: pts = [(n.lat, n.lon) for n in w.nodes if n.location.valid()]
        except Exception: return
        if len(pts) >= 2: (self.tram if r == 'tram' else self.el).append(pts)

h = H(); h.apply_file(sys.argv[1], locations=True)
def km(L): return sum(math.hypot((c - a) * 111.32, (d - b) * 111.32 * math.cos(math.radians(a))) for (a, b), (c, d) in zip(L, L[1:]))
tram = [simplify(L, 1.5) for L in h.tram]; el = [simplify(L, 4) for L in h.el]
json.dump({'v': 1, 'src': 'OpenStreetMap (railway=tram, electrified)', 'tram': [enc(L) for L in tram], 'el': [enc(L) for L in el]}, open(sys.argv[2], 'w'), separators=(',', ':'))
print('tram', len(tram), round(sum(km(L) for L in tram)), 'km; el', len(el), round(sum(km(L) for L in el)), 'km')
