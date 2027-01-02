#!/usr/bin/env bash
# Kompletní sestavení dat mhdGO (jízdní řády, nástupiště, trasy, balíčky okresů, bedekr).
# Použití: pipeline/build_all.sh [pracovní_adresář]   (potřebuje ~6 GB RAM a ~8 GB disku)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
W="${1:-$ROOT/work}"
mkdir -p "$W/src/cisjr" "$W/src/pid" "$W/src/osm" "$W/vh/tiles" "$W/out"
P="$ROOT/pipeline"
echo "== stahuji zdroje"
curl -fsSL -o "$W/src/cisjr/gtfs.zip" "https://spojenka.d3s.mff.cuni.cz/api/data/timetable/gtfs"
curl -fsSL -o "$W/src/pid/PID_GTFS.zip" "https://data.pid.cz/PID_GTFS.zip"
curl -fsSL -o "$W/src/kordis_gtfs.zip" "https://kordis-jmk.cz/gtfs/gtfs.zip" || true
# druh linek (městská/regionální) z celostátních dat JDF – Oběhy, CC0
curl -fsSL -o "$W/src/jdf_filtered.zip" "https://motis.obehy.cz/get-feeds/cz-jdf-filtered-gtfs.zip" || true
# pravidelná nástupiště vlaků – Oběhy (CZPTT), CC0
curl -fsSL -o "$W/src/czptt.zip" "https://motis.obehy.cz/get-feeds/cz-czptt-gtfs.zip" || true
if [ ! -s "$W/src/osm/cz.osm.pbf" ] || [ -n "${OSM_REFRESH:-}" ]; then
  curl -fsSL -o "$W/src/osm/cz.osm.pbf" "https://download.geofabrik.de/europe/czech-republic-latest.osm.pbf" \
  || curl -fsSL -o "$W/src/osm/cz.osm.pbf" "https://download.openstreetmap.fr/extracts/europe/czech_republic-latest.osm.pbf"
fi
(cd "$W/src/cisjr" && unzip -o -q gtfs.zip)
echo "== OSM"
python3 "$P/osm_extract.py" "$W/src/osm/cz.osm.pbf" "$W"
python3 "$P/osm_admin.py" "$W/src/osm/cz.osm.pbf" "$W"
echo "== Valhalla"
python3 - "$W" <<'PY'
import json, os, sys
from valhalla.config import get_config
w = sys.argv[1]; c = get_config(tile_extract='', tile_dir=os.path.join(w, 'vh', 'tiles'), verbose=False)
c['mjolnir']['concurrency'] = os.cpu_count() or 2
for k in ('timezone', 'admin', 'tile_extract', 'traffic_extract', 'transit_dir', 'transit_feeds_dir', 'landmarks'):
    if k in c['mjolnir']: c['mjolnir'][k] = ''
for k in ('bus', 'auto'):
    c['service_limits'][k]['max_locations'] = 500; c['service_limits'][k]['max_distance'] = 3000000
json.dump(c, open(os.path.join(w, 'vh', 'config.json'), 'w'), indent=1)
PY
python3 -m valhalla valhalla_build_tiles -c "$W/vh/config.json" "$W/src/osm/cz.osm.pbf" > "$W/vh/build.log" 2>&1
echo "== jízdní řády"
python3 "$P/gtfs_load.py" "$W/src/cisjr" "$W" "$(date +%Y%m%d)" "${DAYS:-42}"
python3 "$P/regions.py" "$W"
python3 "$P/platforms.py" "$W"
rm -f "$W/seg_cache.pkl"
python3 "$P/shapes.py" "$W" "$W/vh/config.json" "$W/src/pid/PID_GTFS.zip"
python3 "$P/packs.py" "$W" "$W/out"
python3 "$P/netmerge.py" "$W/out"
python3 "$P/national.py" "$W/out" "$W/out"   # celá ČR najednou: cz.json + dlaždice tras shp/
python3 "$P/osm_routes.py" "$W/src/osm/cz.osm.pbf" "$W/out"   # trasy po relacích OSM, bez zrušených a polních cest
python3 "$P/navaznosti.py" "$W/src/cisjr" "$W/out"   # návaznosti spojů (spoj počká / vůz pokračuje) -> nv.json
python3 "$P/nastupiste.py" "$W/src/czptt.zip" "$W/src/cisjr" "$W/out" || echo "nástupiště vlaků přeskočena"
python3 "$P/mista.py" "$W/src/osm/cz.osm.pbf" "$W/out" "$W/out/mista"   # instituce a ulice po okresech pro našeptávač
python3 "$P/mista_cz.py" "$W/out/mista"   # významná místa celé ČR v jednom souboru (Národní muzeum i z Opavy)
python3 "$P/adresy.py" "$W/src/osm/cz.osm.pbf" "$W/out" "$W/out/adresy"   # adresy s čísly domů po okresech a písmenech
if [ -s "$W/src/kordis_gtfs.zip" ]; then python3 "$P/kordis_stops.py" "$W/src/kordis_gtfs.zip" "$W/out"; fi
if [ -z "${SKIP_BEDEKR:-}" ]; then python3 "$P/bedekr.py" "$W" "$W/out" || echo "bedekr přeskočen"; fi
echo "== kopíruji do data/"
mkdir -p "$ROOT/data/okres"
cp "$W/out/"*.json "$ROOT/data/"
cp "$W/out/okres/"*.json "$ROOT/data/okres/"
rm -rf "$ROOT/data/shp" && cp -r "$W/out/shp" "$ROOT/data/shp"
rm -rf "$ROOT/data/mista" && cp -r "$W/out/mista" "$ROOT/data/mista"
rm -rf "$ROOT/data/adresy" && cp -r "$W/out/adresy" "$ROOT/data/adresy"
python3 "$P/offline.py" "$ROOT/data"   # seznam souborů pro offline režim
python3 "$ROOT/app/build.py"
echo "hotovo"
