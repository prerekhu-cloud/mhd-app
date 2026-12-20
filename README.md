# mhdGO – veřejná doprava celé České republiky

Nástupce aplikace **OpavaGO** pro celou ČR – MHD všech měst, regionální a meziregionální autobusy a všechny vlaky.

- **[`mhdgo.html`](mhdgo.html)** (totéž `index.html` pro GitHub Pages) – **mhdGO 2**, hlavní aplikace: úvod bez mapy jako OpavaGO
  na mobilu, hledání spojení a zastávek, odjezdy z nejbližší zastávky, AI rádce **pan Linka**, počasí; mapa (2D i 3D
  přes Mapbox jako v OpavaGO) jen když ji chceš vidět.
- [`mhdgo-lite.html`](mhdgo-lite.html) – nejlehčí verze bez mapy (viz níže).
- [`worker/linka-worker.js`](worker/linka-worker.js) – pan Linka pro Cloudflare (jako Pávek v OpavaGO), viz kapitola *Pan Linka*.

Jízdní řády si všechny verze stahují z adresáře [`data/`](data) tohoto repozitáře (přes `raw.githubusercontent.com`).

## mhdGO 2 (`mhdgo.html`)

Ovládání podle OpavaGO na mobilu. Design ve stylu [jeton.com](https://www.jeton.com): světlé pozadí #F6F6F6, bílé karty,
červená #F73B20, velké nadpisy (Inter Tight), barevná slova s ikonou ve čtverečku (zelená Odjezdy, modrá Mapa, růžová
pan Linka) a růžovo-broskvový úvod se skleněnou koulí. **Tmavý režim** podle předlohy: černé pozadí, rozmazaná modro-oranžová
vlna se zrnem, tenké bílé písmo Poppins velkými písmeny. Vzhled: Nastavení → *Podle systému / Světlý / Tmavý*.

- **Jízda (úvod)** – datum, pozdrav, „Kam jedete?“, čas a počasí, karta Odkud (moje poloha / změnit) a Kam (zastávka,
  adresa, místo), rychlé volby **Odjezdy**, **Mapa**, **Pan Linka** a přepínač **Oblíbené / V okolí** se zastávkami
  a nejbližšími odjezdy.
- **Odjezdy** – po klepnutí se otevře **nejbližší zastávka** podle polohy; ostatní zastávky v okolí (s minutami chůze) se
  přepínají jedním klepnutím a **jakoukoli jinou zastávku** najdeš v poli „Najít jinou zastávku…“ (jako v OpavaGO).
  Bez polohy se ukáže hledání zastávky, Moje zastávky a naposledy otevřené. Odpočet m:ss, živé zpoždění, filtr linek,
  jiný čas a den, rozbalení spoje se zastávkami, spojení odsud.
- **Hledat** – **Spojení** (odkud/kam, prohození, odjezd teď / čas / příjezd, jen pěšky, filtry *Bez přestupu*, *Jen MHD*,
  *Málo chůze*, sdílení, *Dřívější / Další spoje*, živé zpoždění, ohrožené přestupy) a **Zastávky**. Adresy a místa hledá
  Photon bez parametru `lang` (Photon 1.x jazykové indexy zrušil a `lang=default` odmítá chybou 400 – názvy jsou místní, česky);
  když Photon do ~1 s neodpoví nebo nic nenajde, běží souběžně geokódování Esri (po potvrzení i Nominatim).
  **Instituce a ulice** (školy, úřady, nemocnice, obchody, parky, hřbitovy, ulice…) jsou navíc v místním rejstříku
  `data/mista/<okres>.json` z OSM (jako `MHD41_SEARCH` v OpavaGO) – návrhy z okresů kolem se ukážou hned, i bez internetu;
  obec v dotazu („Fakultní nemocnice Brno“) načte i okres té obce a významná místa celé ČR jsou v `data/mista/cz.json`
  („Národní muzeum“ i z Opavy); druhové slovo nemusí být v názvu („hrad Karlštejn“, „letiště Praha“);
  hledá se i uprostřed slova a podle jiných názvů z OSM (`alt_name`, `old_name`, `short_name`…), takže „slezská nemocnice“
  najde Moravskoslezskou nemocnici. **Adresy s čísly domů** (2,87 mil. adresních míst z OSM, v ČR import RÚIAN) jsou
  v `data/adresy/<okres>/<písmeno ulice>.json` – „Krnovská 10“, „Horní náměstí 69, Opava“ (číslo orientační i popisné,
  „382/69“ obě) i „Otice 123“ (číslo popisné v obci s ulicemi) se najdou hned a Enter je hned vybere; Photon a Esri
  jsou už jen záloha pro to, co v OSM chybí.
