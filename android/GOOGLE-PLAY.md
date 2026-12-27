# mhdGO na Google Play – návod krok za krokem

Co je připravené v repozitáři:

| | Telefon | Hodinky (Wear OS) |
|---|---|---|
| Balíček pro Play | `app-release.aab` | `wear-release.aab` |
| `applicationId` | `cz.mhdgo.app` | `cz.mhdgo.app` (stejné, jedna aplikace v Play) |
| `versionCode` | 3 | 100003 (musí se lišit od telefonu) |
| `targetSdk` | 36 (Android 16) | 36 |

- Zásady ochrany soukromí: `https://mhdgo.vercel.app/soukromi.html` (soubor `soukromi.html` je v balíku pro Vercel – **nasaď ho dřív, než aplikaci pošleš ke kontrole**).
- Smazání účtu: v aplikaci *Více → Účet → Smazat účet*, popis na webu: `https://mhdgo.vercel.app/soukromi.html#smazani-uctu`.
- Pan Linka má u každé odpovědi tlačítko **Nahlásit** (Google Play to vyžaduje u generativní AI). Nahlášené odpovědi
  jsou v Cloudflare → *D1 → mhdgo → Console*: `SELECT * FROM reports ORDER BY t DESC`.
- Aplikace už nepoužívá oprávnění `USE_EXACT_ALARM` (Play ho povoluje jen budíkům a kalendářům). Přesné časy upozornění
  si uživatel od Androidu 14 povolí sám tlačítkem *Přesné časy → Povolit*, jinak chodí s méně přesným budíkem
  a zpřesní je oznámení přes Firebase.

## 1. Sestavení

**Doporučeno:** balíčky z GitHub Actions. Workflow *Aplikace pro Android* je při každé změně ve složce `android/`
sestaví s `google-services.json` z tajemství, takže v nich funguje Firebase Cloud Messaging. Najdeš je v artefaktu
**mhdgo-aab-google-play** u posledního běhu (*Actions → Aplikace pro Android → poslední běh → Artifacts*).

Místně:

```
cd android
cp /cesta/google-services.json app/        # bez něj se FCM vypne (oznámení pak jen z budíků v telefonu)
MHDGO_KEYSTORE=/cesta/mhdgo.jks MHDGO_KEYSTORE_PASS=… gradle :app:bundleRelease :wear:bundleRelease
# → app/build/outputs/bundle/release/app-release.aab    (telefon)
# → wear/build/outputs/bundle/release/wear-release.aab  (hodinky)
```

Každá další verze pro Play musí mít **vyšší `versionCode`** v `app/build.gradle` (4, 5, …) a v `wear/build.gradle`
(100004, 100005, …). Změny webu nové AAB nepotřebují, aplikace načítá živý web.

## 2. Účet vývojáře

1. https://play.google.com/console → registrace (jednorázový poplatek 25 USD) → typ účtu **Osobní**.
2. Ověření totožnosti dokladem a ověření telefonu a e-mailu. Kontaktní e-mail vývojáře se v Play zobrazuje veřejně.
3. **Nové osobní účty** musí před vydáním do produkce projít **uzavřeným testem: aspoň 12 testerů, kteří mají aplikaci
   přihlášenou 14 dní v kuse** (krok 6). Bez toho tlačítko pro produkci nepůjde použít.

## 3. Vytvoření aplikace

*Domovská stránka → Vytvořit aplikaci*:
- Název: **mhdGO – spojení a odjezdy** (max. 30 znaků)
- Výchozí jazyk: **čeština – cs-CZ**
- Aplikace / Hra: **Aplikace**, Zdarma / Placená: **Zdarma**
- potvrdit prohlášení (Zásady pro vývojáře, exportní předpisy USA).

## 4. Podpisový klíč (Play App Signing) – rozhodni před prvním nahráním

Google podepisuje aplikace v Play vlastním „klíčem pro podpis aplikace“. Po prvním vydání už ho nejde jednoduše změnit.

**Doporučuji použít stávající klíč `mhdgo.jks` i pro Play.** APK z webu, z Firebase App Distribution i z Play pak mají
stejný podpis, takže se dají navzájem aktualizovat a hodinky se spárují s telefonem bez ohledu na to, odkud je která aplikace.

Postup (při vytváření prvního vydání, nebo *Test a vydání → Integrita aplikace → Podpis aplikace*):
1. Zvol **Použít jiný klíč → Exportovat a nahrát klíč z úložiště klíčů Java**.
2. Stáhni `pepk.jar` a veřejný šifrovací klíč (`encryption_public_key.pem`) z konzole.
3. Spusť (heslo je v `HESLO.txt`, zadáš ho dvakrát, za úložiště i za klíč):
   ```
   java -jar pepk.jar --keystore=mhdgo.jks --alias=mhdgo --output=mhdgo-play.zip \
        --include-cert --rsa-aes-encryption --encryption-key-path=encryption_public_key.pem
   ```
   Přesné znění příkazu konzole ukáže sama, platí to, co je tam.
