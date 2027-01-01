# mhdGO na Google Play: kompletní návod

Názvy v menu Play Console se občas mění a český překlad se může mírně lišit, proto je u hlavních kroků i anglický název.
Když položku nenajdeš, použij vyhledávání nahoře v konzoli.

| Kde jsi | Začni v části |
|---|---|
| Google aplikaci zamítl („Missing Source Link for Government Information“) | **A** |
| Zakládáš aplikaci od začátku | **B**, pak popořadě |
| Čekáš na produkci | **F** |
| Chceš nahrávat bez klikání v konzoli | **J** |

---

# A. Oprava zamítnutí

**Co vadilo:** popis uváděl údaje státu (CIS JŘ, Ministerstvo dopravy, Správa železnic), ale bez odkazů na zdroje.
Google chce v popisu funkční odkazy a dobře viditelné prohlášení, že aplikace nezastupuje úřad.
**Stačí opravit text.** Nový balíček AAB kvůli tomu není potřeba. Odvolání (Appeal) neposílej, to je pro toho,
kdo má pověření od úřadu nebo si myslí, že se Google zmýlil.

### A1. Nasaď nový web
1. Nahraj na Vercel `mhdgo-vercel.zip` stejně jako dřív.
2. Na telefonu otevři mhdGO → **Více → Nastavení** (nebo ikona posuvníků nahoře) → dole **O aplikaci**.
3. Zkontroluj tučnou větu „mhdGO není aplikací státu…“ a po klepnutí na **Zdroje** seznam odkazů.

### A2. Vyzkoušej odkazy
Otevři v prohlížeči **každý** odkaz z části *ZDROJE ÚDAJŮ* (text je v A3). Google požaduje funkční odkazy.
Když se některý neotevře, najdi správnou adresu stejné organizace a oprav ji. Řádek jen tak nemaž, pokud z něj aplikace bere data.

### A3. Vyměň popis
1. https://play.google.com/console → klikni na **mhdGO**.
2. Vlevo **Rozšiřte uživatelskou základnu (Grow users) → Přítomnost v obchodě (Store presence) → Záznamy v obchodě (Store listings)**.
3. U **výchozího záznamu (Default / Main store listing)** klikni na šipku nebo **Upravit**.
4. **Krátký popis:** smaž a vlož:
```
Nezávislá aplikace: odjezdy, spojení a živé polohy MHD, autobusů a vlaků
```
5. **Úplný popis:** klikni do pole, Ctrl+A, Delete, a vlož celý text (stejný je v `android/app/src/main/play/listings/cs-CZ/full-description.txt`):
```
UPOZORNĚNÍ: mhdGO je nezávislá aplikace. Není aplikací státu, ministerstva, kraje, obce ani dopravce a nezastupuje žádný úřad. Oficiální zdroje údajů jsou uvedené níže v části ZDROJE ÚDAJŮ.

mhdGO je průvodce veřejnou dopravou po celé České republice: městská doprava, regionální autobusy i vlaky v jedné aplikaci. Spojení najde i do zahraničí.

ODJEZDY A SPOJENÍ
• Odjezdy z nejbližších zastávek, se zpožděním tam, kde je k dispozici
• Spojení mezi zastávkami, obcemi, adresami i institucemi, s přestupy a pěšími úseky
• Dřívější a pozdější spoje, celý průběh spoje a výluky
• Sdílení cesty odkazem

MAPA
• Živé polohy vozidel ve 2D i 3D
• Průlet trasou a jízda vozidlem ve 3D (modely jsou ilustrační)

UPOZORNĚNÍ NA CESTU
• Odjezd, přestup a výstup s živým zpožděním

PAN LINKA
• AI rádce: zeptejte se textem nebo hlasem na spojení a odjezdy
• Odpovědi vytváří umělá inteligence a mohou obsahovat chyby, důležité údaje si ověřte. Nevhodnou odpověď můžete nahlásit.

NA PLOŠE A NA HODINKÁCH
• Widgety: oblíbené linky, odjezdy z okolí a oblíbené trasy
• Hodinky Wear OS: odjezdy z okolí a oblíbené (potřebuje mhdGO v telefonu)

DALŠÍ
• Offline jízdní řády a adresy ve stažených oblastech
• Počasí podle místa
• Účet je dobrovolný, slouží jen k synchronizaci oblíbených
• 32 evropských jazyků, bez reklam a bez sledování

ZDROJE ÚDAJŮ
Jízdní řády ČR:
• CIS JŘ, celostátní informační systém o jízdních řádech: https://portal.cisjr.cz/pub/
• Ministerstvo dopravy ČR: https://md.gov.cz/
• PID (Praha): https://pid.cz/o-systemu/opendata/
• IDS JMK (Jihomoravský kraj): https://www.idsjmk.cz/

Polohy vozidel, zpoždění a výluky:
• Správa železnic: https://www.spravazeleznic.cz/
• Golemio (Praha): https://golemio.cz/
• ODIS (Moravskoslezský kraj): https://www.odis.cz/
• IDOL (Liberecký kraj): https://www.iidol.cz/
• JIKORD (Jihočeský kraj): https://www.jikord.cz/
• IDZK (Zlínský kraj): https://www.idzk.cz/
• Doprava Ústeckého kraje: https://www.dopravaustecka.cz/
• IREDO (Královéhradecký a Pardubický kraj): https://www.oredo.cz/
• CestujOK (Olomoucký kraj): https://www.cestujok.cz/
• MHD Hradec Králové: https://www.dpmhk.cz/

Zahraničí:
• Transitous: https://transitous.org/sources/
• Norsko, Entur: https://entur.no/
• Londýn, Powered by TfL Open Data: https://tfl.gov.uk/info-for/open-data-users/
• Švýcarsko: https://transport.opendata.ch/
• Belgie, iRail: https://irail.be/

Mapy © OpenStreetMap a © Mapbox, počasí Open-Meteo.

Údaje jsou informativní, závazné jsou informace dopravců a organizátorů dopravy. Jízdenky mhdGO neprodává, odkazuje na prodej dopravců.
```
6. Klikni na **Uložit**.
7. Máš-li záznam i v jiném jazyce, musí mít odkazy a prohlášení také. Jinak ten překlad odeber.

