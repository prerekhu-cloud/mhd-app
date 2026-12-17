# mhdGO pro Android

Malá aplikace, která v sobě otevírá webové mhdGO (https://mhdgo.vercel.app) a přidává to, co web na telefonu neumí:

- **widgety na plochu**: *Oblíbené linky*, *Odjezdy z okolí*, *Oblíbené trasy*
  (data jim předává webová aplikace přes `window.MhdGoAndroid.setWidgetData` – odjezdy podle jízdního řádu na ~30 h dopředu;
  widget je každou minutu, když je telefon vzhůru, přepočítá a odjeté spoje vynechá)
- **upozornění na spojení** jako oznámení systému (WebView neumí web push) – `alertSet` / `alertCancel` / `alertTest`.
  Oznámení „odjezd za 5 minut“ odpočítává čas (chronometr) a **samo zmizí** po odjezdu, resp. po příjezdu do cíle
  (`setTimeoutAfter`); budíky, jejichž čas už minul, se vůbec nepustí. Časy se posouvají o živé zpoždění, když ho web zná.
  Pro přesné časy je potřeba oprávnění „Budíky a připomenutí“ (Android 12) – web nabídne tlačítko *Přesné časy → Povolit*.
- **sdílení** přes systémové „Sdílet“ (`share`)
- **hodinky (Wear OS)** – samostatná aplikace ve složce `wear/`: *Odjezdy z okolí* (nejbližší zastávky podle polohy
  hodinek, za kolik minut, se zpožděním) a *Oblíbené* (linky a trasy jako v telefonu). Data posílá telefon přes Wear OS
  Data Layer (`WearSync` → `/mhdgo/data`, JSON zabalený gzipem), hodinky si je uloží a ukazují je i offline (bez nových zpoždění).
  Kulaté i hranaté displeje, posun otočnou korunkou.

Úpravy webu se v aplikaci projeví samy (načítá se živý web), nové APK je potřeba jen při změně kódu v této složce.

## Sestavení

```
cd android
echo "sdk.dir=/cesta/k/android-sdk" > local.properties   # platforms;android-35 + build-tools
MHDGO_KEYSTORE=/cesta/mhdgo.jks MHDGO_KEYSTORE_PASS=… gradle assembleRelease
# → app/build/outputs/apk/release/app-release.apk      (telefon)
# → wear/build/outputs/apk/release/wear-release.apk     (hodinky)
```

Aplikace v hodinkách má stejné `applicationId` (`cz.mhdgo.app`) a **musí být podepsaná stejným klíčem** jako aplikace
v telefonu – jinak si data nepředají. Bez obchodu Play se do hodinek instaluje přes ladění: v hodinkách
*Nastavení → Pro vývojáře → Ladění přes Wi-Fi*, pak v počítači `adb connect <ip:port>` a `adb install wear-release.apk`.

Podpisový klíč se **necommituje** (repozitář je veřejný). Aktualizace aplikace musí být podepsané stejným klíčem,
jinak ji Android nenainstaluje přes starou verzi.