4. Nahraj `mhdgo-play.zip`. Klíč pro nahrávání (upload key) pak může zůstat stejný `mhdgo.jks`.

Otisk certifikátu `mhdgo.jks` (SHA-256), pro kontrolu:
`4E:77:1F:91:DE:87:2F:29:AF:ED:89:DC:38:C2:DB:9A:FA:A7:4B:82:20:63:6A:79:CA:0F:9E:41:A1:5B:5A:B8`

*Druhá možnost:* nechat Google vygenerovat nový klíč (výchozí volba). Pak `mhdgo.jks` slouží jen k nahrávání.
Kdo má nainstalované APK z webu, musí ho před instalací z Play jednou odinstalovat, a APK z webu už nepůjde nainstalovat
přes verzi z Play.

## 5. Interní testování (bez čekání, do ~100 testerů)

*Test a vydání → Testování → Interní testování*:
1. **Testeři** → vytvoř seznam e-mailů (účty Google) → uložit.
2. **Vytvořit nové vydání** → nahrát `app-release.aab` → poznámky k verzi (česky) → *Další* → *Uložit a publikovat*.
3. Testerům pošli **odkaz pro přihlášení** z karty Testeři. Aplikaci pak najdou v Play pod svým účtem.

## 6. Uzavřené testování (12 testerů × 14 dní, nutné pro nové osobní účty)

*Testování → Uzavřené testování → Alfa (Spravovat skupinu)*:
1. Země: **Česko** (případně i Slovensko).
2. Testeři: seznam e-mailů nebo Skupina Google, aspoň **12 lidí**. Každý musí otevřít odkaz pro přihlášení
   a nainstalovat aplikaci z Play. Počítá se 14 dní, kdy je přihlášených aspoň 12 současně.
3. *Vytvořit vydání* → nahrát stejný AAB (nebo *Povýšit vydání* z interního testu) → *Odeslat ke kontrole*.
4. Po 14 dnech: *Přehled → Požádat o přístup k produkci* (krátký dotazník o průběhu testu) → po schválení
   *Produkce → Vytvořit vydání*.

## 7. Hodinky (Wear OS)

1. *Test a vydání → Pokročilá nastavení → Typy zařízení (Form factors) → Přidat → Wear OS* → odsouhlasit podmínky.
2. V *Hlavním záznamu v obchodě* přibude oddíl **Wear OS**: nahraj snímky z hodinek `dist/play/hodinky-1.png` … `hodinky-6.png`
   (900 × 900, čtvercové, bez rámečku a bez kulatého ořezu – Play chce min. 384 × 384 px, poměr 1 : 1, jen obrazovku aplikace):
   úvod, odjezdy z okolí (2×), oblíbené linky, oblíbené trasy, propojení kódem. Jsou vykreslené přesně podle rozvržení
   `wear/…/MainActivity.java` (velikosti, barvy, okraje kulatého displeje) z dat, která aplikace v telefonu posílá do hodinek
   (opavská MHD z jízdního řádu, zpoždění smyšlená). `dist/play/hodinky-prehled.png` (1920 × 1080) je přehled „jak to funguje“
   na web a sociální sítě, do oddílu Wear OS nepatří. Skutečný snímek z připojených hodinek: `adb exec-out screencap -p > hodinky1.png`.
3. Vydání pro hodinky se nahrává do zvláštní stopy: v Testování nebo Produkci přepni výběr stopy na **Jen Wear OS**
   → *Vytvořit vydání* → nahrát `wear-release.aab`.
4. Kontrola hodinek trvá déle (Google ověřuje kvalitu pro Wear OS). Aplikace v hodinkách potřebuje mhdGO v telefonu,
   což je v manifestu uvedené (`standalone=false`). Napiš to i do popisu.

## 8. Záznam v obchodě (Rozšiřte uživatelskou základnu → Záznam v obchodě)

- **Ikona** 512 × 512 PNG: `dist/play/ikona-512.png` (celý čtverec bez průhlednosti, zaoblení přidá Play sám).
- **Hlavní grafika** 1024 × 500: `dist/play/hlavni-obrazek.png`.
- **Snímky telefonu** (2–8, 9:16): `dist/play/telefon-1.png` … `telefon-8.png` (1080 × 1920): úvod, hledání, detail spojení,
  mapa, pan Linka, průlet trasou, Evropa, odjezdy ze zastávky.