### A4. Zkontroluj prohlášení o vládní aplikaci
**Zásady a programy (Policy and programs) → Obsah aplikace (App content) → Vládní aplikace (Government apps)**
→ u otázky, zda je aplikace vyvinutá vládou nebo jejím jménem, zvol **Ne** → **Uložit**.

### A5. Pošli ke kontrole
1. Vlevo **Přehled publikování (Publishing overview)**.
2. V části *Změny, které zatím nebyly odeslané ke kontrole* musí být záznam v obchodě a tvoje vydání.
3. Pokud tam vydání chybí: otevři svou stopu (**Testování a vydání → …**) → **Upravit vydání** nebo **Vytvořit vydání** →
   **Přidat z knihovny (Add from library)** → vyber už nahraný balíček → **Další → Uložit**. Pak se vrať do přehledu.
4. Klikni na **Odeslat změny ke kontrole (Send changes for review)** a potvrď.
5. Výsledek přijde e-mailem, může to trvat i několik dní. Stav vidíš v *Přehledu publikování* a v *Zásady a programy → Stav zásad (Policy status)*.

### A6. Když to zamítnou znovu
Otevři *Stav zásad → podrobnosti* a podívej se, **kterou** část označili (popis, snímek, aplikaci). Oprav ji a pošli znovu.
Jsou-li odkazy i prohlášení v pořádku, klikni na **Odvolat se (Submit an appeal)** a vlož:
```
mhdGO is an independent public transport app. It is not affiliated with any government entity and does not provide government services. The full description starts with a clear disclaimer and contains the section "ZDROJE ÚDAJŮ" with direct links to the original official sources, including the Czech Ministry of Transport (https://md.gov.cz/) and the national timetable system CIS JŘ (https://portal.cisjr.cz/pub/). The same disclaimer and links are in the app: Více (More) > Nastavení (Settings) > O aplikaci (About) > Zdroje (Sources). Please review the listing again.
```

---

# B. Příprava a založení aplikace

### B1. Soubory

| Soubor | K čemu |
|---|---|
| `app-release.aab` | telefon |
| `wear-release.aab` | hodinky |
| `mhdgo-play-grafika.zip` | ikona, hlavní grafika a snímky |

