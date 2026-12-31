# mhdGO – nasazení workerů a aplikace

Všechno jde přes web **dash.cloudflare.com**, nic se neinstaluje. Workery v repozitáři jsou novější
než ty, které teď běží na Cloudflare (běžící `mhdgo-live` posílá jen Prahu, `mhdgo-linka` nemá účty
ani oznámení). Proto je potřeba je nahrát znovu.

| Worker | Soubor | K čemu je |
|---|---|---|
| `mhdgo-live` | `mhdgo-worker.js` | živé polohy vozidel a vlaků celé ČR |
| `mhdgo-linka` | `linka-worker.js` | pan Linka (AI), účty (oblíbené napříč zařízeními), push oznámení |

---

## 1. Živá data – `mhdgo-live`

1. **Workers & Pages → mhdgo-live → Edit code**. Smaž obsah editoru, vlož celý `mhdgo-worker.js` a dej **Deploy**.
2. **Vazba na ODIS** (živá zpoždění autobusů ODIS a vlaků v Moravskoslezském kraji): mhdgo-live → **Settings → Bindings →
   Add binding → Service binding**, název proměnné `OPAVAGO`, služba `opavago` → **Add binding**.
   Bez ní hlásí `errors` u `odis` chybu `HTTP 404`: worker na stejném účtu nedosáhne na jiný worker přes adresu `…workers.dev`.
3. Ostatní zdroje jsou zapnuté. Volitelně v **Settings → Variables and Secrets**:
   - `GOLEMIO_TOKEN` (Secret): Praha přes Golemio API místo veřejné mapy PID. Token je zdarma po registraci na api.golemio.cz.
   - Jakýkoli zdroj vypneš proměnnou s hodnotou `0`: `JDF`, `RAIL`, `PID`, `SZ`, `IREDO`, `IDSOK`, `DPMHK`, `ODIS`, `VDV`, `IDPK`, `DUK`, `ALERTS`, `CD`, `DUK_ALERTS`, `ODIS_ALERTS`, `IDSJMK_ALERTS`.
4. **Ověření**: otevři `https://mhdgo-live.prerekhu.workers.dev/?bbox=17.8,49.85,18.0,50.0` (Opava).
   Ve `vehicles` mají být autobusy se `src: "CHAPS"`. Ve `stats` má být `jdf` kolem 2000, `rail` kolem 400
   a ve dne `vdv`, `idpk` a `duk` po desítkách až stovkách (`merged` = vozy DÚK/VDV/IDPK, které jen doplnily zpoždění).
   Výluky: `https://mhdgo-live.prerekhu.workers.dev/?alerts=1`. Ve `stats` jsou počty `pid`, `cd`, `duk`, `odis` a `idsjmk`,
   v `errors` případné chyby jednotlivých zdrojů (ostatní tím nejsou dotčené). Výluky se obnovují nejvýš jednou za 5 minut.

**Stabilita:** worker vrací poslední polohy hned (nejvýš 9 s staré) a nové sbírá na pozadí; když některý zdroj
jednou neodpoví, použije jeho poslední data (nejvýš 3 minuty stará, v `errors` je u něj poznámka „použita data … s stará“).
Polohy tak z mapy nezmizí jen proto, že jeden zdroj (typicky mapa SŽ) zrovna neodpověděl.

**Zdroje:**
- **Oběhy (celostátní data JDF)**: IDS JMK (Brno a kraj), ODIS (Ostrava, Opava…), IDOL, JIKORD, IDZK (Zlín), IDSOK, DÚK, DČÚK, IREDO, DPMD, Arriva Express.
- **IDSOK – Olomoucký kraj včetně MHD Olomouc**: veřejná mapa spojů CestujOK (cestujok.cz, stejný systém jako IREDO).
  Ve `stats` je jako `idsok`; kdyby služba změnila formát, objeví se chyba v `errors.idsok` a ostatní zdroje běží dál.
- **PID**: Praha a Středočeský kraj.
- **Veřejné mapy krajů**: Kraj Vysočina (mapavdv.kr-vysocina.cz), Plzeňský kraj (pvvd.idpk.cz) – autobusy i vlaky se zpožděním,
  Ústecký kraj (provoz.kr-ustecky.cz) – zpoždění autobusů DÚK.