- **7palcový tablet:** `tablet7-1.png` … `tablet7-5.png` (1920 × 1080). **10palcový tablet:** `tablet10-1.png` … `tablet10-5.png` (2560 × 1440).
- Rozkládací zařízení a video jsou volitelné.
- Snímky se dělají skriptem v prohlížeči z aktuální verze (`dist/web/index.html`); odpověď pana Linky na snímku
  je sestavená přesně z výsledku nástroje hledání spojení (skutečné spoje z jízdního řádu).
- Kategorie: **Mapy a navigace**. Štítky: Veřejná doprava, Jízdní řády.
- Kontakt: e-mail (povinný, veřejný), web `https://mhdgo.vercel.app`.
- Zásady ochrany soukromí: `https://mhdgo.vercel.app/soukromi.html`.

**Krátký popis** (max. 80 znaků):
> Odjezdy, spojení a živé polohy MHD, autobusů a vlaků po celé ČR i v Evropě

**Úplný popis** (max. 4000 znaků):
> mhdGO je průvodce veřejnou dopravou po celé České republice: městská doprava, regionální autobusy i vlaky v jedné aplikaci. Spojení najde i do zahraničí a po Evropě.
>
> Odjezdy a spojení
> • Odjezdy z nejbližších zastávek podle polohy, se zpožděním tam, kde je k dispozici
> • Hledání spojení mezi zastávkami, obcemi, adresami i institucemi, s přestupy a pěšími úseky po chodnících
> • Dřívější a pozdější spoje, celý průběh spoje a výluky přímo u spojů
> • Sdílení cesty odkazem: příjemce ji sleduje živě i se zpožděním
>
> Mapa
> • Živé polohy vozidel ve 2D i 3D
> • Průlet trasou: animace celé cesty od zastávky až do cíle
> • Jízda vozidlem ve 3D (modely vozidel jsou ilustrační)
>
> Upozornění
> • Upozornění na odjezd, přestup a výstup s živým zpožděním
> • Chodí i při zavřené aplikaci, volitelně také přes aplikaci ntfy
>
> Pan Linka
> • AI rádce: zeptejte se textem nebo hlasem na spojení a odjezdy
> • Živý rozhovor: mluvte plynule a pan Linka odpovídá nahlas
> • Odpovědi vytváří umělá inteligence a mohou obsahovat chyby, důležité údaje si ověřte. Nevhodnou odpověď můžete nahlásit.
>
> Na ploše a na hodinkách
> • Widgety: oblíbené linky, odjezdy z okolí a oblíbené trasy
> • Aplikace pro hodinky Wear OS: odjezdy z okolí a oblíbené (potřebuje mhdGO v telefonu)
>
> Další
> • Offline režim: jízdní řády celé ČR a adresy ve stažených oblastech i bez signálu
> • Evropa: spojení s oficiálními daty jednotlivých států a odjezdy ze zastávek v zahraničí
> • Počasí podle místa
> • Účet je dobrovolný, slouží jen k synchronizaci oblíbených mezi zařízeními
> • Rozhraní ve 32 evropských jazycích
> • Bez reklam a bez sledování
>
> Data: jízdní řády CIS JŘ (Ministerstvo dopravy) a otevřená data organizátorů dopravy; živé polohy z veřejných zdrojů (Správa železnic, PID/Golemio, IDS JMK, ODIS a další); spojení v Evropě Transitous a otevřená data národních dopravců; mapy © OpenStreetMap a © Mapbox; počasí Open-Meteo.
>
> mhdGO není oficiální aplikací žádného dopravce ani organizátora dopravy. Jízdenky neprodává, odkazuje na prodej dopravců.

Anglický záznam (*Spravovat překlady → Přidat vlastní překlad → angličtina*) je volitelný. Krátký popis:
> Departures, journeys and live vehicles for Czech and European public transport

Nepoužívej loga dopravců (PID, ODIS, ČD…) ani slova jako „nejlepší“ či „č. 1“. Play je kvůli zavádějícím metadatům odmítá.

## 9. Obsah aplikace (Zásady → Obsah aplikace)