AAB sestaví GitHub, ale **jen když má uložená tajemství z kroku J3**. Bez nich běh skončí zeleně, ale nic nesestaví.
Potom: **Actions → Aplikace pro Android → poslední běh → Artifacts → mhdgo-aab-google-play**. Když tam Artifacts nejsou, tajemství chybí.
Oznámení přes Firebase v balíčku fungují, jen když je uložené i `GOOGLE_SERVICES_JSON`.

Zkontroluj, že se v anonymním okně otevře `https://mhdgo.vercel.app/soukromi.html` i `https://mhdgo.vercel.app/soukromi.html#smazani-uctu`.

### B2. Účet vývojáře
1. https://play.google.com/console/signup → přihlas se účtem Google → **Osobní účet**.
2. Vyplň jméno vývojáře (vidí ho všichni), adresu, telefon a kontaktní e-mail. Zaplať jednorázově 25 USD.
3. Dokonči ověření totožnosti, telefonu a e-mailu podle výzev na úvodní stránce konzole.

### B3. Vytvoření aplikace
**Domovská stránka → Vytvořit aplikaci (Create app)**

| Pole | Co zadat |
|---|---|
| Název aplikace | `mhdGO – spojení a odjezdy` |
| Výchozí jazyk | čeština – cs-CZ |
| Aplikace nebo hra | Aplikace |
| Zdarma nebo placená | Zdarma |
| Prohlášení | zaškrtnout všechna |

→ **Vytvořit aplikaci**.

---

# C. Obsah aplikace

**Zásady a programy → Obsah aplikace (App content)**. U každé položky klikni na **Zahájit prohlášení**, vyplň a **Uložit**.

| Položka | Co vyplnit |
|---|---|
| Zásady ochrany soukromí | `https://mhdgo.vercel.app/soukromi.html` |
| Reklamy | **Ne**, aplikace neobsahuje reklamy |
| Přístup k aplikaci | **Všechny funkce jsou dostupné bez omezení.** Jen když je ve workeru nastavený `AI_CODE`, zvol „omezené“, napiš kód a postup *Pan Linka → zadat kód*. |
| Hodnocení obsahu | viz C1 |
| Cílová skupina | jen **18 a více**; „mohla by neúmyslně přitahovat děti?“ → **Ne** |
| Bezpečnost údajů | viz C2 |
| Reklamní ID | **Ne** |
| Vládní aplikace | **Ne** |
| Finanční funkce | **Moje aplikace neposkytuje žádné finanční funkce** |
| Zdraví | **Aplikace nemá zdravotní funkce** |
| Zpravodajská aplikace (když se zobrazí) | **Ne** |

Cílová skupina 18+ nikomu nebrání aplikaci používat. U mladších skupin platí přísnější zásady pro rodiny.

### C1. Hodnocení obsahu
1. **Spustit dotazník** → zadej svůj e-mail → kategorie **Nástroje, produktivita, komunikace a jiné** → souhlas → **Další**.
2. Násilí, strach, sexualita, vulgarity, drogy, hazard, digitální nákupy: **Ne**.
3. Komunikace nebo výměna obsahu mezi uživateli: **Ne**.
4. Sdílení polohy s ostatními uživateli: **Ano** (odkaz na hledání z „Moje poloha“ obsahuje souřadnice).
5. Generativní AI, pokud se dotazník ptá: **Ano** (pan Linka).
6. **Uložit → Další → Odeslat**.

### C2. Bezpečnost údajů (Data safety)
**Úvodní otázky**

| Otázka | Odpověď |
|---|---|
| Shromažďuje nebo sdílí aplikace požadované typy údajů? | Ano |
| Šifrují se všechny údaje při přenosu? | Ano |
| Způsob vytvoření účtu | Uživatelské jméno a heslo (e-mail + heslo) |
| Odkaz pro smazání účtu | `https://mhdgo.vercel.app/soukromi.html#smazani-uctu` |
| Lze požádat o smazání údajů? | Ano |

**Zaškrtni tyto typy** a u každého vyplň: *Shromažďováno* ano, *Sdíleno* ne, *Uživatelé si mohou vybrat* (volitelné).