- **Výluky a mimořádnosti**: PID (RSS pid.cz), železnice z ČD „Omezení provozu“ (cd.cz) a výluky DÚK (provoz.kr-ustecky.cz).
- **Vlaky**: Správa železnic. Když SŽ neodpoví, použijí se vlaky z Oběhů.
- **Zpoždění**: kde ho zdroj nedává, dopočítá ho aplikace z polohy a jízdního řádu.

Při testu tady to dalo **2 770 vozidel a 377 vlaků** naráz.

## 2. Pan Linka, účty a oznámení – `mhdgo-linka`

1. **Workers & Pages → mhdgo-linka → Edit code**. Smaž obsah, vlož celý `linka-worker.js` a dej **Deploy**.
2. **Workers AI**: mhdgo-linka → **Settings → Bindings → Add binding → Workers AI**, název proměnné `AI`.
3. **Databáze pro účty a oznámení**:
   - **Storage & Databases → D1 SQL database → Create**, název `mhdgo`.
   - Pak mhdgo-linka → **Settings → Bindings → Add binding → D1 database**, název proměnné `DB`, vyber databázi `mhdgo`.
   - Tabulky si worker vytvoří sám.
4. **Oznámení každou minutu**: mhdgo-linka → **Settings → Trigger events → Add → Cron Triggers**, zadej `* * * * *`.
5. **Živá zpoždění v oznámeních**: worker si čte živé polohy z workerů `mhdgo-live` a `opavago`. Na stejném účtu
   na sebe workery přes adresu `…workers.dev` nedosáhnou, proto je propoj vazbou:
   - mhdgo-linka → **Settings → Bindings → Add binding → Service binding**, název proměnné `LIVE`, služba (Service) `mhdgo-live` → **Add binding**.
   - Znovu **Add binding → Service binding**, název proměnné `ODIS`, služba `opavago` → **Add binding**.
   - Bez těchto vazeb oznámení chodí dál, jen počítají s časy podle jízdního řádu, bez živého zpoždění.
6. Volitelně v **Variables and Secrets**:
   - `MAPBOX_TOKEN`: Mapbox token `pk.…`. 3D mapa pak funguje i ve verzi z GitHubu a z Cloudflare Pages. Token nikdy nedávej do repozitáře.
   - `ANTHROPIC_API_KEY` (Secret): pan Linka pak používá Claude místo Workers AI. Klíč patří jen sem, nikdy do aplikace.
   - `AI_CODE` (Secret): přístupový kód k rádci.
   - `TR_MODEL`: model Workers AI pro překlad aplikace (výchozí stejný jako pan Linka). `TR_IP_LIMIT`: kolik nových
     textů smí jedna adresa nechat přeložit za 10 minut (výchozí 60). Hotové překlady se ukládají do databáze `DB`
     a dál se už nepřekládají znovu.
   - `FCM_SA` (Secret): JSON klíč servisního účtu Firebase (projekt mhdgo-94411 → Nastavení projektu → Servisní účty →
     Vygenerovat nový soukromý klíč). Aplikace pro Android pak dostává oznámení i přes Firebase Cloud Messaging,
     každou minutu s živým zpožděním. `/push/stav` pak ukáže `"fcm":true`.
   - Oznámení přes aplikaci **ntfy** (bez Firebase, i při zavřeném prohlížeči a aplikaci) fungují bez nastavení
     přes veřejný server ntfy.sh. Volitelně: `NTFY_TOKEN` (Secret) = přístupový token účtu na ntfy.sh (vyšší limity),
     `NTFY_HOSTS` = vlastní servery ntfy oddělené čárkou (`https://ntfy.example.cz`), `APP_URL` = adresa webu
     pro klepnutí na oznámení (výchozí `https://mhdgo.vercel.app/`).
   - Přepis řeči pro živý rozhovor s panem Linkou (prohlížeče bez rozpoznávání řeči, např. Firefox) používá stejnou
     vazbu Workers AI `AI` (model Whisper). Volitelně `STT_MODEL` (výchozí `@cf/openai/whisper-large-v3-turbo`)
     a `STT_IP_LIMIT` (kolik nahrávek smí jedna adresa poslat za 10 minut, výchozí 80). Nahrávky se neukládají.