| Položka | Odpověď |
|---|---|
| Zásady ochrany soukromí | `https://mhdgo.vercel.app/soukromi.html` |
| Reklamy | Ne |
| Přístup k aplikaci | Všechny funkce jsou dostupné bez zvláštního přístupu. **Pokud je ve workeru nastavený `AI_CODE`**, zvol „Některé funkce jsou omezené“ a napiš kód a postup (*Pan Linka → zadat kód*). |
| Hodnocení obsahu | Dotazník IARC, kategorie *Nástroje, produktivita, komunikace a jiné*. Násilí, sex, hazard, nákupy: ne. Sdílení přesné polohy s ostatními uživateli: ano (odkaz na hledání z „Moje poloha“ ji obsahuje; věk to nemění). Komunikace mezi uživateli: ne. Na dotaz na AI/generovaný obsah odpověz ano (pan Linka). |
| Cílová skupina | Jen **18 a více**. Skupiny 13–15 i 16–17 Google v některých zemích počítá jako děti a pak by platily zásady pro rodiny (věkový filtr, žádná přesná poloha ani účet a AI pro děti bez souhlasu rodičů). Aplikaci můžou používat všichni, cílová skupina říká jen, pro koho je navržená. „Přitahuje neúmyslně děti?“ → Ne. |
| Zpravodajská aplikace | Ne |
| Vládní aplikace | Ne (popis výslovně říká, že nejde o oficiální aplikaci) |
| Finanční funkce | Aplikace žádné finanční funkce neposkytuje |
| Zdraví | Ne |
| Reklamní ID | Ne (aplikace ho nepoužívá, oprávnění `AD_ID` nemá) |
| Poloha na pozadí, služby v popředí, přesné budíky | Nic z toho aplikace nemá, prohlášení se nevyplňuje |

### Bezpečnost údajů (Data safety)

Obecné otázky: aplikace shromažďuje údaje **Ano** · šifrování při přenosu **Ano** · možnost požádat o smazání **Ano**
(URL `https://mhdgo.vercel.app/soukromi.html#smazani-uctu`) · účet lze vytvořit **Ano, e-mailem a heslem**.

| Typ údajů | Shromažďuje | Sdílí | Jen dočasně | Povinné | Účel |
|---|---|---|---|---|---|
| Poloha → přibližná | ano | ne | ano | volitelné | Funkce aplikace |
| Poloha → přesná | ano | ne | ano | volitelné | Funkce aplikace |
| Osobní údaje → e-mailová adresa | ano | ne | ne | volitelné | Správa účtu |
| Aktivita v aplikaci → historie vyhledávání v aplikaci | ano | ne | ano | volitelné | Funkce aplikace |
| Aktivita v aplikaci → jiný obsah vytvořený uživatelem (zprávy panu Linkovi) | ano | ne | ano | volitelné | Funkce aplikace |
| ID zařízení nebo jiná ID (token pro oznámení) | ano | ne | ne | volitelné | Funkce aplikace |

„Sdílí: ne“ platí proto, že služby, které data jen zpracovávají za aplikaci (Cloudflare, Firebase, Open-Meteo, mapy),
se podle Google za sdílení nepočítají. Uložená nahlášená odpověď AI se týká jen toho, kdo ji sám nahlásí.

## 10. Firebase a Google Play

- **Oznámení (FCM)** fungují i ve verzi z Play bez dalšího nastavení, pokud AAB vznikl s `google-services.json`
  (GitHub Actions nebo místně v `android/app/`). Worker `mhdgo-linka` musí mít tajemství `FCM_SA` (viz `worker/NASAZENI.md`).
- **Otisky klíče ve Firebase:** konzole Firebase → *Nastavení projektu → Vaše aplikace → cz.mhdgo.app → Přidat otisk*.
  Pro FCM nejsou potřeba. Pokud bys ale později přidal přihlašování Googlem nebo App Check, přidej SHA-256 výše
  (a když Play generoval vlastní klíč, i otisk z *Play Console → Integrita aplikace → Podpis aplikace*).
- **Propojení s Play** (volitelné): Firebase → *Nastavení projektu → Integrace → Google Play → Propojit*.
- **App Distribution** běží dál pro APK. Testeři z Firebase a z Play mají stejnou aplikaci (`cz.mhdgo.app`).
  Při stejném podpisovém klíči (krok 4) se aktualizují obojím.

## 11. Časté důvody zamítnutí a jak jim předejít

- **„Jen obal webu“ (minimální funkčnost):** v popisu a na snímcích ukaž widgety, oznámení a hodinky, tedy to, co web neumí.
- **Nefunkční odkaz na zásady** nebo **chybějící smazání účtu:** před odesláním otevři obě URL z bodu 9.
- **Generativní AI:** tlačítko *Nahlásit* je u každé odpovědi pana Linky. Při kontrole se na to Google může zeptat.
- **Metadata:** žádná cizí loga, žádné sliby přesnosti („100% přesné časy“).
- **Cílová úroveň API:** Play každý rok v srpnu zvedá minimální `targetSdk`. Když konzole upozorní na novou úroveň,
  stačí zvýšit `compileSdk`/`targetSdk` v obou `build.gradle`, sestavit a otestovat.

## 12. Servery (Cloudflare)

Postup nasazení workerů `mhdgo-live` (živé polohy, výluky) a `mhdgo-linka` (pan Linka, účty, oznámení, překlad,
nahlášení odpovědí) je v `worker/NASAZENI.md`.
