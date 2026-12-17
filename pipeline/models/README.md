# 3D modely vozidel pro mapu

Zdrojové modely (Sketchfab, CC BY 4.0 – viz `models/CREDITS.md`) se stáhnou ručně ze Sketchfabu jako GLB.
`proc.mjs` je vystředí, otočí (předek na +Z), převede na metry, zjednoduší a obarví podle dopravce:

    npm i @gltf-transform/core@4 @gltf-transform/functions@4 @gltf-transform/extensions@4 meshoptimizer sharp
    node proc.mjs <vstup.glb> <výstup.glb> <měřítko> <otočení°> <poměr zjednodušení> <max textura> <chyba> [geo|flat] [nátěr.json]

Použité parametry:

    bus*.glb        Urbino 12      1     0    0.5   256  0.0005  ''   liv/bus-<nátěr>.json
    bus-regio.glb   Citaro         1     0    0.5   256  0.0005  ''   liv/bus-regio-std.json
    trol*.glb       Trollino 12    0.905 0    0.015 256  0.012   flat liv/trol-<nátěr>.json
    tram.glb        Tatra T3       0.94  270  0.08  512  0.003   geo  tram.json
    tram-ostrava    Tatra T3       0.94  270  0.08  512  0.003   geo  liv/tram-ostrava.json
    train*.glb      EJ 675         1     0    1     256  0.0005  ''   liv/train-<nátěr>.json

Mapbox čte jen oddělené (ne prokládané) atributy vrcholů – proto `VertexLayout.SEPARATE`.
V mapě je natočení `(směr jízdy + 180) % 360` (předek modelu míří při 0° na jih).

Trolejbus se zvednutými sběrači (pod trolejí; úhel 22°) vznikne z hotového modelu:

    node polesup.mjs trol.glb trol-up.glb 22          # stejně -brno, -ostrava

V mapě se `-up` použije, když je vozidlo do ~25 m od trolejového vedení z OpenStreetMap
(`data/trolej.json` z `pipeline/trolej.py`, cesty s `trolley_wire=yes`).
