#!/usr/bin/env python3
"""Seznam souborů pro offline režim (data/offline.json).

Základ = jízdní řády celé ČR (odjezdy a hledání spojení bez sítě): core, geo, stops, cz, nv, trolej, mista/cz.
Oblast (okres) = adresy s čísly domů a místní rejstřík míst (našeptávač adres a institucí bez sítě).
Aplikace si podle tohoto seznamu stáhne vybrané oblasti do mezipaměti (Cache Storage), service worker
je pak bez připojení vrací místo sítě.
  python3 pipeline/offline.py data
"""
import json, os, sys

D = sys.argv[1] if len(sys.argv) > 1 else 'data'
sz = lambda p: os.path.getsize(os.path.join(D, p))
BASE = ['core.json', 'geo.json', 'stops.json', 'cz.json', 'nv.json', 'nastupiste.json', 'trolej.json', 'mista/cz.json']
core = json.load(open(os.path.join(D, 'core.json'), encoding='utf-8'))
ok = {}
for o in core['okresy']:
    i = o['id']; fs = []
    ad = os.path.join(D, 'adresy', str(i))
    if os.path.isdir(ad): fs += ['adresy/%d/%s' % (i, f) for f in sorted(os.listdir(ad)) if f.endswith('.json')]
    if os.path.exists(os.path.join(D, 'mista', '%d.json' % i)): fs.append('mista/%d.json' % i)
    ok[str(i)] = {'f': fs, 's': sum(sz(f) for f in fs)}
out = {'v': 1, 'built': core.get('built'), 'd0': core['d0'], 'nd': core['nd'],
       'base': [{'p': p, 's': sz(p)} for p in BASE if os.path.exists(os.path.join(D, p))], 'ok': ok}
with open(os.path.join(D, 'offline.json'), 'w', encoding='utf-8') as f:
    json.dump(out, f, separators=(',', ':'), ensure_ascii=False)
print('offline.json: základ %.1f MB, oblastí %d' % (sum(b['s'] for b in out['base']) / 1e6, len(ok)))
