# mhdGO pro Android

Malá aplikace, která v sobě otevírá webové mhdGO (https://mhdgo.vercel.app) a přidává to, co web na telefonu neumí:

- **widgety na plochu**: *Oblíbené linky*, *Odjezdy z okolí*, *Oblíbené trasy*
  (data jim předává webová aplikace přes `window.MhdGoAndroid.setWidgetData` – odjezdy podle jízdního řádu na ~30 h dopředu;
  widget je každou minutu, když je telefon vzhůru, přepočítá a odjeté spoje vynechá)
- **upozornění na spojení** jako oznámení systému (WebView neumí web push) – `alertSet` / `alertCancel` / `alertTest`.
  Oznámení „odjezd za 5 minut“ odpočítává čas (chronometr) a **samo zmizí** po odjezdu, resp. po příjezdu do cíle
  (`setTimeoutAfter`); budíky, jejichž čas už minul, se vůbec nepustí. Časy se posouvají o živé zpoždění, když ho web zná.
  Pro přesné časy je potřeba oprávnění „Budíky a připomenutí“ (Android 12+) – web nabídne tlačítko *Přesné časy → Povolit*;
  bez něj chodí oznámení s méně přesným budíkem (a zpřesní je zprávy přes Firebase).
- **sdílení** přes systémové „Sdílet“ (`share`)
- **hodinky (Wear OS)** – samostatná aplikace ve složce `wear/`: *Odjezdy z okolí* (nejbližší zastávky podle polohy
  hodinek, za kolik minut, se zpožděním) a *Oblíbené* (linky a trasy jako v telefonu). Data posílá telefon přes Wear OS
  Data Layer (`WearSync` → `/mhdgo/data`, JSON zabalený gzipem), hodinky si je uloží a ukazují je i offline (bez nových zpoždění).
  Kulaté i hranaté displeje, posun otočnou korunkou.

Úpravy webu se v aplikaci projeví samy (načítá se živý web), nové APK je potřeba jen při změně kódu v této složce.

## Sestavení

```
cd android
echo "sdk.dir=/cesta/k/android-sdk" > local.properties   # platforms;android-36 + build-tools
MHDGO_KEYSTORE=/cesta/mhdgo.jks MHDGO_KEYSTORE_PASS=… gradle assembleRelease
# → app/build/outputs/apk/release/app-release.apk      (telefon)
# → wear/build/outputs/apk/release/wear-release.apk     (hodinky)
gradle :app:bundleRelease :wear:bundleRelease           # balíčky AAB pro Google Play
```

Cílová verze je Android 16 (`compileSdk`/`targetSdk` 36): aplikace se kreslí pod systémové lišty a web se odsadí
o jejich výšku, gesto Zpět jde přes `OnBackInvokedCallback`. **Vydání na Google Play: [GOOGLE-PLAY.md](GOOGLE-PLAY.md).**

Aplikace v hodinkách má stejné `applicationId` (`cz.mhdgo.app`) a **musí být podepsaná stejným klíčem** jako aplikace
v telefonu – jinak si data nepředají. Bez obchodu Play se do hodinek instaluje přes ladění: v hodinkách
*Nastavení → Pro vývojáře → Ladění přes Wi-Fi*, pak v počítači `adb connect <ip:port>` a `adb install wear-release.apk`.

Podpisový klíč se **necommituje** (repozitář je veřejný). Aktualizace aplikace musí být podepsané stejným klíčem,
jinak ji Android nenainstaluje přes starou verzi.

## Firebase (projekt mhdgo-94411)

**App Distribution** – nové APK se testerům rozešle samo: workflow `.github/workflows/android.yml` při každé změně
ve složce `android/` sestaví APK pro telefon i hodinky (artefakt běhu *mhdgo-apk*) a telefonní nahraje do Firebase.

**Oznámení přes Firebase Cloud Messaging** – aplikace dál plánuje oznámení sama (přesné budíky, fungují i bez sítě)
a k tomu je server `mhdgo-linka` každou minutu obnovuje přes FCM se živým zpožděním. Každá zpráva nese čas, kdy má
oznámení zmizet, takže když další zprávy nepřijdou, nezůstane „odjezd za 5 minut“ viset. Zvuk zazní jen jednou,
i když budík a zpráva ze serveru přijdou zároveň.

Nastavení (jednorázově):

1. Konzole Firebase → projekt *mhdgo-94411* → *Přidat aplikaci* → Android, balíček `cz.mhdgo.app`
   → stáhnout `google-services.json` (do repozitáře ho **nedávat**, je v `.gitignore`).
2. *App Distribution* → Začít → *Testeři a skupiny* → skupina např. `testeri` s e-maily testerů.
3. *Nastavení projektu → Servisní účty → Vygenerovat nový soukromý klíč* (JSON). V Google Cloud Console → IAM
   tomuto účtu přidat roli **Firebase App Distribution Admin** (role pro FCM už má).
4. GitHub → *Settings → Secrets and variables → Actions*:
   - `MHDGO_KEYSTORE_B64` = `base64 -w0 mhdgo.jks`, `MHDGO_KEYSTORE_PASS` = heslo
   - `GOOGLE_SERVICES_JSON` = obsah `google-services.json`
   - `FIREBASE_APP_ID` = *ID aplikace* z nastavení projektu (`1:…:android:…`)
   - `FIREBASE_SERVICE_ACCOUNT` = obsah JSON klíče z bodu 3
   - v záložce *Variables*: `FIREBASE_GROUPS` = `testeri`
5. Worker oznámení: Cloudflare → *Workers & Pages → mhdgo-linka* → nasadit aktuální `worker/linka-worker.js`
   a v *Settings → Variables and Secrets* přidat tajemství (Secret) `FCM_SA` = stejný JSON klíč. Kontrola:
   `https://mhdgo-linka.prerekhu.workers.dev/push/stav` → `"fcm": true`.

Místní sestavení s FCM: položit `google-services.json` do `android/app/` a spustit `gradle assembleRelease`.
Bez něj se FCM v aplikaci vypne a oznámení chodí jen z budíků v telefonu.
