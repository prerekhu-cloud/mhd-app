/* ===== mhdGO – sdílené jádro pro velkou aplikaci i verzi bez mapy =====
 Hledání zastávek a adres, živé zpoždění spojů (odjezdy i spojení), plánování, pěší trasy, počasí, Moje místa.
 Hostitel (aplikace) nastaví C.me() – poloha uživatele, C.locate() – zjištění polohy a C.ctx() – co má otevřené. */
(function(){
 const D = MG.D, LV = MG.live;
 const C = MG.core = {me: () => null, locate: async () => null, ctx: () => ({})};
 C.clk = () => { const P = MG.pragueParts(MG.now()); return {P, ymd: P.ymd, day: D.dayIdx(P.ymd), m: P.h * 60 + P.mi + P.s / 60, s: (P.h * 60 + P.mi) * 60 + P.s}; };
 C.fmtDur = m => { m = Math.round(m); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + (m % 60) + ' min' : ''); };
 /* doba chůze stejně jako ve vyhledávání spojení (vzdušná čára × 1,3, 1,1 m/s, nahoru) – všude stejné číslo */
 C.walkMin = d => Math.max(1, Math.ceil(d * 1.3 / 66));
 C.mePoint = async () => { const me = C.me() || await C.locate(); return me ? {kind: 'me', name: 'Moje poloha', lat: me.lat, lon: me.lon} : null; };
 C.refPt = () => { const m = C.me(); if (m) return m; const c = C.ctx().center; return c || {lat: 49.8, lon: 15.5}; };

 /* ---------- Moje místa (sdílená s mapovou verzí: klíč favs) ---------- */
 C.FAV_IC = {'Domů': 'fa-house', 'Práce': 'fa-briefcase', 'Škola': 'fa-graduation-cap'};
 C.favs = () => MG.store.get('favs', []) || [];
 C.saveFavs = F => { MG.store.set('favs', F); MG.emit('favs'); };
 C.addFav = (pt, label) => {
  const F = C.favs(); label = (label || pt.name || 'Místo').trim();
  const o = {label, name: pt.name, lat: +(+pt.lat).toFixed(6), lon: +(+pt.lon).toFixed(6), icon: C.FAV_IC[label] || pt.icon || 'fa-star'};
  if (pt.st != null) o.st = pt.st;
  const i = F.findIndex(f => f.label === label); if (i >= 0) F[i] = o; else F.push(o);
  C.saveFavs(F); const k = 'Uloženo do Mých míst: {0}'; MG.toast((MG.t ? MG.t(k) : k).replace('{0}', label));
 };

 /* ---------- zastávky a adresy ---------- */
 /* zastávky podle názvu; bližší k ref (druhý konec cesty, jinak poloha uživatele) mají přednost –
    se skutečným bodem silně (logaritmicky podle vzdálenosti), bez něj jen slabě */
 C.findStops = async (q, n, ref0) => {
  const idx = await D.loadIdx(); const f = MG.fold(q); if (!f) return [];
  const real = !!(ref0 || C.me() || C.ctx().center), ref = ref0 || C.refPt();
  const words = f.split(' '), out = [];
  for (const s of idx) {
   let sc = 0; const last = s.f.split(' ').slice(-words.length).join(' ');
   if (s.f === f || last === f) sc = 7; else if (s.f.startsWith(f)) sc = 6; else if (s.f.includes(' ' + f)) sc = 4; else if (words.every(w => s.f.includes(w))) sc = 2; else continue;
   if (s.m & 1) sc += .5; if (s.m & 6) sc += .4;
   const d = MG.dist(ref.lat, ref.lon, s.lat, s.lon);
   out.push([sc - (real ? Math.log10(1 + d / 1500) * 1.6 : d / 120000), s]);
  }
  out.sort((a, b) => b[0] - a[0]);
  return out.slice(0, n || 8).map(x => x[1]);
 };
 /* adresy a místa: Photon (komoot), při výpadku jednou znovu a pak Nominatim (OSM) – jen jako záloha, nejvýš 1 dotaz za s.
    Vrací pole; když nejde ani jeden zdroj, má pole příznak failed. */
 const geoCache = new Map(); let nomAt = 0;
 const tfetch = async (u, ms) => { const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms); try { const r = await fetch(u, {signal: ctl.signal}); if (!r.ok) throw Error('HTTP ' + r.status); return await r.json(); } finally { clearTimeout(t); } };
 const uniq = a => a.filter(Boolean).filter((x, i, A) => A.indexOf(x) === i);
 /* druh místa z OSM značek: ikona a krátký popis (škola, úřad, park…) */
 const KIND = [
  [/^amenity:(university)$/, 'fa-graduation-cap', 'vysoká škola'], [/^amenity:(college)$/, 'fa-graduation-cap', 'škola'],
  [/^amenity:(school)$|^building:school$/, 'fa-school', 'škola'], [/^amenity:(kindergarten|childcare)$|^building:kindergarten$/, 'fa-school', 'mateřská škola'],
  [/^(amenity|building):dormitory$/, 'fa-bed', 'kolej'],
  [/^amenity:(townhall|courthouse)$|^office:(government|employment_agency|tax_advisor)$|^building:(government|public|civic)$/, 'fa-landmark', 'úřad'],
  [/^amenity:(hospital|clinic|doctors|dentist|pharmacy)$|^healthcare:/, 'fa-hospital', 'zdravotnictví'],
  [/^leisure:(park|garden|nature_reserve|dog_park)$|^boundary:protected_area$/, 'fa-tree', 'park'],
  [/^leisure:(sports_centre|stadium|swimming_pool|pitch|ice_rink|fitness_centre|water_park)$/, 'fa-futbol', 'sport'],
  [/^amenity:(library)$/, 'fa-book', 'knihovna'], [/^amenity:(theatre|arts_centre)$/, 'fa-masks-theater', 'divadlo'], [/^amenity:(cinema)$/, 'fa-film', 'kino'],
  [/^tourism:(museum|gallery|attraction|viewpoint|zoo)$|^historic:/, 'fa-landmark-dome', 'památka a výlet'], [/^tourism:(hotel|hostel|guest_house|motel)$/, 'fa-bed', 'ubytování'],
  [/^amenity:(police)$/, 'fa-shield-halved', 'policie'], [/^amenity:(post_office)$/, 'fa-envelope', 'pošta'],
  [/^amenity:(place_of_worship)$|^building:(church|chapel)$/, 'fa-church', 'kostel'],
  [/^landuse:cemetery$|^amenity:grave_yard$/, 'fa-cross', 'hřbitov'], [/^aeroway:aerodrome$/, 'fa-plane', 'letiště'], [/^amenity:fire_station$/, 'fa-fire-extinguisher', 'hasiči'],
  [/^amenity:(social_facility|nursing_home)$/, 'fa-hand-holding-heart', 'sociální služby'], [/^amenity:(community_centre|concert_hall|exhibition_centre|conference_centre|events_venue)$/, 'fa-people-roof', 'kultura'],
  [/^tourism:(camp_site)$/, 'fa-campground', 'kemp'], [/^tourism:(theme_park|aquarium)$/, 'fa-landmark-dome', 'památka a výlet'], [/^building:train_station$/, 'fa-train', 'nádraží'],
  [/^amenity:(driving_school|music_school)$/, 'fa-school', 'škola'],
  [/^shop:|^amenity:(marketplace)$/, 'fa-bag-shopping', 'obchod'], [/^amenity:(restaurant|cafe|pub|bar|fast_food)$/, 'fa-mug-saucer', 'restaurace'],
  [/^(office|craft|industrial|man_made|landuse):/, 'fa-building', 'firma']
 ];
 /* zastávky máme vlastní a drobnosti (stojany kol, nabíječky, parkoviště…) nikdo nehledá */
 const SKIP = /^(highway:(bus_stop|platform|street_lamp|crossing|traffic_signals)|public_transport:.*|railway:(station|halt|tram_stop|platform|stop|subway_entrance|level_crossing|crossing|switch|signal|buffer_stop)|amenity:(bus_station|bicycle_rental|bicycle_parking|charging_station|parking|parking_entrance|parking_space|motorcycle_parking|vending_machine|bench|waste_basket|waste_disposal|recycling|atm|telephone|post_box|toilets|shelter|drinking_water|taxi|car_sharing|bicycle_repair_station|hunting_stand|clock|fountain|parcel_locker)|power:.*|barrier:.*|aerialway:.*)$/;
 const kindOf = p => {
  const tag = p.osm_key + ':' + p.osm_value;
  for (const [re, ic, what] of KIND) if (re.test(tag)) return {ic, what};
  if (p.housenumber && (p.osm_key === 'place' || p.osm_key === 'building' || !p.name)) return {ic: 'fa-house', what: 'adresa'};
  if (p.osm_key === 'highway' || p.type === 'street') return {ic: 'fa-road', what: 'ulice'};
  if (p.osm_key === 'place' || /^(city|district|locality)$/.test(p.type || '')) return {ic: 'fa-city', what: /^(city|town|village)$/.test(p.osm_value) ? 'obec' : /^(suburb|quarter|neighbourhood|hamlet|isolated_dwelling)$/.test(p.osm_value) ? 'část obce' : ''};
  return {ic: 'fa-location-dot', what: ''};
 };
 /* české názvy cizích měst → místní (Photon zná jen místní, anglické a pár dalších názvů; Nominatim zná i české) */
 const EXO = {viden: 'Wien', vidni: 'Wien', bratislava: 'Bratislava', krakov: 'Kraków', varsava: 'Warszawa', vratislav: 'Wrocław', katovice: 'Katowice', opoli: 'Opole', ratibor: 'Racibórz', hlivice: 'Gliwice',
  gdansk: 'Gdańsk', stetin: 'Szczecin', poznan: 'Poznań', lodz: 'Łódź', budapest: 'Budapest', drazdany: 'Dresden', lipsko: 'Leipzig', berlin: 'Berlin', mnichov: 'München', norimberk: 'Nürnberg', rezno: 'Regensburg',
  pasov: 'Passau', zhorelec: 'Görlitz', zitava: 'Zittau', kamenice: 'Chemnitz', bamberk: 'Bamberg', hamburk: 'Hamburg', brema: 'Bremen', 'koln nad rynem': 'Köln', kolin: 'Köln', cachy: 'Aachen', frankfurt: 'Frankfurt am Main',
  linec: 'Linz', salcburk: 'Salzburg', 'styrsky hradec': 'Graz', innsbruck: 'Innsbruck', 'sankt polten': 'Sankt Pölten', korneuburg: 'Korneuburg', kosice: 'Košice', zilina: 'Žilina',
  lublan: 'Ljubljana', zahreb: 'Zagreb', belehrad: 'Beograd', bukurest: 'București', sofie: 'София', ateny: 'Athens', rim: 'Roma', milan: 'Milano', benatky: 'Venezia', florencie: 'Firenze', neapol: 'Napoli',
  terst: 'Trieste', turin: 'Torino', janov: 'Genova', parize: 'Paris', pariz: 'Paris', londyn: 'London', brusel: 'Bruxelles', antverpy: 'Antwerpen', amsterodam: 'Amsterdam', haag: 'Den Haag',
  curych: 'Zürich', zeneva: 'Genève', basilej: 'Basel', kodan: 'København', stockholm: 'Stockholm', oslo: 'Oslo', helsinky: 'Helsinki', lisabon: 'Lisboa', madrid: 'Madrid', barcelona: 'Barcelona', kyjev: 'Київ', lvov: 'Львів',
  vilnius: 'Vilnius', riga: 'Rīga', tallinn: 'Tallinn', dublin: 'Dublin', edinburgh: 'Edinburgh', bern: 'Bern', lucemburk: 'Luxembourg', monako: 'Monaco', bruggy: 'Brugge', gent: 'Gent', strasburk: 'Strasbourg', stuttgart: 'Stuttgart'};
 const exo = q => { const f = MG.fold(String(q).trim()); if (EXO[f]) return EXO[f]; const m = /^(\S+(?: \S+)?)(\s.*)$/.exec(f); return m && EXO[m[1]] ? EXO[m[1]] + m[2] : q; };
 const photonQ = async (q, n, ref, plain) => {
  /* bez parametru lang: Photon 1.x zrušil jazykové indexy a hodnotu „default“ odmítá (HTTP 400) – jazyk určí hlavička prohlížeče */
  /* Evropa zapnutá (MG.euOn): bez omezení na ČR – Photon řadí podle blízkosti k uživateli */
  const eu = !!(MG.euOn && MG.euOn());
  const u = MG.cfg.PHOTON + '?q=' + encodeURIComponent(eu ? exo(q) : q) + '&limit=' + (n + 5) + '&lat=' + ref.lat.toFixed(4) + '&lon=' + ref.lon.toFixed(4);
  const j = await tfetch(plain || eu ? u : u + '&bbox=12.09,48.55,18.86,51.06', 4000);
  const seen = new Set(), out = [];
  for (const f of (j.features || [])) {
   const p = f.properties || {};
   if (p.countrycode && p.countrycode !== 'CZ' && !eu) continue;
   if (eu) { const c = f.geometry && f.geometry.coordinates; if (!c || c[0] < -25 || c[0] > 45 || c[1] < 34 || c[1] > 72) continue; }
   if (SKIP.test(p.osm_key + ':' + p.osm_value)) continue;
   const city = p.city || p.town || p.village || '';
   const street = p.street ? p.street + (p.housenumber ? ' ' + p.housenumber : '') : (p.housenumber && !p.name ? city + ' ' + p.housenumber : '');
   const name = p.name || street || city || '';
   if (!name) continue;
   const k = MG.fold(name) + '|' + MG.fold(city) + '|' + (p.name ? MG.fold(p.street || '') : MG.fold(street));
   if (seen.has(k)) continue; seen.add(k);
   const kd = kindOf(p);
   out.push({kind: 'addr', addr: true, name, ic: kd.ic, what: kd.what,
    sub: uniq([p.name && street ? street : '', p.district || p.locality || '', city, p.countrycode && p.countrycode !== 'CZ' ? p.country || p.countrycode : '']).filter(x => x !== name).join(', '),
    lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0]});
   if (out.length >= n) break;
  }
  return out;
 };
 const nominatimQ = async (q, n) => {
  const wait = nomAt + 1100 - Date.now(); if (wait > 0) await new Promise(r => setTimeout(r, wait)); nomAt = Date.now();
  const eu = !!(MG.euOn && MG.euOn());
  const j = await tfetch('https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1' + (eu ? '' : '&countrycodes=cz') + '&accept-language=cs&limit=' + n + '&q=' + encodeURIComponent(q), 8000);
  return (j || []).map(x => { const a = x.address || {}, city = a.city || a.town || a.village || a.municipality || '', road = a.road || a.pedestrian || a.square || '', hn = a.house_number || '';
   const street = road ? road + (hn ? ' ' + hn : '') : hn ? city + ' ' + hn : '';
   const name = x.name && x.name !== road && x.name !== city ? x.name : street || city || String(x.display_name || '').split(',')[0];
   return {kind: 'addr', addr: true, name, sub: uniq([x.name && street && name !== street ? street : '', a.suburb || a.city_district || a.quarter || '', city]).filter(y => y !== name).join(', '), lat: +x.lat, lon: +x.lon}; }).filter(x => x.name && isFinite(x.lat));
 };
 /* záloha, když Photon nejde: geokódování Esri (bez klíče, výsledky se neukládají – jako v OpavaGO) */
 const AG_KIND = {PointAddress: ['fa-house', 'adresa'], StreetAddress: ['fa-house', 'adresa'], Subaddress: ['fa-house', 'adresa'], StreetName: ['fa-road', 'ulice'],
  Locality: ['fa-city', 'obec'], PostalLoc: ['fa-city', 'obec'], POI: ['fa-location-dot', '']};
 const arcgisQ = async (q, n, ref) => {
  const j = await tfetch('https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/findAddressCandidates?f=json&forStorage=false&langCode=CS' + (MG.euOn && MG.euOn() ? '' : '&sourceCountry=CZE') + '&maxLocations=' + n +
   '&outFields=Addr_type,PlaceName,Place_addr,City,Type&location=' + ref.lon.toFixed(4) + ',' + ref.lat.toFixed(4) + '&singleLine=' + encodeURIComponent(q), 4000);
  const seen = new Set();
  return (j.candidates || []).filter(c => c.location && isFinite(c.location.y) && c.score >= 75).map(c => {
   const a = c.attributes || {}, kd = AG_KIND[a.Addr_type] || ['fa-location-dot', ''], city = a.City || '';
   const head = String(c.address || '').split(',')[0].trim();
   const name = a.Addr_type === 'POI' && a.PlaceName ? a.PlaceName : head || a.PlaceName || city;
   const sub = uniq([a.Addr_type === 'POI' ? String(a.Place_addr || '').split(',')[0].trim() : '', city]).filter(x => x !== name).join(', ');
   return {kind: 'addr', addr: true, name, ic: kd[0], what: kd[1], sub, lat: c.location.y, lon: c.location.x};
  }).filter(x => { const k = MG.fold(x.name) + '|' + MG.fold(x.sub); if (!x.name || seen.has(k)) return false; seen.add(k); return true; });
 };
 /* první neprázdná odpověď z více zdrojů: další zdroj se spustí, když předchozí selže, vrátí nic nebo do `wait` ms neodpoví
    (pomalý Photon tak nebrzdí – za chvíli běží souběžně i Esri). null = všechny selhaly */
 const firstOk = (fns, wait) => new Promise(resolve => {
  let i = 0, left = fns.length, done = false, empty = null; const tm = [];
  const next = () => { if (done || i >= fns.length) return; const f = fns[i++]; Promise.resolve().then(f).then(fin, () => fin(null)); };
  const fin = v => {
   if (done) return;
   if (v && v.length) { done = true; tm.forEach(clearTimeout); resolve(v); return; }
   if (v) empty = v;
   if (--left === 0) { done = true; resolve(empty); } else next();
  };
  next(); for (let k = 1; k < fns.length; k++) tm.push(setTimeout(next, wait * k));
 });
 /* live = našeptávání při psaní: Photon a Esri (Nominatim našeptávání podle svých pravidel nedovoluje – jen dohledání po potvrzení) */
 C.geocode = async (q, n, ref0, live) => {
  n = n || 5; const ref = ref0 || C.refPt(), key = MG.fold(q) + '|' + n;
  if (geoCache.has(key)) return geoCache.get(key);
  const src = [() => photonQ(q, n, ref), () => arcgisQ(q, n, ref)];
  if (!live) src.push(() => nominatimQ(q, n));
  const out = await firstOk(src, 1200);
  if (!out) { const f = []; f.failed = true; return f; }
  if (out.length || !live) geoCache.set(key, out); if (geoCache.size > 200) geoCache.delete(geoCache.keys().next().value);
  return out;
 };
 /* místní rejstřík míst (pipeline/mista.py, data/mista/<okres>.json): instituce a ulice z OSM – návrhy hned, i bez internetu */
 const MI = new Map();
 C.loadMista = ok => {
  if (ok == null || ok < 0) return Promise.resolve(null);
  if (!MI.has(ok)) MI.set(ok, MG.fetchJSON('mista/' + ok + '.json').then(j => {
   const K = j.k.map(k => { const i = k.indexOf(':'); return kindOf({osm_key: k.slice(0, i), osm_value: k.slice(i + 1), name: 1}); }), L = [];
   for (const r of j.p) { const kd = K[r[1]], tw = j.o[r[4]] || '', sub = uniq([r[5], tw]).join(', '), f = MG.fold(r[0]), al = r[6] ? r[6].split(';').map(MG.fold) : [];
    L.push({kind: 'addr', addr: true, local: 1, name: r[0], ic: kd.ic, what: kd.what, sub, lat: r[2] / 1e5, lon: r[3] / 1e5, f, al, k: j.k[r[1]], w: (f + ' ' + al.join(' ') + ' ' + MG.fold(sub)).split(' ').filter(Boolean)}); }
   for (const r of j.u) { const tw = j.o[r[1]] || '', f = MG.fold(r[0]);
    L.push({kind: 'addr', addr: true, local: 2, name: r[0], ic: 'fa-road', what: 'ulice', sub: tw, lat: r[2] / 1e5, lon: r[3] / 1e5, f, al: [], w: (f + ' ' + MG.fold(tw)).split(' ').filter(Boolean)}); }
   return L;
  }).catch(e => { MI.delete(ok); MG.err && MG.err('mista', e); return null; }));
  return MI.get(ok);
 };
 /* okresy kolem místa (do ~15 km) – rejstříky se načtou jen pro ně */
 C.okresyNear = async (ref) => {
  if (!ref || !isFinite(ref.lat) || !D.okresAt) return [];
  if (D.loadGeo) await D.loadGeo().catch(() => {});
  const out = new Set(), k = .135, kl = .21;
  for (const [a, b] of [[0, 0], [k, 0], [-k, 0], [0, kl], [0, -kl], [k * .7, kl * .7], [-k * .7, kl * .7], [k * .7, -kl * .7], [-k * .7, -kl * .7]]) {
   const o = D.okresAt(ref.lat + a, ref.lon + b); if (o != null && o >= 0) out.add(o);
  }
  return [...out];
 };
 /* obce v dotazu → okresy jejich zastávek („… Brno“, „… Ostravy“); jen obce nejvýš ve 3 okresech (ne „Lhota“) */
 let TOWN = null;
 const townOks = async words => {
  if (!TOWN) { const idx = await D.loadIdx().catch(() => null); if (!idx) return [];
   if (!TOWN) { TOWN = new Map(); for (const s of idx) if (s.ok >= 0 && s.name.includes(',')) { const t = MG.fold(s.name.split(',')[0].replace(/\[[^\]]*\]/g, '')).trim(); let a = TOWN.get(t); if (!a) TOWN.set(t, a = new Set()); a.add(s.ok); } } }
  const out = new Set();
  for (let i = 0; i < words.length; i++) for (let l = Math.min(3, words.length - i); l >= 1; l--) {
   const w = words.slice(i, i + l).join(' '), c = [w];
   if (l === 1 && w.length >= 5 && /[yeiu]$/.test(w)) c.push(w.slice(0, -1), w.slice(0, -1) + 'a', w.slice(0, -1) + 'o');   /* Ostravy, Olomouci */
   for (const x of c) { const a = TOWN.get(x); if (a && a.size <= 3) a.forEach(o => out.add(o)); }
  }
  return [...out].slice(0, 6);
 };
 /* shoda názvu: celý název (i jiný název) 0, začátek názvu .4, slova .8–1, uprostřed slova nebo jiný pád 1.5
    („slezská nemocnice“ → Moravskoslezská nemocnice, „Masarykova univerzita“ → … Masarykovy univerzity) */
 const match = (p, fq, ws) => {
  if (p.f === fq || p.al.includes(fq)) return 0;
  if (p.f.startsWith(fq) || p.al.some(a => a.startsWith(fq))) return .4;
  if (ws.every(w => p.w.some(v => v.startsWith(w)))) return .8 + (p.f.startsWith(ws[0]) ? 0 : .2);
  if (ws.every(w => p.w.some(v => w.length >= 4 ? v.includes(w) : v.startsWith(w)) || w.length >= 6 && /[aeiouy]$/.test(w) && p.w.some(v => v.startsWith(w.slice(0, -1))))) return 1.5;
  return -1;
 };
 /* druhová slova v dotazu a druhy míst (OSM), ke kterým patří */
 const GEN = {hrad: /castle|ruins|fort|attraction/, zamek: /castle|manor|attraction/, zricenina: /ruins|castle|attraction/, tvrz: /fort|castle|ruins/,
  nemocnice: /hospital|clinic/, poliklinika: /clinic|hospital/, muzeum: /museum|attraction|gallery/, galerie: /gallery|museum|arts/,
  divadlo: /theatre|arts_centre|concert/, kino: /cinema/, zoo: /zoo/, zoopark: /zoo/, akvarium: /aquarium/, univerzita: /university|college/,
  fakulta: /university|college/, skola: /school|college|university|kindergarten/, skolka: /kindergarten/, posta: /post_office/,
  lekarna: /pharmacy/, letiste: /aerodrome/, aquapark: /water_park|swimming_pool/, koupaliste: /swimming_pool|water_park/,
  bazen: /swimming_pool|sports_centre|water_park/, plavecky: /swimming_pool|sports_centre/, stadion: /stadium|sports/,
  zimni: /ice_rink|stadium|sports/, park: /park|garden/, hrbitov: /cemetery|grave_yard/, kostel: /place_of_worship|church/,
  chram: /place_of_worship|church/, katedrala: /place_of_worship|church|cathedral/, klaster: /monastery|place_of_worship/,
  urad: /townhall|government|employment|civic/, magistrat: /townhall|government|civic/, radnice: /townhall|civic|attraction/,
  soud: /courthouse/, policie: /police/, hasici: /fire_station/, knihovna: /library/, hotel: /hotel|guest_house|hostel|motel/,
  penzion: /guest_house|hotel/, kemp: /camp_site/, autokemp: /camp_site/, supermarket: /supermarket/, nakupni: /mall|department_store/,
  obchodni: /mall|department_store|supermarket/, centrum: /mall|department_store|arts_centre|community_centre/, nadrazi: /train_station/};
 /* hledání v rejstříku: celý název, začátek názvu, nebo každé slovo dotazu je začátkem slova názvu / adresy / obce.
    Čísla v dotazu se nehledají (číslo domu dohledá Photon). Bližší místa dopředu. */
 C.localPlaces = async (q, n, ref0) => {
  const f = MG.fold(q).trim(); if (f.length < 2) return [];
  const words = f.split(' ').filter(w => w && !/^\d+[a-z]?$/.test(w)); if (!words.length) return [];
  /* s číslem domu nejdřív adresy z rejstříku adresních míst */
  const adr = /\d/.test(q) ? C.localAddr(q, 5, ref0).catch(() => []) : null;
  const ref = ref0 || C.refPt(), fq = words.join(' ');
  /* okolí + okres obce napsané v dotazu („Fakultní nemocnice Brno“) + celostátní rejstřík významných míst (mista/cz.json:
     nemocnice, univerzity, muzea, hrady… – „Národní muzeum“ i z Opavy); ten se poprvé čeká nejvýš 0,7 s, pak je v paměti */
  const oks = new Set(await C.okresyNear(ref)); for (const o of await townOks(words)) oks.add(o);
  const czP = C.loadMista('cz');
  const cz = await Promise.race([czP, new Promise(r => setTimeout(r, 700, null))]);
  const lists = (await Promise.all([...oks].map(C.loadMista))).filter(Boolean); if (cz) lists.push(cz);
  const gw = words.filter(w => GEN[w]), nw = words.filter(w => !GEN[w]), nfq = nw.join(' ');
  const hits = [];
  for (const L of lists) for (const p of L) {
   /* druhové slovo, které v názvu není („hrad Karlštejn“, „nemocnice Motol“, „letiště Praha“): stačí, když sedí druh místa */
   let sc = match(p, fq, words);
   if (sc < 0 && gw.length && nw.length) { const s2 = match(p, nfq, nw); if (s2 >= 0) sc = s2 + gw.reduce((a, g) => a + (p.k && GEN[g].test(p.k) ? .25 : .7), 0); }
   if (sc < 0) continue;
   const d = MG.dist(ref.lat, ref.lon, p.lat, p.lon);
   hits.push([sc + (p.local === 2 ? .35 : 0) + (L === cz ? .001 : 0), p, d, sc]);
  }
  /* vzdálenost přidá ~1 do 25 km (blízké Mendelovo gymnázium předběhne vzdálené „Gymnázium …“); dál u přesného názvu
     jedinečného místa už jen málo – „Národní muzeum“ z Opavy je to pražské, ne Národní zemědělské muzeum v Ostravě.
     Běžné názvy („Kaufland“, „Krajský úřad“) mají přesnou shodu mnohokrát – tam rozhoduje vzdálenost dál */
  const uniqName = new Set(hits.filter(h => h[3] <= .4).map(h => h[1].f)).size <= 2 && hits.filter(h => h[3] <= .4).length <= 4;
  for (const h of hits) { let t = Math.log10(1 + h[2] / 1500) * .8; if (uniqName && h[3] <= .4 && t > 1) t = 1 + (t - 1) * .2; h[0] += t; }
  hits.sort((a, b) => a[0] - b[0]);
  const seen = new Set(), out = [];
  for (const [sc, p, d] of hits) {
   const key = p.f + '|' + MG.fold(p.sub) + '|' + p.what, at = p.f + '@' + Math.round(p.lat * 500) + ',' + Math.round(p.lon * 330);
   if (seen.has(key) || seen.has(at)) continue; seen.add(key); seen.add(at);    /* ulice a školka „Krnovská“ zvlášť; totéž místo z okresu i z cz.json jednou */
   out.push({kind: 'addr', addr: true, local: p.local, name: p.name, ic: p.ic, what: p.what, sub: p.sub, lat: p.lat, lon: p.lon, d, sc});
   if (out.length >= n) break;
  }
  return adr ? (await adr).concat(out).slice(0, n) : out;
 };
 /* adresy s čísly domů (pipeline/adresy.py, data/adresy/<okres>/<písmeno>.json): „Krnovská 10“, „Horní náměstí 69, Opava“,
    „Otice 123“ – hned a i bez internetu. Číslo = popisné nebo orientační („69“ najde 382/69), „382/69“ obě. */
 const AD = new Map();
 const loadAdr = (ok, ch) => {
  const k = ok + '/' + ch;
  if (!AD.has(k)) AD.set(k, MG.fetchJSON('adresy/' + k + '.json').then(j => j.s.map(s => {
   const f = MG.fold(s[0]);
   return {name: s[0], f, w: f.split(' '), town: j.o[s[1]] || '', lat: s[2], lon: s[3], n: s[4]};
  })).catch(e => { if (!/404/.test(String(e && e.message))) AD.delete(k); return []; }));
  return AD.get(k);
 };
 const parseAddr = q => {
  const parts = String(q).split(','), m = /^(.*?[^\d\s/])\s*(?:č\.?\s*p\.?\s*)?(\d+\s*[a-z]?)(?:\s*\/\s*(\d+\s*[a-z]?))?(?:\s+(.*))?$/i.exec(parts[0].trim());
  if (!m) return null;
  const street = MG.fold(m[1]).trim(); if (street.length < 2) return null;
  const nn = x => (x || '').replace(/\s+/g, '').toLowerCase();
  const town = MG.fold([m[4] || ''].concat(parts.slice(1)).join(' ')).split(' ').filter(w => w && !/^\d/.test(w));
  return {street, sw: street.split(' '), a: nn(m[2]), b: nn(m[3]), town};
 };
 C.localAddr = async (q, n, ref0) => {
  const P = parseAddr(q); if (!P) return [];
  const ref = ref0 || C.refPt(), ch = /[a-z]/.test(P.street[0]) ? P.street[0] : '_';
  const oks = new Set(await C.okresyNear(ref));
  /* s obcí za čárkou („…, Opava“) i daleko od místa: okres podle zastávek té obce */
  if (P.town.length) {
   const tf = P.town.join(' '), idx = await D.loadIdx().catch(() => []);
   for (const s of idx) if (s.ok >= 0 && (s.f === tf || s.f.startsWith(tf + ' '))) { oks.add(s.ok); if (oks.size > 12) break; }
  }
  const lists = await Promise.all([...oks].map(ok => loadAdr(ok, ch)));
  const hits = []; let exact = false;
  for (const L of lists) for (const s of L) {
   let sc;
   if (s.f === P.street) sc = 0; else if (s.f.startsWith(P.street)) sc = .3;
   else if (P.sw.every(w => s.w.some(v => v.startsWith(w)))) sc = .6; else continue;
   const tw = MG.fold(s.town);
   if (P.town.length && !P.town.every(w => tw.split(' ').some(v => v.startsWith(w)))) continue;
   for (const [num, dla, dlo] of s.n) {
    const sl = num.indexOf('/'), cp = (sl < 0 ? num : num.slice(0, sl)).toLowerCase(), co = sl < 0 ? '' : num.slice(sl + 1).toLowerCase();
    let ns;
    if (P.b) { if (cp === P.a && co === P.b) ns = 0; else continue; }
    else if (co ? co === P.a : cp === P.a) ns = 0;           /* „Krnovská 77“ = orientační (modrá cedulka), u obcí bez ulic popisné */
    else if (cp === P.a || cp === 'ev.' + P.a) ns = .25; else continue;
    if (sl < 0 && !P.b) ns += .02;                        /* „846/1“ před samotným „1“ (týž dům zapsaný bez čísla popisného) */
    const lat = (s.lat + dla) / 1e5, lon = (s.lon + dlo) / 1e5, d = MG.dist(ref.lat, ref.lon, lat, lon);
    hits.push([sc + ns + Math.log10(1 + d / 1500) * .8, s, num, lat, lon, d, sc + ns < .05 && (P.town.length > 0 || d < 6000)]); if (sc + ns < .3) exact = true;
   }
  }
  /* „Otice 123“ v obci s ulicemi: číslo popisné v celé obci (načte se celý okres obce, jen pro tento tvar dotazu) */
  if (!P.b && !P.town.length && !exact) {
   const idx = await D.loadIdx().catch(() => []), tok = new Set();
   for (const s of idx) if (s.ok >= 0 && s.f.startsWith(P.street) && MG.fold(s.name.split(',')[0]) === P.street) { tok.add(s.ok); if (tok.size > 1) break; }
   const all = await Promise.all([...tok].flatMap(ok => [...'_abcdefghijklmnopqrstuvwxyz'].map(c => loadAdr(ok, c))));
   for (const L of all) for (const s of L) {
    if (MG.fold(s.town) !== P.street) continue;
    for (const [num, dla, dlo] of s.n) {
     const sl = num.indexOf('/'), cp = (sl < 0 ? num : num.slice(0, sl)).toLowerCase();
     if (cp !== P.a) continue;
     const lat = (s.lat + dla) / 1e5, lon = (s.lon + dlo) / 1e5, d = MG.dist(ref.lat, ref.lon, lat, lon);
     hits.push([.1 + Math.log10(1 + d / 1500) * .8, s, num, lat, lon, d, true]);
    }
   }
  }
  hits.sort((a, b) => a[0] - b[0]);
  const out = [], seen = new Set();
  for (const [sc, s, num, lat, lon, d, ex] of hits) {
   const k = s.f + '|' + num + '|' + s.town; if (seen.has(k)) continue; seen.add(k);
   if (out.some(o => o._f === s.f && MG.dist(o.lat, o.lon, lat, lon) < 80)) continue;      /* týž dům pod jiným zápisem obce či čísla */
   out.push({kind: 'addr', addr: true, local: 3, name: s.name + ' ' + num, ic: 'fa-house', what: 'adresa', sub: s.town !== s.name ? s.town : '', lat, lon, d, sc, exact: ex, _f: s.f});
   if (out.length >= n) break;
  }
  return out;
 };
 /* zpětné hledání místa (Photon): čtvrť / ulice a město */
 const revCache = new Map();
 C.revGeo = async (lat, lon) => {
  const k = lat.toFixed(3) + ',' + lon.toFixed(3); if (revCache.has(k)) return revCache.get(k);
  try {
   const r = await fetch(MG.cfg.PHOTON.replace(/api\/?$/, 'reverse') + '?lat=' + lat.toFixed(5) + '&lon=' + lon.toFixed(5) + '&limit=1');
   const j = await r.json(), p = ((j.features || [])[0] || {}).properties || {};
   const city = p.city || p.town || p.village || p.county || '';
   const out = {name: p.district || p.locality || p.suburb || p.name || p.street || city, city};
   revCache.set(k, out); return out;
  } catch (_) { return null; }
 };
 /* adresa místa (Photon reverse): „Strossmayerova 12, Opava“ – pro sdílení hledání z Moje poloha */
 C.revAddr = async (lat, lon) => {
  try {
   const j = await tfetch(MG.cfg.PHOTON.replace(/api\/?$/, 'reverse') + '?lat=' + lat.toFixed(5) + '&lon=' + lon.toFixed(5) + '&limit=1', 6000);
   const p = ((j.features || [])[0] || {}).properties || {}, city = p.city || p.town || p.village || '';
   const head = p.street ? p.street + (p.housenumber ? ' ' + p.housenumber : '') : p.name || '';
   const name = uniq([head, city]).join(', ');
   return name || null;
  } catch (_) { return null; }
 };
 C.nearestStops = async (lat, lon, n, maxD) => {
  const idx = await D.loadIdx(); const out = [];
  for (const s of idx) { if (Math.abs(s.lat - lat) > .03) continue; const d = MG.dist(lat, lon, s.lat, s.lon); if (d < (maxD || 1500)) out.push([d, s]); }
  out.sort((a, b) => a[0] - b[0]); return out.slice(0, n || 6);
 };

 /* ---------- živé polohy: instance spojů, párování, zpoždění ---------- */
 C.mkInst = (p, j, day) => {
  const c = C.clk(), start = p.T[3 * j], prof = p.T[3 * j + 1], L_ = D.ln.get(p.l), n = p.dep[prof].length;
  const m = c.m + (c.day - day) * 1440, end = start + p.arr[prof][n - 1];
  const it = {key: p.i + ':' + j + ':' + day, p, j, day, prof, start, m, L: L_, spoj: p.c ? p.c[j] : 0, num: p.n ? p.n[j] : '', head: D.headsign(p, j), end};
  const pos = D.tripPos(p, prof, m - start); it.lat = pos.lat; it.lon = pos.lon;
  /* i vůz čekající na výchozí zastávce a spoj se zpožděním po konci; vlak s hlášeným zpožděním tak dlouho, dokud může jet */
  it.running = m >= start - 15 && m <= end + 40 + (it.num ? trainLate(it.num) : 0);
  return it;
 };
 const trainLate = (num) => { const t = LV.on && LV.trains.get(String(num)); return t && t.delay > 0 ? Math.min(1200, +t.delay) : 0; };
 /* živý vlak → jeho spoj v jízdním řádu podle čísla vlaku, bez ohledu na výřez mapy a velikost zpoždění */
 let tIdx = null, tIdxN = -1;
 C.trainInst = (t) => {
  if (tIdxN !== D.pt.size) {
   tIdx = new Map(); tIdxN = D.pt.size;
   for (const p of D.pt.values()) { const L_ = D.ln.get(p.l); if (!p.n || !L_ || L_.k !== 'vlak') continue; p.n.forEach((n, j) => { if (n) (tIdx.get(String(n)) || tIdx.set(String(n), []).get(String(n))).push([p, j]); }); }
  }
  const c = C.clk(), dl = t.delay > 0 ? +t.delay : 0; let best = null, bd = Infinity;
  for (const [p, j] of tIdx.get(String(t.num)) || []) for (const day of [c.day, c.day - 1]) {
   if (!D.svcOn(p.T[3 * j + 2], day)) continue;
   /* číslo vlaku je v daném dni jedinečné, proto široké okno: souprava čekající na odjezd i zpoždění, které zdroj nehlásí */
   const it = C.mkInst(p, j, day); if (it.m < it.start - 120 || it.m > it.end + 360 + dl) continue;
   const q = D.tripPos(p, it.prof, it.m - it.start - dl), d = MG.dist(t.lat, t.lon, q.lat, q.lng != null ? q.lng : q.lon) + (it.running ? 0 : 1e6);
   if (d < bd) { bd = d; best = it; }
  }
  return best;
 };
 C.liveOf = (insts) => {
  const out = new Map(); if (!LV.on) return out;
  /* mapová verze už má spárováno vše, co je na mapě */
  if (MG.veh && MG.veh.liveMap) for (const it of insts) { const v = MG.veh.liveMap.get(it.key); if (v) out.set(it.key, v); }
  const run = insts.filter(it => it.running && it.L && !out.has(it.key));
  for (const it of run) if (it.L.k === 'vlak' && it.num) { const t = LV.trains.get(String(it.num)); if (t) out.set(it.key, t); }
  const bus = run.filter(it => it.L.k !== 'vlak');
  if (bus.length) { try { const {res} = LV.matchBus(bus); for (const [k, v] of res) out.set(k, v); } catch (e) { MG.err('match', e); } }
  return out;
 };
 C.delayOf = (it, v) => {
  if (!v) return null;
  if (v.delay != null && isFinite(v.delay)) return {d: +v.delay, est: false, v};
  if (isFinite(v.lat)) { if (v._estK !== it.key || Date.now() - (v._estAt || 0) > 15000) { v._est = D.estDelay(it, v.lat, v.lon); v._estAt = Date.now(); v._estK = it.key; } if (v._est != null) return {d: v._est, est: true, v}; }
  return {d: null, est: false, v};
 };
 C.dlBadge = (x) => {
  if (!x) return '';
  if (x.d == null) return '<span class="dl on" title="vozidlo je na trase, zpoždění zdroj nehlásí"><i class="fa-solid fa-tower-broadcast"></i> živě</span>';
  const d = x.d, t = x.est ? 'asi ' : '', ti = x.est ? ' title="odhad podle polohy vozidla"' : ' title="hlášené zpoždění (' + MG.h(x.v.src || 'živě') + ')"';
  if (d < -1.5) return '<span class="dl ok"' + ti + '>' + t + Math.round(d) + ' min</span>';
  return d <= .5 ? '<span class="dl ok"' + ti + '>' + t + 'včas</span>' : '<span class="dl ' + (d <= 3 ? 'mid' : 'bad') + '"' + ti + '>' + t + '+' + Math.round(d) + ' min</span>';
 };
 C.depItems = (g, opt) => {
  opt = opt || {}; const c = C.clk();
  const ymd = opt.ymd || c.ymd, from = opt.from != null ? opt.from : c.m, today = ymd === c.ymd;
  const deps = D.departures(g, {ymd, from: from - 1, horizon: opt.horizon || (opt.from == null ? 300 : 480), limit: opt.limit || 60, lines: opt.lines, platform: opt.platform});
  const insts = today ? deps.map(d => C.mkInst(d.p, d.j, d.day)) : [];
  const live = today ? C.liveOf(insts) : new Map();
  return deps.map((d, i) => { const it = insts[i]; const x = it ? C.delayOf(it, live.get(it.key)) : null; const dl = x && x.d > 0 ? x.d : 0; return {d, it, x, exp: d.t + dl, dl}; });
 };

 /* ---------- spojení ---------- */
 /* opt: signal (zrušení), budget (časový rozpočet v ms, 0 = bez omezení) */
 C.planTrip = async (from, to, ymd, t, count, opt) => {
  const r = await MG.raptor.search(from, to, ymd, t, Object.assign({count: count || 5}, opt));
  if (r.err) return r;
  r.ymd = ymd; r.t = t; r.from = from; r.to = to;
  return r;
 };
 C.legTimes = (res, l) => { const st0 = l.p.T[3 * l.j] + (l.day - res.qday) * 1440; return {dep: st0 + l.p.dep[l.prof][l.bi], arr: st0 + l.p.arr[l.prof][l.ai]}; };
 C.connTimes = (res, c) => { const rides = c.legs.filter(l => !l.walk); const t1 = C.legTimes(res, rides[0]); return {dep: t1.dep - (c.acc[1] || 0), arr: c.arr, rides}; };
 C.connLive = (res, c) => {
  const rides = c.legs.filter(l => !l.walk);
  const today = (res.ymd || C.clk().ymd) === C.clk().ymd;
  const insts = today ? rides.map(l => C.mkInst(l.p, l.j, l.day)) : [];
  const live = today ? C.liveOf(insts) : new Map();
  const out = rides.map((l, i) => { const it = insts[i]; return {l, t: C.legTimes(res, l), x: it ? C.delayOf(it, live.get(it.key)) : null}; });
  for (let i = 1; i < out.length; i++) {
   const a = out[i - 1], b = out[i];
   const da = a.x && a.x.d > 0 ? a.x.d : 0, db = b.x && b.x.d > 0 ? b.x.d : 0;
   const walk = c.legs.slice(c.legs.indexOf(a.l) + 1, c.legs.indexOf(b.l)).filter(l => l.walk).reduce((s, l) => s + l.dur, 0);
   const slack = (b.t.dep + db) - (a.t.arr + da) - walk, g = C.xferOf(a.l, b.l);
   /* návaznost z jízdního řádu: vůz pokračuje (t 4) → nikdy ohrožen; spoj počká (t 1) → ohrožen, až když zpoždění přesáhne dobu čekání (neuvedená = 5 min) */
   b.slack = slack; b.guar = g; b.risk = da > 0 && slack + (g ? (g.t === 4 ? Infinity : g.w || 5) : 0) < 1;
  }
  return out;
 };
 /* návaznost mezi dvěma jízdami spojení (null = běžný přestup) */
 C.xferOf = (a, b) => {
  if (!a || !b || a.walk || b.walk || a.day !== b.day) return null;
  const st = (p, k) => (D.pl.get(p.s[k]) || {}).st;
  for (const e of D.navOf(a.p, a.j)) if (e.tp === b.p.i && e.tj === b.j && st(a.p, e.fk) === st(a.p, a.ai) && st(b.p, e.tk) === st(b.p, b.bi)) return e;
  return null;
 };
 /* popis návaznosti pro přestup na jízdu b (linka b) */
 C.xferTxt = (g, b) => {
  if (!g) return '';
  if (g.t !== 4) return 'návaznost – spoj počká' + (g.w ? ' (nejvýš ' + g.w + ' min)' : '');
  const L = D.ln.get(b.p.l) || {}, lab = L.k === 'vlak' ? D.trainLabel(L, b.p.n && b.p.n[b.j]) : ({trol: 'trolejbus ', tram: 'tramvaj '}[L.k] || 'linka ') + D.lineText(L);
  return 'vůz pokračuje jako ' + lab + ' – můžete zůstat sedět';
 };
 /* posun jedné jízdy na předchozí / další spoj mezi stejnými zastávkami (jako OpavaGO); ostatní jízdy zůstanou */
 C.shiftLeg = (res, c, li, dir) => {
  const l = c.legs[li]; if (!l || l.walk) return null;
  const n = res.n, bs = l.from, as = l.to, t0 = C.legTimes(res, l);
  const cand = [];
  for (const code of n.stPats[bs]) {
   const q = n.pats[(code / 1024) | 0], i = code % 1024, p = q.p;
   if (!D.canBoard(p, i)) continue;
   let k = -1; for (let x = i + 1; x < q.seq.length; x++) if (q.seq[x] === as && D.canAlight(p, x)) { k = x; break; }
   if (k < 0) continue;
   for (let dd = -1; dd <= 1; dd++) {
    const d = res.qday + dd;
    for (let j = 0; j < p.nt; j++) {
     const st = p.T[3 * j], prof = p.T[3 * j + 1];
     if (!D.svcOn(p.T[3 * j + 2], d)) continue;
     const dep = st + dd * 1440 + p.dep[prof][i], arr = st + dd * 1440 + p.arr[prof][k];
     cand.push({p, j, day: d, prof, bi: i, ai: k, dep, arr});
    }
   }
  }
  cand.sort((a, b) => a.dep - b.dep || a.arr - b.arr);
  const pick = dir > 0 ? cand.find(x => x.dep > t0.dep + .01) : [...cand].reverse().find(x => x.dep < t0.dep - .01);
  if (!pick) return null;
  const legs = c.legs.map((x, i) => i === li ? Object.assign({}, x, {p: pick.p, j: pick.j, day: pick.day, prof: pick.prof, bi: pick.bi, ai: pick.ai}) : x);
  const nc = Object.assign({}, c, {legs, shifted: true});
  const rides = legs.filter(x => !x.walk), last = rides[rides.length - 1];
  nc.arr = C.legTimes(res, last).arr + (c.egress || 0);
  return nc;
 };
 /* návaznost přestupů po posunu: false = některý přestup nejde stihnout */
 C.connOk = (res, c) => {
  let prev = null, walk = 0;
  for (const l of c.legs) {
   if (l.walk) { if (prev) walk += l.dur || 0; continue; }
   const t = C.legTimes(res, l);
   if (prev && t.dep < C.legTimes(res, prev).arr + walk + (C.xferOf(prev, l) ? 0 : 1) - .01) return false;
   prev = l; walk = 0;
  }
  return true;
 };

 /* ---------- pěší trasy (Valhalla nad OpenStreetMap – chodníky, přechody, schody) ---------- */
 const dec6 = (s) => { const out = []; let i = 0, la = 0, lo = 0; while (i < s.length) { for (let w = 0; w < 2; w++) { let sh = 0, r = 0, b; do { b = s.charCodeAt(i++) - 63; r |= (b & 31) << sh; sh += 5 } while (b >= 32); const d = r & 1 ? ~(r >> 1) : r >> 1; if (w) lo += d; else la += d } out.push([la / 1e6, lo / 1e6]) } return out; };
 const walkCache = new Map();
 /* pěší trasa jako v OpavaGO: Valhalla (chodce, české pokyny), záložně OSRM pro pěší.
    Čas = skutečná délka po chodnících při 1,1 m/s (≈ 4 km/h) včetně čekání na přechodech, zaokrouhleno nahoru –
    radši o chvilku víc než méně. */
 C.WALK_V = 1.1;
 const walkMin = (len, vt) => Math.max(1, Math.ceil(Math.max(len / C.WALK_V / 60, vt || 0)));
 C.walkRoute = async (a, b) => {
  const L = MG.lang || 'cs', key = [a.lat, a.lon, b.lat, b.lon].map(x => (+x).toFixed(5)).join(',') + L;
  if (walkCache.has(key)) return walkCache.get(key);
  let out = null;
  /* s tokenem Mapbox: pěší trasa a pokyny z Mapbox Directions (česky, aktuální síť chodníků);
     když neodpoví, Valhalla a OSRM nad OpenStreetMap jako dřív */
  const tok = /^pk\./.test((MG.cfg && MG.cfg.MAPBOX) || '') ? MG.cfg.MAPBOX : '';
  if (tok) try {
   const ctl = typeof AbortController === 'function' ? new AbortController() : null, to = ctl && setTimeout(() => ctl.abort(), 8000);
   const r = await fetch('https://api.mapbox.com/directions/v5/mapbox/walking/' + (+a.lon).toFixed(6) + ',' + (+a.lat).toFixed(6) + ';' + (+b.lon).toFixed(6) + ',' + (+b.lat).toFixed(6) + '?alternatives=false&geometries=geojson&overview=full&steps=true&language=' + ({cs: 'cs', en: 'en', de: 'de', es: 'es', fr: 'fr', it: 'it', nl: 'nl', pl: 'pl', pt: 'pt-PT', ro: 'ro', ru: 'ru', sv: 'sv', tr: 'tr', uk: 'uk', da: 'da', fi: 'fi', hu: 'hu', no: 'no', sl: 'sl', ca: 'ca'}[L] || 'en') + '&walkway_bias=0.5&access_token=' + tok, ctl ? {signal: ctl.signal} : {});
   if (to) clearTimeout(to);
   if (!r.ok) throw Error('HTTP ' + r.status);
   const j = await r.json(), rt = j.routes && j.routes[0]; if (!rt) throw Error('bez trasy');
   const pts = rt.geometry.coordinates.map(c => [c[1], c[0]]), cd = [0]; for (let i = 1; i < pts.length; i++) cd.push(cd[i - 1] + MG.dist(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]));
   const man = []; let si = 0;
   for (const st of rt.legs[0].steps) {
    const loc = st.maneuver.location; let bi = si, bd = 1e9;
    for (let q = si; q < pts.length; q++) { const d = MG.dist(pts[q][0], pts[q][1], loc[1], loc[0]); if (d < bd) { bd = d; bi = q; } if (bd < 2) break; }
    si = bi;
    /* hlasové pokyny Mapboxu ohlašují až další manévr i se vzdáleností – navigace si je skládá sama z textu manévru */
    const t = st.maneuver.instruction || '';
    man.push({t, v: t, i: si, len: st.distance, type: st.maneuver.type === 'arrive' ? 4 : 0});
   }
   out = {pts, cd, len: rt.distance, time: walkMin(rt.distance, rt.duration / 60), src: 'mapbox', man};
   walkCache.set(key, out); return out;
  } catch (_) { /* dál Valhalla */ }
  try {
   const q = {locations: [{lat: a.lat, lon: a.lon}, {lat: b.lat, lon: b.lon}], costing: 'pedestrian', costing_options: {pedestrian: {walking_speed: C.WALK_V * 3.6}}, directions_options: {language: ({cs: 'cs-CZ', en: 'en-GB', de: 'de-DE', sk: 'sk-SK', pl: 'pl-PL', uk: 'uk-UA', fr: 'fr-FR', es: 'es-ES', it: 'it-IT', pt: 'pt-PT', nl: 'nl-NL', hu: 'hu-HU', ro: 'ro-RO', sl: 'sl-SI', bg: 'bg-BG', el: 'el-GR', ru: 'ru-RU', et: 'et-EE', fi: 'fi-FI', sv: 'sv-SE', da: 'da-DK', no: 'nb-NO', ca: 'ca-ES', tr: 'tr-TR'})[L] || 'en-GB', units: 'kilometers'}};
   const r = await fetch('https://valhalla1.openstreetmap.de/route?json=' + encodeURIComponent(JSON.stringify(q)));
   if (!r.ok) throw Error('HTTP ' + r.status);
   const j = await r.json(); const leg = j.trip.legs[0];
   const pts = dec6(leg.shape), cd = [0]; for (let i = 1; i < pts.length; i++) cd.push(cd[i - 1] + MG.dist(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]));
   const len = j.trip.summary.length * 1000;
   out = {pts, cd, len, time: walkMin(len, j.trip.summary.time / 60), src: 'valhalla', man: leg.maneuvers.map(m => ({t: m.instruction, v: m.verbal_pre_transition_instruction || m.instruction, i: m.begin_shape_index, len: m.length * 1000, type: m.type}))};
  } catch (e) {
   /* záloha: OSRM (FOSSGIS) pro pěší */
   const r = await fetch('https://routing.openstreetmap.de/routed-foot/route/v1/foot/' + (+a.lon).toFixed(6) + ',' + (+a.lat).toFixed(6) + ';' + (+b.lon).toFixed(6) + ',' + (+b.lat).toFixed(6) + '?overview=full&geometries=geojson&steps=true');
   if (!r.ok) throw e;
   const j = await r.json(), rt = j.routes && j.routes[0]; if (!rt) throw e;
   const pts = rt.geometry.coordinates.map(c => [c[1], c[0]]), cd = [0]; for (let i = 1; i < pts.length; i++) cd.push(cd[i - 1] + MG.dist(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]));
   const man = [], DIR = {left: 'doleva', right: 'doprava', 'slight left': 'mírně doleva', 'slight right': 'mírně doprava', 'sharp left': 'ostře doleva', 'sharp right': 'ostře doprava', straight: 'rovně', uturn: 'otočte se'};
   let si = 0;
   for (const st of rt.legs[0].steps) {
    const loc = st.maneuver.location, ty = st.maneuver.type, dir = DIR[st.maneuver.modifier] || '';
    while (si < pts.length - 1 && MG.dist(pts[si][0], pts[si][1], loc[1], loc[0]) > 3) si++;
    const nm = st.name ? ' na ' + st.name : '';
    const t = ty === 'depart' ? 'Vyjděte' + nm : ty === 'arrive' ? 'Jste v cíli' : (dir ? 'Odbočte ' + dir : 'Pokračujte') + nm;
    man.push({t, v: t, i: si, len: st.distance, type: ty === 'arrive' ? 4 : 0});
   }
   out = {pts, cd, len: rt.distance, time: walkMin(rt.distance), src: 'osrm', man};
  }
  if (walkCache.size > 60) walkCache.clear();
  walkCache.set(key, out); return out;
 };

 /* ---------- počasí (Open-Meteo) ---------- */
 const WX = C.WX = {0: ['fa-sun', 'jasno', 'fa-moon'], 1: ['fa-cloud-sun', 'skoro jasno', 'fa-cloud-moon'], 2: ['fa-cloud-sun', 'polojasno', 'fa-cloud-moon'], 3: ['fa-cloud', 'zataženo'], 45: ['fa-smog', 'mlha'], 48: ['fa-smog', 'mlha s námrazou'], 51: ['fa-cloud-rain', 'slabé mrholení'], 53: ['fa-cloud-rain', 'mrholení'], 55: ['fa-cloud-rain', 'silné mrholení'], 56: ['fa-icicles', 'mrznoucí mrholení'], 57: ['fa-icicles', 'mrznoucí mrholení'], 61: ['fa-cloud-rain', 'slabý déšť'], 63: ['fa-cloud-rain', 'déšť'], 65: ['fa-cloud-showers-heavy', 'silný déšť'], 66: ['fa-icicles', 'mrznoucí déšť'], 67: ['fa-icicles', 'mrznoucí déšť'], 71: ['fa-snowflake', 'slabé sněžení'], 73: ['fa-snowflake', 'sněžení'], 75: ['fa-snowflake', 'silné sněžení'], 77: ['fa-snowflake', 'sněhová zrna'], 80: ['fa-cloud-sun-rain', 'přeháňky'], 81: ['fa-cloud-showers-heavy', 'přeháňky'], 82: ['fa-cloud-showers-heavy', 'prudké přeháňky'], 85: ['fa-snowflake', 'sněhové přeháňky'], 86: ['fa-snowflake', 'sněhové přeháňky'], 95: ['fa-cloud-bolt', 'bouřka'], 96: ['fa-cloud-bolt', 'bouřka s kroupami'], 99: ['fa-cloud-bolt', 'bouřka s kroupami']};
 C.wxIc = (code, day) => { const w = WX[code] || ['fa-cloud', '']; return day === 0 && w[2] ? w[2] : w[0]; };
 C.wxText = code => (WX[code] || ['', 'neznámé'])[1];
 /* druh počasí pro 3D: none / cloud / fog / rain / snow */
 C.wxKind = code => code == null ? 'none' : [45, 48].includes(code) ? 'fog' : (code >= 71 && code <= 77) || code === 85 || code === 86 ? 'snow' : code >= 51 ? 'rain' : code >= 3 ? 'cloud' : 'none';
 C.windDir = d => ['S', 'SV', 'V', 'JV', 'J', 'JZ', 'Z', 'SZ'][Math.round(((d % 360) + 360) % 360 / 45) % 8];
 const wxCache = new Map();
 C.weather = async (lat, lon) => {
  const key = lat.toFixed(2) + ',' + lon.toFixed(2), hit = wxCache.get(key);
  if (hit && Date.now() - hit._at < 10 * 60000) return hit;
  const u = 'https://api.open-meteo.com/v1/forecast?latitude=' + lat.toFixed(3) + '&longitude=' + lon.toFixed(3) +
   '&current=temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,weather_code,cloud_cover,pressure_msl,wind_speed_10m,wind_direction_10m,wind_gusts_10m,is_day' +
   '&hourly=temperature_2m,apparent_temperature,precipitation_probability,precipitation,weather_code,wind_speed_10m,is_day' +
   '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,sunrise,sunset,uv_index_max,wind_speed_10m_max,wind_gusts_10m_max' +
   '&timezone=auto&forecast_days=7';
  const r = await fetch(u); if (!r.ok) throw Error('HTTP ' + r.status);
  const j = await r.json(); j._at = Date.now(); j._lat = lat; j._lon = lon;
  wxCache.set(key, j); return j;
 };
 C.wxAdvice = (j) => {
  const out = [], c = j.current, hh = j.hourly; if (!c) return out;
  const nowI = Math.max(0, hh.time.findIndex(t => t >= j.current.time.slice(0, 13)));
  const next3 = [0, 1, 2, 3].map(k => nowI + k).filter(i => i < hh.time.length);
  const pmax = Math.max(...next3.map(i => hh.precipitation_probability[i] || 0)), psum = next3.reduce((s, i) => s + (hh.precipitation[i] || 0), 0);
  if (c.precipitation > .1) out.push(['fa-umbrella', c.temperature_2m < 1 ? 'Teď sněží nebo mrzne – vezmi si deštník, na zastávce hledej přístřešek.' : 'Teď prší – vezmi si deštník, na zastávce hledej přístřešek.']);
  else if (pmax >= 60 || psum > .8) out.push(['fa-umbrella', T('Během 3 hodin pravděpodobně zaprší ({0} %). Deštník se hodí.', pmax)]);
  if (c.temperature_2m <= 1 && (c.precipitation > 0 || pmax > 40)) out.push(['fa-person-falling', 'Kolem nuly a vlhko – na chodnících a zastávkách to může klouzat.']);
  if (c.wind_gusts_10m >= 60) out.push(['fa-wind', T('Silné nárazy větru ({0} km/h) – možné komplikace v dopravě.', Math.round(c.wind_gusts_10m))]);
  if (c.apparent_temperature <= -8) out.push(['fa-temperature-low', T('Velká zima, pocitově {0} °C – nečekej na zastávce zbytečně dlouho, sleduj odjezd živě.', Math.round(c.apparent_temperature))]);
  if (c.temperature_2m >= 30) out.push(['fa-temperature-high', 'Horko – vezmi si vodu, v klimatizovaných vozech bývá příjemněji.']);
  if ([95, 96, 99].includes(c.weather_code)) out.push(['fa-cloud-bolt', 'Bouřka – na cestu raději počkej.']);
  if (!out.length) out.push(['fa-circle-check', 'Počasí cestování neztěžuje.']);
  return out;
 };
 /* HTML panelu počasí (verze bez mapy i velká aplikace); texty celé, aby se daly přeložit (MG.t), dny podle jazyka */
 const cap = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
 const T = (k, ...a) => (MG.t ? MG.t(k) : k).replace(/\{(\d+)\}/g, (x, n) => a[n] != null ? a[n] : x);
 const cs = () => !MG.lang || MG.lang === 'cs';
 /* směr větru: česky zkratkou (SZ), v ostatních jazycích šipkou, kam vítr fouká */
 const windL = d => cs() ? C.windDir(d) : ['↓', '↙', '←', '↖', '↑', '↗', '→', '↘'][Math.round(((d % 360) + 360) % 360 / 45) % 8];
 const dayL = day => cs() ? cap(MG.dowName(day)).slice(0, 2) + ' ' + +day.slice(8) + '. ' + +day.slice(5, 7) + '.' : MG.dayFmt(day, {weekday: 'short', day: 'numeric', month: 'numeric'});
 C.wxHTML = (j, openDay) => {
  const c = j.current, d = j.daily, hh = j.hourly, H = MG.h;
  const nowI = Math.max(0, hh.time.findIndex(t => t >= c.time.slice(0, 13)));
  let h = '<div class="wx-hero"><i class="fa-solid ' + C.wxIc(c.weather_code, c.is_day) + ' wx-big"></i><div><b class="wx-t">' + Math.round(c.temperature_2m) + '°</b><div class="wx-tx">' + H(cap(T(C.wxText(c.weather_code)))) + '</div><small>' + H(T('pocitově {0}°', Math.round(c.apparent_temperature))) + ' · ' + Math.round(d.temperature_2m_min[0]) + '° / ' + Math.round(d.temperature_2m_max[0]) + '°</small></div></div>';
  h += '<div class="wx-adv">' + C.wxAdvice(j).map(([i, t]) => '<div><i class="fa-solid ' + i + '"></i><span>' + H(T(t)) + '</span></div>').join('') + '</div>';
  h += '<div class="wx-grid">' + [['fa-wind', 'Vítr', Math.round(c.wind_speed_10m) + ' km/h ' + windL(c.wind_direction_10m)], ['fa-wind', 'Nárazy', Math.round(c.wind_gusts_10m) + ' km/h'], ['fa-droplet', 'Vlhkost', c.relative_humidity_2m + ' %'], ['fa-umbrella', 'Srážky dnes', (d.precipitation_sum[0] || 0).toFixed(1).replace('.', ',') + ' mm'], ['fa-gauge', 'Tlak', Math.round(c.pressure_msl) + ' hPa'], ['fa-sun', 'UV index', d.uv_index_max[0] != null ? Math.round(d.uv_index_max[0]) : '–'], ['fa-arrow-up', 'Východ', d.sunrise[0].slice(11, 16)], ['fa-arrow-down', 'Západ', d.sunset[0].slice(11, 16)]].map(([i, l, v]) => '<div class="wg"><i class="fa-solid ' + i + '"></i><small>' + H(T(l)) + '</small><b>' + v + '</b></div>').join('') + '</div>';
  h += '<div class="sec-t">' + H(T('Příštích 24 hodin')) + '</div><div class="wx-hours">';
  for (let i = nowI; i < Math.min(hh.time.length, nowI + 24); i++) h += '<div class="wh"><small>' + (i === nowI ? H(T('teď')) : hh.time[i].slice(11, 13)) + '</small><i class="fa-solid ' + C.wxIc(hh.weather_code[i], hh.is_day[i]) + '"></i><b>' + Math.round(hh.temperature_2m[i]) + '°</b><span class="pp' + (hh.precipitation_probability[i] >= 50 ? ' hi' : '') + '">' + (hh.precipitation_probability[i] || 0) + ' %</span></div>';
  h += '</div><div class="sec-t">' + H(T('7 dní')) + ' <small>' + H(T('klepni pro hodinový detail')) + '</small></div><div class="wx-days">';
  const tmin = Math.min(...d.temperature_2m_min), tmax = Math.max(...d.temperature_2m_max);
  d.time.forEach((day, k) => {
   const op = openDay === k;
   const l = (d.temperature_2m_min[k] - tmin) / ((tmax - tmin) || 1) * 100, w = (d.temperature_2m_max[k] - d.temperature_2m_min[k]) / ((tmax - tmin) || 1) * 100;
   h += '<div class="wd' + (op ? ' open' : '') + '"><button type="button" class="wd-h" data-wd="' + k + '"><span class="wd-n">' + H(k === 0 ? T('Dnes') : k === 1 ? T('Zítra') : dayL(day)) + '</span><i class="fa-solid ' + C.wxIc(d.weather_code[k], 1) + '"></i><span class="wd-p">' + (d.precipitation_probability_max[k] >= 20 ? '<i class="fa-solid fa-droplet"></i>' + d.precipitation_probability_max[k] + ' %' : '') + '</span><span class="wd-lo">' + Math.round(d.temperature_2m_min[k]) + '°</span><span class="wd-bar"><i style="left:' + l.toFixed(0) + '%;width:' + Math.max(6, w).toFixed(0) + '%"></i></span><span class="wd-hi">' + Math.round(d.temperature_2m_max[k]) + '°</span><i class="fa-solid fa-chevron-down chev"></i></button>';
   if (op) {
    h += '<div class="wd-b"><div class="wd-sum">' + H(cap(T(C.wxText(d.weather_code[k]))) + ' · ' + T('srážky {0} mm', (d.precipitation_sum[k] || 0).toFixed(1).replace('.', cs() ? ',' : '.')) + ' · ' + T('vítr až {0} km/h', Math.round(d.wind_gusts_10m_max[k])) + ' · ' + T('slunce {0}', d.sunrise[k].slice(11, 16) + '–' + d.sunset[k].slice(11, 16))) + '</div><div class="wd-rows">';
    for (let i = 0; i < hh.time.length; i++) if (hh.time[i].startsWith(day) && +hh.time[i].slice(11, 13) % 3 === 0) h += '<div class="wr"><span>' + hh.time[i].slice(11, 16) + '</span><i class="fa-solid ' + C.wxIc(hh.weather_code[i], hh.is_day[i]) + '"></i><b>' + Math.round(hh.temperature_2m[i]) + '°</b><small>' + H(T('pocitově {0}°', Math.round(hh.apparent_temperature[i]))) + '</small><span class="pp' + (hh.precipitation_probability[i] >= 50 ? ' hi' : '') + '"><i class="fa-solid fa-droplet"></i>' + (hh.precipitation_probability[i] || 0) + ' %</span><small>' + Math.round(hh.wind_speed_10m[i]) + ' km/h</small></div>';
    h += '</div></div>';
   }
   h += '</div>';
  });
  h += '</div><div class="pl-note">' + H(T('Předpověď: Open-Meteo (modely ICON, ECMWF a další). Aktualizováno {0}.', MG.hm2(MG.nowMin() - (Date.now() - j._at) / 60000))) + '</div>';
  return h;
 };
})();
