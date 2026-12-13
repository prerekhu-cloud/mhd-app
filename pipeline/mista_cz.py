#!/usr/bin/env python3
"""Celostátní rejstřík významných míst pro našeptávač: z data/mista/<okres>.json vybere nemocnice, univerzity, muzea,
divadla, zoo, hrady, stadiony, obchodní centra, úřady… a uloží je do jednoho souboru mista/cz.json.

Okresní soubory se načítají jen pro okolí (a pro obec napsanou v dotazu); „Národní muzeum“ nebo „Fakultní nemocnice
Motol“ se tak najde hned i z druhého konce republiky.

Výstup data/mista/cz.json – stejný tvar jako okresní soubory, místa mají navíc okres:
  {"v": 1, "o": [obce], "k": [druhy], "p": [[název, druh, lat*1e5, lon*1e5, obec, "", jiné názvy, okres], …], "u": []}

  python3 pipeline/mista_cz.py <adresář s okresními soubory (data/mista)>
"""
import glob, json, os, re, sys

KEEP = {
    'amenity:university', 'building:university',
    'amenity:hospital', 'building:hospital', 'healthcare:hospital',
    'tourism:museum', 'tourism:gallery', 'tourism:zoo', 'tourism:aquarium', 'tourism:theme_park', 'tourism:attraction',
    'amenity:theatre', 'amenity:concert_hall',
    'amenity:exhibition_centre', 'amenity:conference_centre', 'amenity:courthouse',
    'office:government', 'building:government',
    'historic:castle', 'historic:manor', 'historic:fort', 'historic:monastery',
    'leisure:stadium', 'leisure:water_park',
    'shop:mall', 'shop:department_store', 'aeroway:aerodrome', 'building:train_station',
}

src = sys.argv[1]
O, K, P = {}, {}, []
def idx(d, x):
    if x not in d: d[x] = len(d)
    return d[x]
for f in sorted(glob.glob(os.path.join(src, '*.json'))):
    m = re.fullmatch(r'(\d+)\.json', os.path.basename(f))
    if not m: continue          # cz.json, -1.json (mimo okresy)
    ok = int(m.group(1)); j = json.load(open(f, encoding='utf-8'))
    for r in j['p']:
        kd = j['k'][r[1]]
        if kd not in KEEP: continue
        # bez adresy (u vzdálených míst stačí obec), menší soubor
        P.append([r[0], idx(K, kd), r[2], r[3], idx(O, j['o'][r[4]] if r[4] < len(j['o']) else ''), '', r[6] if len(r) > 6 else '', ok])
P.sort(key=lambda r: r[0].lower())
s = json.dumps({'v': 1, 'o': list(O), 'k': list(K), 'p': P, 'u': []}, ensure_ascii=False, separators=(',', ':'))
open(os.path.join(src, 'cz.json'), 'w', encoding='utf-8').write(s)
print('celostátní rejstřík: míst', len(P), '%.0f kB' % (len(s.encode()) / 1e3))