| Typ | Zpracováno jen dočasně | Účel |
|---|---|---|
| Poloha → Přibližná poloha | Ano | Funkce aplikace |
| Poloha → Přesná poloha | Ano | Funkce aplikace |
| Osobní údaje → E-mailová adresa | Ne | Správa účtu |
| Zvukové soubory → Hlasové nebo zvukové záznamy | Ano | Funkce aplikace |
| Aktivita v aplikaci → Historie vyhledávání v aplikaci | Ano | Funkce aplikace |
| Aktivita v aplikaci → Jiný obsah vytvořený uživateli | **Ne** (nahlášený dotaz panu Linkovi se ukládá) | Funkce aplikace |
| ID zařízení nebo jiná ID | Ne | Funkce aplikace |

→ **Další → zkontrolovat náhled → Uložit**.

### C3. Služba v popředí (od verze 5)
Od kódu verze 5 aplikace během hlídané cesty používá službu v popředí. Google k ní chce prohlášení, jinak vydání nepustí.
Položka se objeví až po nahrání balíčku s tímto oprávněním.
**Zásady a programy → Obsah aplikace → Oprávnění služeb v popředí (Foreground service permissions) → Zahájit**

1. Typ: **Zvláštní použití (Special use)**.
2. Popis funkce:
```
The user taps the bell on a public transport connection to be reminded about it. From the first reminder until arrival, the app shows an ongoing notification with a live countdown to departure, transfer and arrival, including current delays. The user can stop it at any time with the "Vypnout upozornění" button in the notification.
```
3. Dopad, když se úloha odloží nebo přeruší:
```
The reminder would arrive late or show an outdated time, and the user would miss the vehicle. No other foreground service type covers a live trip countdown.
```
4. Odkaz na video: natoč na telefonu obrazovku (hledání → zvoneček → zapnout → zavřít aplikaci → oznámení s odpočtem), nahraj na YouTube jako **neveřejné (unlisted)** a vlož odkaz.
5. **Uložit**.

---

# D. Záznam v obchodě

### D1. Kategorie a kontakt
**Rozšiřte uživatelskou základnu → Přítomnost v obchodě → Nastavení obchodu (Store settings)**
1. Kategorie aplikace → **Upravit** → Aplikace, **Mapy a navigace** → štítky podle nabídky (doprava, navigace) → **Uložit**.
2. Kontaktní údaje → **Upravit** → e-mail (**bude veřejný**), telefon nech prázdný, web `https://mhdgo.vercel.app` → **Uložit**.

### D2. Texty a obrázky
**Přítomnost v obchodě → Záznamy v obchodě → výchozí záznam**

| Pole | Co vložit |
|---|---|
| Název | `mhdGO – spojení a odjezdy` |
| Krátký a úplný popis | texty z **A3** |
| Ikona | `ikona-512.png` |
| Hlavní grafika | `hlavni-obrazek.png` |
| Snímky telefonu | `telefon-1.png` až `telefon-8.png` |
| 7palcový tablet | `tablet7-1.png` až `tablet7-5.png` |
| 10palcový tablet | `tablet10-1.png` až `tablet10-5.png` |
| Wear OS (po kroku G) | `hodinky-1.png` až `hodinky-6.png`, **ne** `hodinky-prehled.png` |
| Video | prázdné |

→ **Uložit**. Nepřidávej loga dopravců ani úřadů a slova jako „oficiální“, „nejlepší“ nebo „č. 1“.

---

# E. Podpis a interní test

### E1. Podpisový klíč: rozhodni před prvním vydáním
Pokud už máš v Play nahrané vydání, je rozhodnuto a tento krok přeskoč.

**Doporučeno je použít stávající `mhdgo.jks`**, aby šly APK z webu a verze z Play navzájem aktualizovat.
1. **Testování a vydání → Integrita aplikace → Podepisování aplikací Play → Nastavení** (nebo odkaz při vytváření prvního vydání).
2. Zvol **Použít jiný klíč → Exportovat a nahrát klíč z úložiště klíčů Java**.
3. Stáhni `pepk.jar` a šifrovací klíč a dej je do složky s `mhdgo.jks`.
4. Spusť příkaz, který konzole ukáže. Vypadá zhruba takto (heslo je v `HESLO.txt`):
```
java -jar pepk.jar --keystore=mhdgo.jks --alias=mhdgo --output=mhdgo-play.zip --include-cert --rsa-aes-encryption --encryption-key-path=encryption_public_key.pem
```
5. Nahraj `mhdgo-play.zip` → **Uložit**.

