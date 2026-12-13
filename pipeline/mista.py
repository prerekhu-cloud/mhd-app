#!/usr/bin/env python3
"""Místní rejstřík míst pro našeptávač (jako MHD41_SEARCH v OpavaGO): instituce a ulice z OpenStreetMap po okresech.

Hledání adres přes internet (Photon) je pomalé a někdy nejde; školy, úřady, nemocnice, obchody, parky a ulice
v okolí proto aplikace najde hned ve vlastních datech. Čísla domů dál dohledává Photon.

Výstup data/mista/<okres>.json:
  {"v": 1, "o": [obce], "k": [druhy "klíč:hodnota"],
   "p": [[název, druh, lat*1e5, lon*1e5, obec, "ulice číslo"], …],      instituce a místa
   "u": [[název ulice, obec, lat*1e5, lon*1e5], …]}                      ulice (bod přímo na ulici)
Obec a okres se berou podle nejbližších zastávek (obec = první část názvu zastávky, „Opava, Kateřinky, škola“ → Opava).

  python3 pipeline/mista.py <cz.osm.pbf> <adresář s stops.json> <výstupní adresář (data/mista)>
"""
import collections, json, math, os, re, sys, time, unicodedata
import osmium

pbf, data, out = sys.argv[1], sys.argv[2], sys.argv[3]
t0 = time.time()
def log(*a): print('[%6.1fs]' % (time.time() - t0), *a, flush=True)
def fold(s):
    s = unicodedata.normalize('NFKD', s or '').encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z0-9]+', ' ', s).strip()

# ---------- zastávky: obec a okres podle nejbližších ----------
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
def near(la, lo, n=5, maxd=3000):
    i, j = int(la / G), int(lo / G); c = []
    for a in (i - 1, i, i + 1):
        for b in (j - 1, j, j + 1):
            for k in GRID.get((a, b), ()):
                s = ST[k]; d = math.hypot((s[0] - la) * KY, (s[1] - lo) * KX)
                if d <= maxd: c.append((d, k))
    c.sort(); return [ST[k] for d, k in c[:n]]
def where(la, lo):
    """(okres, obec) podle nejbližších zastávek; obec hlasováním (bližší váží víc)"""
    ns = near(la, lo)
    if not ns: return None, ''
    votes = collections.Counter()
    for r, s in enumerate(ns):
        if s[3]: votes[s[3]] += 1.0 / (1 + r)
    return ns[0][2], (votes.most_common(1)[0][0] if votes else '')

# ---------- co se hledá ----------
POI = {
    'amenity': {'university', 'college', 'school', 'kindergarten', 'townhall', 'courthouse', 'hospital', 'clinic', 'pharmacy',
                'library', 'theatre', 'arts_centre', 'cinema', 'police', 'post_office', 'place_of_worship', 'marketplace',
                'community_centre', 'social_facility', 'nursing_home', 'fire_station', 'grave_yard', 'dormitory', 'concert_hall',
                'exhibition_centre', 'conference_centre', 'events_venue', 'swimming_pool', 'driving_school', 'music_school'},
    'office': {'government', 'employment_agency'},
    'tourism': {'museum', 'gallery', 'attraction', 'zoo', 'hotel', 'hostel', 'guest_house', 'motel', 'camp_site', 'theme_park', 'aquarium'},
    'leisure': {'park', 'sports_centre', 'stadium', 'swimming_pool', 'water_park', 'ice_rink', 'garden', 'golf_course', 'sports_hall'},
    'shop': {'supermarket', 'mall', 'department_store', 'doityourself', 'hardware', 'garden_centre', 'furniture', 'electronics', 'wholesale'},
    'historic': {'castle', 'manor', 'monastery', 'ruins', 'fort', 'church'},
    'landuse': {'cemetery'},
    'healthcare': {'hospital', 'clinic', 'centre', 'rehabilitation'},
    'building': {'school', 'university', 'hospital', 'college', 'dormitory', 'church', 'cathedral', 'civic', 'government', 'public', 'train_station'},
    'aeroway': {'aerodrome'},
}
PKEYS = list(POI)
STREET = {'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street', 'pedestrian', 'service', 'road', 'trunk'}
def poi_kind(t):
    for k in PKEYS:
        v = t.get(k)
        if v in POI[k]: return k + ':' + v
    return None
def addr(t):
    st = t.get('addr:street') or t.get('addr:place') or ''
    no = t.get('addr:streetnumber') or ''
    cp = t.get('addr:conscriptionnumber') or ''
    hn = t.get('addr:housenumber') or (cp + ('/' + no if cp and no else '') if cp else no)
    return (st + ' ' + hn).strip() if st else ''