- **Pan Linka** začíná při každém otevření s prázdnou konverzací (návrat zpět z odjezdů / počasí ji nechá).
- **Návaznosti spojů** z CIS JŘ (`transfers.txt`, ~98 tisíc v celé ČR): *vůz pokračuje jako další linka* (např. 201 → 203
  v Opavě – zůstává se sedět, počítá se jako „přímo“) a *spoj počká* (garantovaný přestup, nejvýš N min). Takový přestup
  se nehlásí jako nenavazující ani ohrožený (u „spoj počká“ až když zpoždění přesáhne dobu čekání).
- **Detail spojení** – časová osa, posun jednotlivého úseku na dřívější/pozdější spoj (« »), pěší úseky, dopravce.
- **Mapa** – podklady **Mapbox** jako v OpavaGO (*Mapa* světlá/tmavá podle vzhledu, *Základní*, *Satelit*); bez Mapbox tokenu
  Esri (funguje bez klíče). Tlačítkem **3D** se přepne na 3D mapu **Mapbox Standard** s 3D budovami, světlem podle skutečné
  denní doby (východ a západ slunce) a s vozidly, trasou a zastávkami. Trasa spojení se kreslí podle **skutečných tras linek
  v OpenStreetMap** (relace linky, předpočítané v datech po úsecích mezi zastávkami, bez děr a zajížděk); kde relace není
  nebo nesedí, použije se trasa po silnicích (Valhalla) a u vlaků po kolejích, pěší úseky po chodnících. Úseky po zrušených,
  polních nebo zakázaných cestách se přepočítají po dnešní silniční síti.
- **Živé polohy a zpoždění jsou stále zapnuté** (vlaky SŽ, PID, IDS JMK, ODIS, Oběhy, IREDO, MHD Hradec Králové).
- **Pan Linka** – AI rádce jako Pávek v OpavaGO (nová ikona: pán v čepici průvodčího): návrhy otázek, odpovědi z dat aplikace
  (spojení, odjezdy se zpožděním, zastávky v okolí, pěší trasa, počasí, Moje místa) a pod odpovědí tlačítka
  (Najít spojení, Odjezdy, Trasa pěšky, Počasí, Jízdné). **Funguje automaticky, bez klíče v aplikaci** – přes Cloudflare worker.
- **Oblíbené** (Domů, Práce, zastávky) a **Více** (Odjezdy, Najít zastávku, Spojení, Pan Linka, Jízdné, Nastavení, Návod).
  Počasí je v horní liště, Oblíbené v dolní liště.