Kontrolní otisk SHA-256: `4E:77:1F:91:DE:87:2F:29:AF:ED:89:DC:38:C2:DB:9A:FA:A7:4B:82:20:63:6A:79:CA:0F:9E:41:A1:5B:5A:B8`

`mhdgo.jks` a heslo si zálohuj a nikomu neposílej.

### E2. Interní test
**Testování a vydání → Testování → Interní testování**
1. Karta **Testeři → Vytvořit seznam e-mailů** → název `Testeři mhdGO` → vlož účty Google → **Uložit**.
2. **Vytvořit nové vydání** → nahraj `app-release.aab`. Hlásí-li konzole, že kód verze už byl použit, zvol **Přidat z knihovny**.
3. Poznámky k verzi:
```
<cs-CZ>
První verze: odjezdy, spojení, živá mapa, upozornění, widgety a pan Linka.
</cs-CZ>
```
4. **Další → Uložit a publikovat**.
5. Na kartě *Testeři* zkopíruj odkaz, otevři ho v telefonu, přijmi pozvánku a nainstaluj aplikaci z Play.
6. Vyzkoušej hledání, polohu, upozornění, widget, pana Linku a tlačítko *Nahlásit*.

---

# F. Uzavřený test a produkce

Osobní účty založené po 13. 11. 2023 potřebují uzavřený test: **aspoň 12 přihlášených testerů nepřetržitě 14 dní**.

### F1. Uzavřený test
**Testování a vydání → Testování → Uzavřené testování → Alfa → Spravovat skupinu**
1. **Země/oblasti → Přidat** → přidej všechny země, odkud tester může být (jen s Českem se k testu z ciziny nikdo nedostane) → **Uložit**.
2. **Testeři** → vyber seznam nebo Skupinu Google → e-mail pro zpětnou vazbu → **Uložit**. Pozvi raději 15 až 20 lidí.
3. **Vydání → Vytvořit nové vydání → Přidat z knihovny** → **Další → Uložit**.
4. **Přehled publikování → Odeslat změny ke kontrole**.
5. Po schválení pošli testerům tento text s odkazem z karty *Testeři*:
```
Ahoj, testuji aplikaci mhdGO pro veřejnou dopravu. Otevři prosím odkaz, klikni na „Stát se testerem“ a nainstaluj ji z Google Play. Aspoň 14 dní zůstaň přihlášený a aplikaci občas použij. Co nefunguje, mi napiš.
```
   Anglicky pro vývojáře a lidi z ciziny:
```
Hi, I'm testing youGO, a public transport app (Czechia and Europe). Please open the link, tap "Become a tester" and install it from Google Play. Stay opted in for at least 14 days, use it now and then and tell me what doesn't work. Happy to test your app in return.
```
   **Kde testery najít:** rodina, spolužáci, kolegové a lidé z místních skupin o dopravě, potom vývojáři, kteří si testují aplikace navzájem:
   https://groups.google.com/g/testers-community a https://groups.google.com/g/get12testers.
   Musí to být skuteční lidé, kteří aplikaci opravdu zkoušejí. Falešné účty by mohly vést k zamítnutí nebo zablokování účtu.
   Hodinky mají vlastní stopu testování: stejný seznam testerů přidej i u ní (vpravo nahoře **Jen Wear OS**).
6. Zapisuj si připomínky a co jsi podle nich opravil. Budeš to potřebovat v F2.

### F2. Žádost o produkci
**Hlavní panel (Dashboard) → Požádat o přístup k produkci (Apply for production)**. Odpovídej podle skutečnosti:

| Otázka | Co popsat |
|---|---|
| Jak jsi získal testery? | odkud je znáš, kolik jich bylo |
| Jak aplikaci používali? | které funkce zkoušeli a jak často |
| Jaká byla zpětná vazba? | konkrétní připomínky a kudy přišly |
| Pro koho aplikace je? | cestující veřejnou dopravou v Česku a po Evropě |
| Jakou má hodnotu? | odjezdy, spojení, živé polohy a upozornění na jednom místě |
| Co jsi změnil? | skutečné opravy během testu |
| Proč je připravená? | výsledky testu, počet pádů, vyřešené připomínky |