7. **Ověření**:
   - `https://mhdgo-linka.prerekhu.workers.dev/ai/status` vrátí `"enabled":true` a `"accounts":true`.
   - `https://mhdgo-linka.prerekhu.workers.dev/push/stav` vrátí `"db":true` a `"vapid":true`. Za minutu tam má být i `"cronOk":true`.
   - Překlad: v aplikaci **Nastavení → Jazyk** vyber třeba English. Texty, které nejsou ve vestavěném slovníku, worker
     přeloží přes `POST /tr` a uloží do `DB`. `https://mhdgo-linka.prerekhu.workers.dev/tr/en` pak vrací uložené překlady.
   - Nahlášené odpovědi pana Linky (tlačítko *Nahlásit* u odpovědi, vyžaduje ho Google Play): Cloudflare →
     **D1 → mhdgo → Console**, dotaz `SELECT * FROM reports ORDER BY t DESC`.
   - Když v aplikaci zapneš upozornění na spojení, do minuty má `/push/stav` ukazovat `"live":"ok"`. Pokud tam je `"chyba: …"`, chybí vazba `LIVE` z kroku 5.
   - Aplikace pro Android si zpoždění hlídaného spojení obnovuje sama přes `/push/zpozdeni` (i bez Firebase). Nic se kvůli tomu nenastavuje, stačí nasadit aktuální `linka-worker.js`.

**Co je otestované (lokálně, s náhradní databází SQLite a bez skutečného odeslání do Googlu):**
- registrace, přihlášení, špatné heslo, uložení a načtení oblíbených, odhlášení;
- klíč VAPID, testovací push a upozornění na spojení, které cron odeslal ve správnou chvíli (šifrované aes128gcm);
- odpověď rádce ve formátu Claude.

Na Cloudflare to začne fungovat po krocích 1–5.

## 3. Aplikace na webu (nutné pro oznámení a instalaci)

Když se `mhdgo.html` otevře jako stažený soubor (adresa `content://…` nebo `file://…`), prohlížeč nespustí
service worker. Pak nefungují push oznámení, instalace na plochu ani práce offline. Aplikace musí běžet z webové adresy:

1. **Workers & Pages → Create → Pages → Upload assets**, název projektu `mhdgo`.
2. Nahraj tyto soubory z kořene repozitáře: `index.html`, `sw.js`, `manifest.webmanifest`, `icon-192.png`,
   `icon-512.png` a složku `icons/`. Data (`data/`) se nenahrávají, aplikace si je bere z GitHubu.
3. Otevři `https://mhdgo.pages.dev` v Chrome a dej **⋮ → Přidat na plochu / Instalovat aplikaci**.

Po každé nové verzi stačí v projektu **Create deployment** a nahrát nový `index.html`.

## Hlas pana Linky a zahraniční vyhledávače (mhdgo-linka)

- **Hlas (volitelné):** v ElevenLabs vytvořte API klíč (stačí oprávnění Text to Speech) a uložte ho v Cloudflare
  u workeru mhdgo-linka: Settings → Variables and Secrets → Add → typ **Secret**, název `ELEVENLABS_API_KEY`.
  Volitelně `ELEVENLABS_VOICE` (id jiného hlasu), `TTS_IP_LIMIT` (vět na adresu za 10 min, výchozí 60)
  a `TTS_DAY_CHARS` (přibližný strop znaků za den, výchozí 20000). Kredity čerpají všichni uživatelé dohromady.
  Bez klíče mluví pan Linka mužským hlasem zařízení. Klíč nikdy nepatří do aplikace ani do repozitáře.
- **Zahraničí:** `/efa/<oblast>` předává hledání spojení vyhledávačům svazů a zemí (bw, mvv, vgn, vrr, gvh, rlp, vmv, linz).
  Nic se nenastavuje. Adresy jsou z veřejného seznamu public-transport/transport-apis.