Technologie: React 18, [GSAP](https://gsap.com) (animace, přechody, SplitText), [Lenis](https://lenis.darkroom.engineering)
(plynulé posouvání), komponenty z [React Bits](https://reactbits.dev) (Counter, SplitText, TextType, ClickSpark,
SpotlightCard, Magnet – MIT + Commons Clause, licence v `web/src/bits/`), Leaflet (2D mapa), Mapbox GL JS 3 (3D mapa).
Jádro (data, vyhledávání spojení RAPTOR, živá data, rádce) je sdílené s verzí bez mapy z `app/js/`.

Sestavení: `cd web && npm install && npm run build` → `mhdgo.html` a `index.html` (jeden soubor, ~720 kB, zabalené ~250 kB).
Vývoj: `cd web && npm run dev`.

## Pan Linka (AI rádce) – Cloudflare worker

Stejně jako Pávek v OpavaGO: klíč k AI je jen na Cloudflare, aplikace žádný klíč nepotřebuje a pan Linka funguje všem
uživatelům automaticky. Aplikace hledá worker na `https://mhdgo-linka.prerekhu.workers.dev/` (záložně `/ai` workeru mhdgo-live).

1. dash.cloudflare.com → **Workers & Pages** → **Create** → **Create Worker** → název přesně **`mhdgo-linka`** → **Deploy**.
2. **Edit code** → smaž celý obsah editoru → vlož celý soubor [`worker/linka-worker.js`](worker/linka-worker.js) → **Deploy**.
3. **Settings → Variables and Secrets → Add**: typ **Secret**, název `ANTHROPIC_API_KEY`, hodnota = klíč z console.anthropic.com → **Deploy**.
4. Volitelně **Add**: typ **Text**, název `MAPBOX_TOKEN`, hodnota = Mapbox token `pk.…` (stejný jako v OpavaGO) – mapa a 3D mapa
   pak jedou přes Mapbox i ve verzi z GitHubu, kde token být nesmí.
5. Ověření: `https://mhdgo-linka.prerekhu.workers.dev/ai/status` vrátí `{"enabled":true,"open":true,...}`.
6. **Doporučeno:** v console.anthropic.com → *Limits* nastav měsíční limit útraty.

Volitelné proměnné: `AI_MODEL` (např. `claude-sonnet-5-5` pro nižší náklady), Secret `AI_CODE` (rádce jen s kódem),
`AI_IP_LIMIT` (dotazů za 10 min na IP, výchozí 40), `AI_HOUR_LIMIT` (za hodinu, výchozí 600), `ALLOWED_ORIGINS`
(čárkami oddělené adresy, odkud smí aplikace volat). Worker propustí jen streamované dotazy pana Linky (jeho výzva a nástroje
aplikace), povolené modely a omezený počet tokenů – není to obecná brána na Claude API. Jinou adresu workeru lze zadat
v aplikaci: Nastavení → Pokročilé.

## mhdGO bez mapy (`mhdgo-lite.html`)

Stejné jízdní řády a živá data jako mhdGO 2, ale bez mapy – jen to, co je potřeba na cestu:

- **Odjezdy** – zastávky v okolí s nejbližšími odjezdy, našeptávač (zastávky celé ČR, adresy, Moje místa), odpočet m:ss,
  filtr linek a nástupišť, jiný den a čas, rozbalení spoje se zbývajícími zastávkami.
- **Živé zpoždění v odjezdech i ve spojeních** – vozidla na trase (SŽ, PID, IDS JMK, ODIS, celostátní GTFS-RT) se párují se spoji;
  kde zdroj zpoždění nehlásí, odhaduje se z polohy (označeno „~“). Ve spojení se upozorní na **ohrožený přestup**.
- **Spojení** – odkud/kam (Moje poloha, Moje místa, zastávky, adresy), dřívější/pozdější, detail s časovou osou, nástupišti,
  pěšími úseky a dopravcem.
- **Navigace na zastávku** – pěší trasa (Valhalla/OpenStreetMap) s pokyny česky, směrová šipka (s kompasem telefonu),
  zbývající vzdálenost a čas příchodu, náčrtek trasy bez mapových podkladů, přepočet při sejití z trasy, odkazy do Mapy.cz a Google Maps.
- **Počasí** (Open-Meteo) – teď, rada na cestu (deštník, náledí, vítr), 24 hodin a 7 dní; den se rozbalí na hodinový detail.
- **Jízdné** – integrovaný systém podle místa, jak a kde koupit jízdenku, odkazy na oficiální ceníky a e-shopy; konkrétní ceny
  jen tam, kde jsou ověřené z platného tarifu (PID od 1. 1. 2026, síťová jízdenka IDZK), jinak odkaz na oficiální ceník.
- **Moje místa** – Domů, Práce a další (sdílené s mhdGO 2): karty s nejbližšími odjezdy a tlačítkem „Spojení sem“.
- **Rádce (AI)** – ptáš se běžnou řečí („Jak se dostanu domů?“, „Stihnu přestup?“, „Budu potřebovat deštník?“). Rádce používá
  model Claude od Anthropicu přes oficiální SDK a odpovídá z nástrojů nad daty aplikace (spojení, odjezdy se zpožděním,
  zastávky v okolí, pěší trasa, počasí, Moje místa); ceny umí dohledat na oficiálních webech dopravců.
  Zapnutí:
  - **přes worker mhdGO** (doporučeno): na workeru nastav tajemství `ANTHROPIC_API_KEY` (návod v kapitole o workeru) – rádce pak
    funguje všem rovnou, bez nastavování v aplikaci; s tajemstvím `AI_CODE` jen pro ty, kdo znají přístupový kód;
  - **vlastní API klíč** z console.anthropic.com (Rádce → Nastavení rádce) – uloží se jen v daném zařízení.

## Živé polohy

Vlaky celé ČR (Správa železnic), Brno a Jihomoravský kraj (otevřený stream data.brno.cz), Praha a Středočeský kraj (PID),
Liberecký, Jihočeský, Zlínský, Moravskoslezský a Ústecký kraj (celostátní GTFS-RT projektu Oběhy: IDOL, JIKORD, IDZK, ODIS, DÚK,
DPMD Děčín, Arriva Express), **Královéhradecký a Pardubický kraj** (veřejná mapa IREDO – autobusy i vlaky) a **MHD Hradec Králové**
(veřejná mapa DPmHK). Kde zdroj neudává zpoždění, mhdGO ho odhadne z polohy vozidla (s vlnovkou ~).
Bez veřejného zdroje zatím: MHD Plzeň, Olomouc, Pardubice (jejich mapa je chráněná podpisem, ten aplikace neobchází), Liberec, Zlín,
Jihlava, Karlovy Vary, autobusy v Plzeňském, Karlovarském a Olomouckém kraji a na Vysočině.

## Data

| Co | Zdroj |
|----|-------|
| Jízdní řády všech linek a vlaků | CIS JŘ – GTFS projektu Spojenka (MFF UK), `spojenka.d3s.mff.cuni.cz` |
| Nástupiště | CIS JŘ (PID, IDS JMK, IDOL, ODIS, PMDP); kde CIS JŘ udává jedno místo pro oba směry, rozdělí se jen podle skutečných zastávkových sloupků v OpenStreetMap |
| Trasy linek | PID GTFS (shapes), ostatní dopočítány po silnicích (Valhalla nad OSM – celá trasa najednou, zastávky přichycené k hlavní silnici, bez odboček a kliček) a po kolejích (vlastní graf z OSM) |
| Hranice krajů, okresů a obcí, středy obcí | OpenStreetMap |
| Bedekr | Wikidata, Wikipedie, Wikimedia Commons |
| Živé polohy | Správa železnic (vlaky celé ČR, přímo z prohlížeče), ODIS (přes worker), volitelně vlastní worker |

Struktura `data/`:

- `core.json` – kraje, okresy, kalendáře (bitové masky dní), metadata
- `geo.json` – zjednodušené hranice okresů, krajů a ČR
- `stops.json` – index všech ~40 tis. zastávek pro hledání
- `cz.json` – **celá ČR najednou**: zastávky, nástupiště, linky, vzory tras a jízdní řády (bez geometrií; ~24 MB, zabalené ~5 MB)
- `shp/<dlaždice>.json` – geometrie tras po dlaždicích 0,25° × 0,4° (načítají se podle potřeby)
- `okres/<id>.json`, `dalkove.json` – původní balíčky okresů (vstup pro `pipeline/national.py`, aplikace je už nepoužívá)
- `bedekr.json` – památky a místa po okresech (aplikace ho teď nepoužívá)

## Mapbox token

Mapa jede přes Mapbox jako v OpavaGO. GitHub (push protection) nedovolí uložit Mapbox token do repozitáře, proto v `mhdgo.html`
v repozitáři není. Bez tokenu aplikace použije podklady Esri (světlé a tmavé plátno, uliční mapa, letecké snímky; bez klíče)
a tlačítko 3D se neukáže. Token se dá dodat:

- **přes worker pana Linky** (doporučeno): proměnná `MAPBOX_TOKEN` na workeru `mhdgo-linka` – aplikace si ho vezme sama, všem;
- v aplikaci: **Nastavení → Pokročilé → Mapbox token** (uloží se v prohlížeči);
- jednorázově v adrese: `mhdgo.html#mapbox=pk.…`;
- při sestavení: `cd web && MAPBOX_TOKEN=pk.… npm run build:mapbox` (nebo token v `app/.mapbox-token`) vytvoří
  `dist/mhdgo.html` s vloženým tokenem – `dist/` ani `app/.mapbox-token` nejsou v gitu.

## Živé polohy a AI rádce (worker)

[`worker/mhdgo-worker.js`](worker/mhdgo-worker.js) je Cloudflare Worker, který sjednocuje živé polohy (PID, celostátní GTFS-RT Oběhy,
ODIS, IREDO, MHD Hradec Králové, vlaky SŽ, mimořádnosti PID) a umí i proxy pro AI rádce (záloha za worker `mhdgo-linka`) –
klíč Anthropic zůstává jen ve workeru, do aplikace (veřejného HTML) se nikdy nedostane.

**Nasazení přes web Cloudflare (bez instalace):**

1. dash.cloudflare.com → **Workers & Pages** → worker **mhdgo-live** (nebo *Create → Worker*, název `mhdgo-live`) → **Edit code**.
2. Smaž obsah editoru a vlož celý soubor `worker/mhdgo-worker.js` → **Deploy**.
3. **Settings → Variables and Secrets → Add**: typ **Secret**, název `ANTHROPIC_API_KEY`, hodnota = klíč z console.anthropic.com → **Deploy**.
   Tím je rádce zapnutý pro všechny uživatele aplikace (bez dalšího nastavení v aplikaci).
4. Volitelně: Secret `AI_CODE` (heslo) – pak rádce funguje jen s tímto kódem (zadá se v aplikaci → Rádce → Nastavení rádce);
   proměnná `AI_MODEL` (např. `claude-sonnet-5-5` pro nižší náklady), `AI_IP_LIMIT` (dotazů za 10 min na IP, výchozí 40),
   `AI_HOUR_LIMIT` (dotazů za hodinu, výchozí 600).
5. **Doporučeno:** v console.anthropic.com → *Limits* nastav měsíční limit útraty – v otevřeném režimu může rádce použít každý,
   kdo má aplikaci.

Ověření: `https://mhdgo-live.<účet>.workers.dev/ai/status` vrátí `{"enabled":true,"open":true,...}`.

Přes příkazovou řádku: `cd worker && npx wrangler deploy && npx wrangler secret put ANTHROPIC_API_KEY`
(volitelně `npx wrangler secret put GOLEMIO_TOKEN` pro PID přes Golemio a `npx wrangler secret put AI_CODE`).

Proxy rádce propustí jen streamované dotazy s výzvou a nástroji rádce mhdGO, s povolenými modely a omezeným počtem tokenů.

## Aktualizace jízdních řádů

Data platí od data sestavení zhruba 5–6 týdnů (CIS JŘ publikuje dopředu; 13. 12. 2026 je celostátní změna jízdních řádů).
Workflow [`.github/workflows/update-data.yml`](.github/workflows/update-data.yml) data každé pondělí přepočítá a uloží
(ručně: Actions → „Aktualizace dat mhdGO“ → Run workflow). Lokálně: `pipeline/build_all.sh` (potřebuje ~6 GB RAM).

Pipeline (Python 3.12+, `pip install osmium shapely numpy scipy pandas pyvalhalla`):

1. `osm_extract.py`, `osm_admin.py` – hranice, středy obcí, zastávkové sloupky, koleje z OSM
2. `gtfs_load.py` – načtení CIS JŘ, vzory tras, jízdní profily, kalendáře
3. `regions.py` – kraje, okresy, obce, přiřazení zastávek
4. `platforms.py` – rozdělení zastávek na nástupiště podle směru jen tam, kde jsou skutečné sloupky v OSM
5. `shapes.py` – geometrie tras (PID, koleje, Valhalla: celá trasa vzoru, přichycení zastávek na hlavní silnici, odstranění háčků; ladění na výřezu: `SHAPES_TEST=s,w,n,e`)
6. `packs.py` – výstupní balíčky (barvy linek, klasifikace MHD/regio/meziregio/vlak), `netmerge.py` – sloučení souběžných tras
   a `national.py` – celostátní `cz.json` a dlaždice tras `shp/`
   `osm_routes.py` – trasy autobusů, trolejbusů a tramvají po relacích linek z OSM (po úsecích mezi zastávkami) a přepočet
   úseků, které vedou po zrušených (`was:highway` u přeřazené silnice), polních, pěších nebo zakázaných cestách
   (a háčky: u zastávky dopočtená trasa neotáčí vůz o 180°, projede zastávkou a pokračuje – když to kolem zastávky nejde,
   přepočte se celý úsek od předchozí po další zastávku, pokud není delší; když má zastávka v jízdním řádu souřadnici mimo
   průjezdnou silnici – např. uprostřed pěší zóny –, vede trasa nejbližší průjezdnou cestou kolem ní; háček bez zastávky
   se vystřihne). Úsek mezi dvěma zastávkami, který má v OSM zmapovaný jiná linka, se převezme z její relace (když navazuje).
   Cesty v relacích autobusů a trolejbusů jsou pro výpočet průjezdné, i když značky říkají jinak (pěší zóna s výjimkou pro MHD).
   Nemožné objížďky (úsek mnohem delší než vzdušná čára, který by vůz podle jízdního řádu jel nad 60 km/h v MHD či 95 km/h
   jinde – např. 28 km místo 1 km) se přepočtou po silnicích, v nouzi i po účelových cestách, jinak se nakreslí přímo.
   Oficiální geometrie tras: PID GTFS (`shapes.txt`, Praha). KODIS/ODIS vydává jen PDF schémata („Všechna práva vyhrazena“),
   GTFS IDS JMK trasy (`shapes.txt`) neobsahuje – jinde proto relace OSM a výpočet po silnicích.
   `navaznosti.py` – návaznosti spojů z `transfers.txt` CIS JŘ (typ 1 spoj počká, typ 4 vůz pokračuje) a ruční pulzní
   uzly z `navaznosti_rucni.json` (např. Opava, Divadlo: 201 a 203 na sebe čekají) → `nv.json`
   `mista.py` – instituce a ulice z OSM po okresech pro našeptávač → `mista/<okres>.json`
   `mista_cz.py` – významná místa celé ČR (nemocnice, univerzity, muzea, hrady, zoo, letiště…) do jednoho souboru → `mista/cz.json`
   `adresy.py` – adresní místa s čísly domů z OSM po okresech a prvních písmenech ulic → `adresy/<okres>/<písmeno>.json`
7. `bedekr.py` – památky z Wikidat
8. `app/build.py` – sestavení `mhdgo-lite.html` z `app/`; `mhdgo.html` a `index.html` staví `web/` (`npm run build`)

## Vývoj aplikace

mhdGO 2 je v `web/` (React + Vite), `cd web && npm run build` z něj vytvoří `mhdgo.html` a `index.html`.
Sdílené jádro je v `app/js/` (`util.js`, `krovak.js`, `data.js`, `live.js`, `raptor.js`, `assist.js`, `lite-ai.js`);
verze bez mapy je `app/lite.html`, `app/css/lite.css`, `app/js/lite.js` a `python3 app/build.py` z ní vytvoří `mhdgo-lite.html`.
Lokálně: `python3 -m http.server` v kořeni repozitáře a otevřít `http://localhost:8000/mhdgo.html`.

## Licence a kontakt

Kód aplikace je pod licencí **MIT** (soubor [LICENSE](LICENSE)). Komponenty v `web/src/bits/` mají vlastní licenci
(React Bits, MIT + Commons Clause). Data (jízdní řády, mapy, živé polohy) pod licenci kódu nespadají.
Kontakt, chyby a nápady: [GitHub Issues](https://github.com/prerekhu-cloud/mhd-app/issues).

Spojení mimo Česko počítá komunitní služba [Transitous](https://transitous.org/) ([zdroje dat](https://transitous.org/sources/)).

Licence dat: CIS JŘ (veřejná data), PID (CC BY 4.0), OpenStreetMap (ODbL), Wikidata (CC0), Wikipedie/Commons (CC BY-SA, autoři u fotografií).
Počasí: Open-Meteo (CC BY 4.0). Pěší trasy: Valhalla nad OpenStreetMap. Hledání adres: Photon (komoot), Nominatim (OSM), záloha Esri World Geocoding (výsledky se neukládají).
