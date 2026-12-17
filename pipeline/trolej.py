"""Trolejové vedení z OSM (pbf ČR): silnice s trolley_wire=yes (i :forward/:backward) → data/trolej.json.
   V 3D mapě má trolejbus pod trolejí sběrače nahoře, jinde (jízda na baterie) dole.
Použití: python3 trolej.py cz.osm.pbf ../data/trolej.json"""
import sys, json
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

class H(osmium.SimpleHandler):
    def __init__(self):
        super().__init__(); self.lines = []
    def way(self, w):
        t = w.tags
        if not any(t.get(k) in ('yes', 'both') for k in ('trolley_wire', 'trolley_wire:forward', 'trolley_wire:backward', 'trolley_wire:both_ways')): return
        try: pts = [(n.lat, n.lon) for n in w.nodes if n.location.valid()]
        except Exception: return
        if len(pts) >= 2: self.lines.append(pts)

h = H(); h.apply_file(sys.argv[1], locations=True)
km = 0
import math
for L in h.lines:
    for (a, b), (c, d) in zip(L, L[1:]): km += math.hypot((c - a) * 111.32, (d - b) * 111.32 * math.cos(math.radians(a)))
json.dump({'v': 1, 'src': 'OpenStreetMap (trolley_wire)', 'l': [enc(L) for L in h.lines]}, open(sys.argv[2], 'w'), separators=(',', ':'))
print(len(h.lines), 'úseků', round(km), 'km')