P = []          # (název, druh, lat, lon, adresa)
SW = collections.defaultdict(list)   # (fold název, název) -> body ulic [(lat, lon)]
def take_poi(t, la, lo):
    kd = poi_kind(t)
    nm = (t.get('name') or '').strip()
    if not kd or not nm or len(nm) < 3: return
    alt = []      # jiné názvy (starý, zkrácený, úřední) – hledá se i podle nich
    for k in ('alt_name', 'old_name', 'short_name', 'official_name', 'loc_name'):
        for v in (t.get(k) or '').split(';'):
            v = v.strip()
            if len(v) >= 3 and v != nm and v not in alt: alt.append(v)
    P.append((nm, kd, la, lo, addr(t), ';'.join(alt[:3])))

keys = set(PKEYS) | {'highway', 'place'}
fp = osmium.FileProcessor(pbf).with_locations().with_filter(osmium.filter.KeyFilter(*keys))
n_w = 0
for o in fp:
    t = o.tags
    if o.is_node():
        take_poi(t, o.location.lat, o.location.lon)
        if t.get('place') == 'square' and t.get('name'): SW[t['name'].strip()].append((o.location.lat, o.location.lon))
    elif o.is_way():
        try: pts = [(n.lat, n.lon) for n in o.nodes]
        except osmium.InvalidLocationError: continue
        if not pts: continue
        hw = t.get('highway'); nm = (t.get('name') or '').strip()
        if hw in STREET and nm and not (hw == 'service' and t.get('service') in ('driveway', 'parking_aisle')):
            SW[nm].extend(pts[::max(1, len(pts) // 12)] + [pts[-1]]); n_w += 1
        if poi_kind(t) and t.get('name'):
            la = sum(p[0] for p in pts) / len(pts); lo = sum(p[1] for p in pts) / len(pts)
            take_poi(t, la, lo)
log('instituce (uzly a cesty)', len(P), 'ulic (cest)', n_w)
# velké areály jako multipolygony (univerzity, nemocnice, parky, hřbitovy…)
fa = osmium.FileProcessor(pbf).with_areas(osmium.filter.KeyFilter(*PKEYS)).with_filter(osmium.filter.EntityFilter(osmium.osm.AREA))
na = 0
for a in fa:
    if a.from_way(): continue
    t = a.tags
    if not poi_kind(t) or not t.get('name'): continue
    pts = [(n.lat, n.lon) for r in a.outer_rings() for n in r]
    if not pts: continue
    take_poi(t, sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts)); na += 1
log('multipolygony', na)

# ---------- po okresech ----------
OUT = collections.defaultdict(lambda: {'p': [], 'u': [], 'o': {}, 'k': {}})
def idx(d, x):
    if x not in d: d[x] = len(d)
    return d[x]
seen = set()
for nm, kd, la, lo, ad, alt in P:
    key = (fold(nm), round(la * 500), round(lo * 330))     # stejné místo jako uzel i jako budova (~200 m)
    if key in seen: continue
    seen.add(key)
    ok, tw = where(la, lo)
    if ok is None: continue
    o = OUT[ok]
    o['p'].append([nm, idx(o['k'], kd), round(la * 1e5), round(lo * 1e5), idx(o['o'], tw), ad] + ([alt] if alt else []))
# ulice: shluky bodů stejného názvu po obcích; bod = vrchol ulice nejbližší těžišti (leží přímo na ulici)
nu = 0
for nm, pts in SW.items():
    groups = collections.defaultdict(list)
    for la, lo in pts:
        ok, tw = where(la, lo)
        if ok is None: continue
        groups[(ok, tw)].append((la, lo))
    for (ok, tw), ps in groups.items():
        # stejný název daleko od sebe v jedné obci (dvě různé ulice) – rozdělit po 3 km
        clusters = []
        for p in ps:
            for c in clusters:
                if math.hypot((c[0][0] - p[0]) * KY, (c[0][1] - p[1]) * KX) < 3000: c.append(p); break
            else: clusters.append([p])
        for c in clusters:
            cla = sum(p[0] for p in c) / len(c); clo = sum(p[1] for p in c) / len(c)
            b = min(c, key=lambda p: (p[0] - cla) ** 2 + ((p[1] - clo) * .64) ** 2)
            o = OUT[ok]; o['u'].append([nm, idx(o['o'], tw), round(b[0] * 1e5), round(b[1] * 1e5)]); nu += 1
log('míst', len(seen), 'ulic', nu)
os.makedirs(out, exist_ok=True)
tot = 0
for ok, o in sorted(OUT.items()):
    o['p'].sort(key=lambda r: fold(r[0])); o['u'].sort(key=lambda r: fold(r[0]))
    j = {'v': 1, 'o': list(o['o']), 'k': list(o['k']), 'p': o['p'], 'u': o['u']}
    s = json.dumps(j, ensure_ascii=False, separators=(',', ':'))
    open(os.path.join(out, '%d.json' % ok), 'w', encoding='utf-8').write(s); tot += len(s.encode())
log('okresů', len(OUT), 'celkem %.1f MB' % (tot / 1e6))