### F3. Vydání do produkce
**Testování a vydání → Produkce**
1. **Země/oblasti → Přidat** → Česko a další země, kde ji chceš nabízet.
2. **Vytvořit nové vydání → Přidat z knihovny** → poznámky k verzi → **Další**.
3. Oprav červené chyby. Žlutá upozornění si přečti, vydání většinou neblokují.
4. **Uložit → Přehled publikování → Odeslat změny ke kontrole**.
5. Je-li zapnuté **Spravované publikování**, klikni po schválení ještě na **Publikovat změny**. Jinak aplikace vyjde sama.

---

# G. Hodinky

1. **Testování a vydání → Pokročilá nastavení → Typy zařízení (Form factors) → Přidat typ zařízení → Wear OS**.
2. Ve výchozím záznamu nahraj snímky hodinek (tabulka D2) → **Uložit**.
3. V *Typech zařízení* u Wear OS klikni na **Spravovat** a odsouhlas podmínky kontroly.
4. Otevři stopu testování nebo produkce, vpravo nahoře přepni typ zařízení na **Jen Wear OS (Wear OS only)**.
5. **Vytvořit nové vydání** → `wear-release.aab` → **Další → Uložit → Přehled publikování → Odeslat změny ke kontrole**.

Doporučuji nejdřív dostat ven telefon a hodinky přidat potom. Případné zamítnutí hodinek pak telefon nezdrží.

---

# H. Další verze

- **Změna webu:** nahraj ZIP na Vercel. Nové AAB není potřeba.
- **Změna Android části:** použij část J (kód verze zadáš při spuštění), nebo ručně zvyš `versionCode` v `android/app/build.gradle` (teď 5, příště 6) nebo `android/wear/build.gradle` (teď 100006, příště 100007),
  nech balíček sestavit na GitHubu a vytvoř nové vydání.
- **Nový zdroj dat:** přidej jeho odkaz do popisu v Play i do aplikace (*O aplikaci → Zdroje*).
- **Firebase:** worker `mhdgo-linka` potřebuje tajemství `FCM_SA`, viz `worker/NASAZENI.md`.

Místní sestavení (`google-services.json` musí být v `android/app/`):
```
cd android
MHDGO_KEYSTORE=/cesta/mhdgo.jks MHDGO_KEYSTORE_PASS=… gradle :app:bundleRelease :wear:bundleRelease
```

# I. Časté problémy

| Hláška | Co udělat |
|---|---|
| Chybí zdroj vládních informací | část A |
| Kód verze už byl použit | Přidat z knihovny, nebo zvýšit `versionCode` |
| Neplatné zásady soukromí | nasadit ZIP na Vercel a otevřít odkaz v anonymním okně |
| Neúplná bezpečnost údajů | porovnat s C2 |
| AI obsah | v odvolání uvést, že každá odpověď pana Linky má tlačítko *Nahlásit* |
| Minimální funkčnost, „jen web“ | ukázat widgety, oznámení, offline režim a hodinky |
| Tlačítko pro produkci nejde použít | není splněno 12 testerů po 14 dní, viz hlavní panel |

---

# J. Nahrávání jedním tlačítkem z GitHubu

