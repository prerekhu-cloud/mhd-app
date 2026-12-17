# 3D modely vozidel

Modely pro 3D mapu mhdGO pocházejí ze Sketchfabu a jsou pod licencí
[Creative Commons Attribution 4.0](https://creativecommons.org/licenses/by/4.0/).
Pro mapu byly upraveny: vystředěny, otočeny, převedeny na skutečnou velikost v metrech,
zjednodušeny (méně trojúhelníků), zmenšeny textury, u tramvaje a trolejbusu odstraněn
interiér / nahrazeny textury barvami, zatmavena okna a upraven nátěr (barevné varianty podle
dopravce: `-praha` červeno-bílá, `-brno` červeno-krémová, `-ostrava` modro-bílá, `-rj` žlutá, `-arriva`
tyrkysová; bez přípony neutrální bílo-šedá, tramvaj červeno-krémová, vlak modro-bílý).
Trolejbus má navíc varianty `-up` se zvednutými sběrači (pod trolejí); bez `-up` jsou sběrače stažené
(úseky bez trolejí, jízda na baterie).
Postup zpracování je v `pipeline/models/` (gltf-transform, meshoptimizer, sharp).

| Soubor | Model | Autor | Zdroj |
|---|---|---|---|
| `bus*.glb` | Solaris Urbino 12 - Bus Simulator: Original | Villanueva-Jonatan-32621 (vj32621) | https://sketchfab.com/3d-models/solaris-urbino-12-bus-simulator-original-f860b1db3d464bb98a57d345214881d5 |
| `bus-regio.glb` | Mercedes-Benz Citaro - Bus Simulator: Original | Villanueva-Jonatan-32621 (vj32621) | https://sketchfab.com/3d-models/mercedes-benz-citaro-bus-simulator-original-6a5c6c970ab34a869c2be6b34c678aea |
| `trol*.glb` | 2025 Solaris Trollino 12 | tonielpro520 | https://sketchfab.com/3d-models/2025-solaris-trollino-12-5d29722e2f974c57ae6867bd7d548853 |
| `tram*.glb` | Tatra T3 | SimonStrikesBack | https://sketchfab.com/3d-models/tatra-t3-2c08e2e39ace45569c45a2fdbb4052c0 |
| `train*.glb` | EJ 675 Ukrzaliznytsia train | deriuhin | https://sketchfab.com/3d-models/ej-675-ukrzaliznytsia-train-16deeccb4dd34cba8ce7770cf73ab951 |
