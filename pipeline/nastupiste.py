#!/usr/bin/env python3
"""Pravidelná nástupiště vlaků (jízdní řád 2027) -> data/nastupiste.json

Zdroj: celostátní jízdní řády vlaků CZPTT ve formátu GTFS od projektu Oběhy (CC0). Nástupiště a kolej jsou v id
zastávky „…:board:<nástupiště>:<kolej>“ tak, jak je ukazují nádražní tabule („-“ = tabule údaj neukazuje).
Provozní čísla kolejí (…:platform:<kolej>) cestující na tabuli nevidí, proto se vynechávají.
Stanice se párují podle čísla SR70 (relations v GTFS CIS JŘ) a polohy se stanicemi v cz.json.

  python3 pipeline/nastupiste.py <cz-czptt-gtfs.zip> <adresář nebo zip GTFS CIS JŘ> <adresář s cz.json>

Výstup: {"v":1,"src":"…","s":{"<id stanice>":{"<nástupiště>/<kolej>":"<čísla vlaků oddělená mezerou>"}},
         "r":{"<SR70>":<id stanice>},                       (pro živá nástupiště z workeru)
         "t":{"<číslo vlaku>":"<id tras PA oddělená mezerou>"}}"""
import csv, io, json, os, sys, zipfile
from collections import defaultdict
from urllib.parse import unquote


def rows(src, name):
    f = open(os.path.join(src, name), 'rb') if os.path.isdir(src) else zipfile.ZipFile(src).open(name)
    return csv.DictReader(io.TextIOWrapper(f, 'utf-8-sig'))


def main(czptt, cis, data):
    path = os.path.join(data, 'cz.json')
    ours = {(s[1], round(s[2], 4), round(s[3], 4)): s[0] for s in json.load(open(path, encoding='utf-8'))['st']}
    st = {}   # SR70 (5 číslic) -> id stanice
    for s in rows(cis, 'stops.txt'):
        if s['parent_station'] or not s['stop_lat']:
            continue
        plc = [r[6:] for r in (s.get('relations') or '').split('|') if r.startswith('PLC:CZ')]
        i = ours.get((s['stop_name'], round(float(s['stop_lat']), 4), round(float(s['stop_lon']), 4)))
        if plc and i is not None:
            st[plc[0]] = i
    num = {t['trip_id']: t['trip_short_name'].split(' ')[-1] for t in rows(czptt, 'trips.txt')}
    pa = defaultdict(set)   # trasa PA (KADR061999:01) -> čísla vlaku; živá data znají jen trasu
    for t, n in num.items():
        m = unquote(t.split(':')[2]).split(':')   # Pa:0054:--KADR061999:01:2027
        pa[m[2].lstrip('-') + ':' + m[3]].add(n)
    got = defaultdict(set)   # (stanice, číslo vlaku) -> nástupiště/kolej
    for x in rows(czptt, 'stop_times.txt'):
        m = x['stop_id'].split(':')   # czptt:stop:CZ:<SR70>:board:<nástupiště>:<kolej>
        if len(m) == 7 and m[2] == 'CZ' and m[4] == 'board' and m[3] in st:
            got[st[m[3]], num[x['trip_id']]].add((m[5] if m[5] != '-' else '') + '/' + (m[6] if m[6] != '-' else ''))
    out, skip = defaultdict(lambda: defaultdict(list)), 0
    for (s, n), v in got.items():
        if len(v) > 1:   # v různé dny různá nástupiště: společná část, jinak raději nic
            pl = {a.split('/')[0] for a in v}
            v = {pl.pop() + '/'} if len(pl) == 1 and '' not in pl else set()
        if v:
            out[s][v.pop()].append(n)
        else:
            skip += 1
    res = {'v': 1, 'src': 'Oběhy (CZPTT), CC0', 's': {str(s): {k: ' '.join(sorted(a, key=lambda n: (len(n), n))) for k, a in sorted(d.items())} for s, d in sorted(out.items())}}
    tr = defaultdict(list)
    for p, n in sorted(pa.items()):
        if len(n) == 1:
            tr[min(n)].append(p)
    res['r'] = st
    res['t'] = {n: ' '.join(v) for n, v in sorted(tr.items(), key=lambda a: (len(a[0]), a[0]))}
    if len(res['s']) < 100:
        raise SystemExit('nastupiste: jen %d stanic – ponechávám předchozí soubor' % len(res['s']))
    f = os.path.join(data, 'nastupiste.json')
    json.dump(res, open(f, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print('nastupiste.json %.2f MB, %d stanic (spárováno %d), %d zastavení, nejednoznačných %d' % (os.path.getsize(f) / 1e6, len(res['s']), len(st), len(got) - skip, skip))


if __name__ == '__main__':
    main(*sys.argv[1:4])