Nahrává plugin [Gradle Play Publisher](https://github.com/Triple-T/gradle-play-publisher). Nastavení uděláš jednou, potom stačí spustit workflow.
Aplikace už musí v konzoli existovat a mít tam ručně nahraný aspoň jeden balíček. Formuláře z části C, obrázky a první nastavení testerů se dál dělají v konzoli.

### J1. Servisní účet v Google Cloud
1. https://console.cloud.google.com → nahoře vyber projekt (může být ten od Firebase, `mhdgo-94411`).
2. Otevři https://console.cloud.google.com/apis/library/androidpublisher.googleapis.com → **Povolit (Enable)**.
3. **IAM a správa → Servisní účty (Service accounts) → Vytvořit servisní účet** → název `mhdgo-play` → **Vytvořit a pokračovat**.
4. Roli nevybírej, klikni na **Pokračovat → Hotovo**. Práva dostane až v Play Console.
5. Klikni na nový účet → **Klíče (Keys) → Přidat klíč → Vytvořit nový klíč → JSON → Vytvořit**. Stáhne se soubor.
6. Zkopíruj si e-mail účtu (`mhdgo-play@….iam.gserviceaccount.com`).

### J2. Práva v Play Console
1. Domovská stránka konzole → **Uživatelé a oprávnění (Users and permissions) → Pozvat nové uživatele**.
2. Vlož e-mail servisního účtu.
3. **Oprávnění k aplikacím → Přidat aplikaci → mhdGO → Použít** a zaškrtni:
   - Zobrazit informace o aplikaci (View app information)
   - Vydávat aplikace do testovacích stop (Release apps to testing tracks)
   - Spravovat přítomnost v obchodě (Manage store presence)
   - Vydávat do produkce (Release to production), jen pokud chceš z GitHubu vydávat i produkci
4. **Pozvat uživatele → Odeslat pozvánku**. Oprávnění na úrovni celého účtu ani správce nedávej.

### J3. Tajemství v GitHubu
1. Repozitář → **Settings → Secrets and variables → Actions → New repository secret**.
2. Název `PLAY_SERVICE_ACCOUNT`, hodnota je **celý obsah** staženého JSON → **Add secret**.
3. Stažený soubor potom smaž. Nikdy ho nedávej do repozitáře ani neposílej, kdo ho má, může měnit tvoji aplikaci.

Na *zkoušku spojení*, *popis* a *posun vydání* stačí tohle jedno. Pro **nový balíček** přidej stejným způsobem ještě:

| Název | Hodnota |
|---|---|
| `MHDGO_KEYSTORE_B64` | soubor `mhdgo.jks` převedený na text (příkaz níže) |
| `MHDGO_KEYSTORE_PASS` | heslo z `HESLO.txt` (jen text za „Heslo:“) |
| `GOOGLE_SERVICES_JSON` | celý obsah `google-services.json` z Firebase, pro oznámení |

Převod klíče, výsledek se rovnou zkopíruje do schránky:
```
Windows (PowerShell):  [Convert]::ToBase64String([IO.File]::ReadAllBytes("mhdgo.jks")) | Set-Clipboard
Mac:                   base64 -i mhdgo.jks | pbcopy
```

### J4. Spuštění
**Actions → Nahrát na Google Play → Run workflow**, vyber *Co udělat* a klikni na zelené **Run workflow**.

| Co udělat | Co ještě vyplnit | Výsledek |
|---|---|---|
| zkouška spojení | nic | ověří přístup a vypíše název z obchodu, nic nezmění |
| popis v obchodě | nic | nahraje krátký a úplný popis, název, video a obrázky nechá |
| telefon: nový balíček | stopa, kód (např. `6`, vždy vyšší než minule), poznámky | sestaví, podepíše a nahraje |
| hodinky: nový balíček | stopa, kód (např. `100007`), poznámky | totéž pro hodinky, až po části G |
| posunout vydání do jiné stopy | odkud, cílová stopa | např. z `internal` do `alpha` bez nového sestavení |

Stopy: `internal` = interní test, `alpha` = uzavřený test, `beta` = otevřený test, `production` = produkce. U hodinek workflow místo `alpha` samo použije stopu `Hodinky1`.

**Oprava zamítnutí touto cestou:** *zkouška spojení* → *popis v obchodě* → v konzoli A4 (vládní aplikace **Ne**) → **Přehled publikování → Odeslat změny ke kontrole**.
Po zamítnutí Google většinou nedovolí odeslat změny ke kontrole automaticky, proto je tohle poslední kliknutí potřeba.

### J5. Když běh skončí chybou

| Hláška | Co udělat |
|---|---|
| Chybí tajemství PLAY_SERVICE_ACCOUNT | J3 |
| 401 / 403, `The caller does not have permission` | práva z J2, nová práva se mohou projevit až za několik hodin |
| `API has not been used` / `is disabled` | J1, krok 2 |
| `Version code … has already been used` | zadat vyšší kód |
| `Only releases with status draft may be created on draft app` | aplikace ještě nebyla vydaná: zvolit stav `draft` a vydání dokončit v konzoli |
| Zmínka o `FOREGROUND_SERVICE` | vyplnit C3 |
| `Track not found` u hodinek | nejdřív přidat Wear OS podle části G |
| Posun vydání selže | zkontroluj, že ve stopě *odkud* nějaké vydání je |

---

Pravidla Google: [vládní informace](https://support.google.com/googleplay/android-developer/answer/9514050),
[testování u nových osobních účtů](https://support.google.com/googleplay/android-developer/answer/14151465).
