# mhdGO pro Android

Malá aplikace, která v sobě otevírá webové mhdGO (https://mhdgo.vercel.app) a přidává to, co web na telefonu neumí:

- **widgety na plochu**: *Oblíbené linky*, *Odjezdy z okolí*, *Oblíbené trasy*
  (data jim předává webová aplikace přes `window.MhdGoAndroid.setWidgetData` – odjezdy podle jízdního řádu na ~30 h dopředu;
  widget je každou minutu, když je telefon vzhůru, přepočítá a odjeté spoje vynechá)
- **upozornění na spojení** jako oznámení systému (WebView neumí web push) – `alertSet` / `alertCancel` / `alertTest`
- **sdílení** přes systémové „Sdílet“ (`share`)

Úpravy webu se v aplikaci projeví samy (načítá se živý web), nové APK je potřeba jen při změně kódu v této složce.

## Sestavení

```
cd android
echo "sdk.dir=/cesta/k/android-sdk" > local.properties   # platforms;android-35 + build-tools
MHDGO_KEYSTORE=/cesta/mhdgo.jks MHDGO_KEYSTORE_PASS=… gradle assembleRelease
# → app/build/outputs/apk/release/app-release.apk
```

Podpisový klíč se **necommituje** (repozitář je veřejný). Aktualizace aplikace musí být podepsané stejným klíčem,
jinak ji Android nenainstaluje přes starou verzi.
