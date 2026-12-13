/* ===== mhdGO – jízdné: integrované systémy krajů, ceníky a nákup =====
 Konkrétní ceny uvádíme jen tam, kde se shodují oficiální tarif a další zdroje (s datem platnosti).
 Jinde je odkaz na oficiální ceník – tarify se v roce 2026 v několika krajích měnily. Ověřeno v listopadu 2026. */
(function(){
 const T = MG.tickets = {};
 const IDOS = 'https://idos.cz/vlakyautobusymhdvse/spojeni/';
 T.SYS = [
  {id: 'PID', name: 'PID', full: 'Pražská integrovaná doprava', kraje: ['PHA', 'STC'], web: 'https://pid.cz/',
   links: [['Tarif PID od 1. 1. 2026 (PDF)', 'https://pid.cz/wp-content/uploads/ke-stazeni/tarif/Tarif_PID_2026-01-01.pdf'], ['Nový tarif 2026 – vysvětlení', 'https://pid.cz/neplatvicnezmusis/']],
   buy: [['fa-mobile-screen', 'Aplikace PID Lítačka', 'nejlevnější jednotlivé jízdné'], ['fa-ticket', 'Papírová jízdenka', 'automaty a předprodej'], ['fa-comment-sms', 'SMS jízdenka', 'jen v Praze, nejdražší varianta']],
   prices: {title: 'Praha (pásma P, 0, B) – základní jízdné', valid: 'platí od 1. 1. 2026', cols: ['Lítačka', 'papír', 'SMS'], rows: [['30 minut', 36, 39, 42], ['90 minut', 46, 50, 55]],
    note: 'Zlevněné jízdné: 30 min 18 / 19 Kč, 90 min 23 / 25 Kč (Lítačka / papír). Mimo Prahu se cena řídí počtem pásem.'}},
  {id: 'IDSJMK', name: 'IDS JMK', full: 'Integrovaný dopravní systém Jihomoravského kraje', kraje: ['JHM'], web: 'https://www.idsjmk.cz/',
   links: [['Tarif IDS JMK (PDF)', 'https://content.idsjmk.cz/cenik/Tarif.pdf'], ['E-shop a elektronické jízdenky', 'https://www.idsjmk.cz/a/eoc.html']],
   buy: [['fa-globe', 'E-shop a elektronické jízdenky IDS JMK', 'jízdenky do mobilu i předplatné'], ['fa-ticket', 'Papírová jízdenka', 'automaty a předprodej']],
   tip: 'Nový tarif IDS JMK platí od 1. 10. 2026 – aktuální ceny jsou v tarifu.'},
  {id: 'ODIS', name: 'ODIS', full: 'Ostravský dopravní integrovaný systém', kraje: ['MSK'], web: 'https://www.odis.cz/',
   links: [['Koordinátor KODIS', 'https://www.kodis.cz/'], ['24hodinové a 3denní jízdné', 'https://www.kodis.cz/24hodinove-a-3denni-jizdne'], ['Ceny jízdenek DPO (Ostrava)', 'https://www.dpo.cz/pro-cestujici/jizdne-dp/ceny-jizdenek.html']],
   buy: [['fa-globe', 'Elektronické jízdenky ODIS', 'informace na odis.cz'], ['fa-comment-sms', 'SMS jízdenka', 'Ostrava'], ['fa-ticket', 'Papírová jízdenka', 'automaty, předprodej, u řidiče']]},
  {id: 'IDOL', name: 'IDOL', full: 'Integrovaná doprava Libereckého kraje', kraje: ['LBK'], web: 'https://www.iidol.cz/',
   buy: [['fa-mobile-screen', 'Aplikace Idolka', 'jednotlivé i časové jízdenky do mobilu'], ['fa-globe', 'E-shop IDOL', 'jen časové a síťové jízdenky'], ['fa-ticket', 'Jízdenka u řidiče nebo v automatu', 'přestupní jízdenky mají QR kód']]},
  {id: 'DUK', name: 'DÚK', full: 'Doprava Ústeckého kraje', kraje: ['ULK'], web: 'https://www.dopravauk.cz/',
   buy: [['fa-mobile-screen', 'Aplikace DÚKapka', 'jednotlivé i jednodenní síťové jízdenky'], ['fa-calculator', 'Počítadlo jízdného', 'cena libovolné trasy na dopravauk.cz'], ['fa-ticket', 'Jízdenka u řidiče nebo v předprodeji', '']]},
  {id: 'IREDO', name: 'IREDO', full: 'Integrovaná regionální doprava (Královéhradecký a Pardubický kraj)', kraje: ['HKK', 'PAK'], web: 'https://www.iredo.info/',
   links: [['Tarif IREDO od 14. 12. 2025 vč. ceníku (PDF)', 'https://md.gov.cz/getattachment/Dokumenty/Ministerstvo/Prepravni-a-tarifni-vestnik/Prepravni-a-tarifni-vestnik-2025/Prepravni-a-tarifni-vestnik-23-2025/Tarif-IDS-IREDO-(od-2025-12-14)-vc-Ceniku-jizdneho-IREDO.pdf.aspx']],
   buy: [['fa-ticket', 'Jízdenka u řidiče, v pokladně nebo automatu', ''], ['fa-globe', 'Informace o elektronických jízdenkách', 'iredo.info']]},
  {id: 'IDSOK', name: 'IDSOK', full: 'Integrovaný dopravní systém Olomouckého kraje', kraje: ['OLK'], web: 'https://www.idsok.cz/',
   links: [['E-shop IDSOK', 'https://eshop.idsok.cz/']],
   buy: [['fa-mobile-screen', 'Aplikace MobilOK', 'celá nabídka jízdenek IDSOK, přihlášení jako v e-shopu'], ['fa-train', 'Aplikace Můj vlak (ČD)', 'vybrané jízdenky IDSOK'], ['fa-ticket', 'Papírová jízdenka', 'dražší než elektronická']]},
  {id: 'IDESKA', name: 'IDESKA', full: 'Integrovaný dopravní systém Jihočeského kraje', kraje: ['JHC'], web: 'https://www.cd.cz/scripts/detail.php?pgid=1455',
   buy: [['fa-ticket', 'Jízdenka u dopravce', 've vlaku, u řidiče nebo v e-shopu dopravce']],
   tip: 'Od 1. 7. 2026 nahradila IDESKA dřívější IDS JK, JIKORD plus a IDS Táborska.'},
  {id: 'IDZK', name: 'IDZK', full: 'Integrovaná doprava Zlínského kraje', kraje: ['ZLK'], web: 'https://www.idzk.cz/',
   links: [['Ceník IDZK od 14. 12. 2025 (PDF)', 'https://www.arriva.cz/file/edee/downloadable-files/2026/01/2025-12__cenik_idzk_a4.pdf']],
   buy: [['fa-mobile-screen', 'Aplikace IDZK', 'časové jízdenky bez karty Zetka'], ['fa-train', 'Můj vlak a e-shop ČD', 'jízdné na vlaky v tarifu IDZK'], ['fa-ticket', 'Jízdenka u řidiče', '']],
   prices: {title: 'Síťová jízdenka IDZK', valid: 'ceník od 14. 12. 2025', cols: ['základní', 'zlevněná'], rows: [['24 hodin', 230, 115]], note: ''}},
  {id: 'VDV', name: 'VDV', full: 'Veřejná doprava Vysočiny', kraje: ['VYS'], web: '',
   links: [['Tarif Veřejné dopravy Vysočiny (PDF)', 'https://md.gov.cz/getattachment/Dokumenty/Ministerstvo/Prepravni-a-tarifni-vestnik/Prepravni-a-tarifni-vestnik-2025/Prepravni-a-tarifni-vestnik-13-2025/Tarif-Verejne-dopravy-Vysociny.pdf.aspx']],
   buy: [['fa-ticket', 'Jízdenka u řidiče nebo ve vlaku', '']]},
  {id: 'IDPK', name: 'IDPK', full: 'Integrovaná doprava Plzeňského kraje', kraje: ['PLK'], web: 'https://www.idpk.cz/',
   links: [['Plzeňské městské dopravní podniky (PMDP)', 'https://www.pmdp.cz/']],
   buy: [['fa-ticket', 'Terminál ve voze PMDP (Plzeň)', 'přestupní jízdenka na celou cestu'], ['fa-ticket', 'Jízdenka u řidiče nebo v předprodeji', '']]},
  {id: 'KVK', name: 'Karlovarský kraj', full: 'Veřejná doprava Karlovarského kraje', kraje: ['KVK'], web: '',
   buy: [['fa-ticket', 'Jízdenka u dopravce', 'u řidiče, ve vlaku nebo v e-shopu dopravce']]}
 ];
 T.TRAINS = [
  ['České dráhy', 'https://www.cd.cz/eshop/', 'e-shop a aplikace Můj vlak'],
  ['RegioJet', 'https://www.regiojet.cz/', 'místenky a jízdenky'],
  ['Leo Express', 'https://www.leoexpress.com/', ''],
  ['Arriva', 'https://www.arriva.cz/', 'vlaky i autobusy']
 ];
 /* dopravce spoje: vzor patří k jedné licenci, takže jeho dopravce je jistý (pole „a“ vzoru);
    ve starších datech bez něj: jediný dopravce linky, jinak všichni dopravci linky */
 T.carrierOf = (L, p) => {
  const a = (L && L.a) || [];
  if (p && p.a != null && a[p.a]) return {names: [a[p.a]], sure: true};
  return {names: a, sure: a.length === 1};
 };
 /* e-shopy dopravců (stránka nákupu; odkaz s předvyplněným spojem dopravci veřejně nenabízejí) */
 T.SHOPS = [
  [/České dráhy/i, 'České dráhy', 'https://www.cd.cz/eshop/', 'e-shop ČD'],
  [/RegioJet|Student Agency/i, 'RegioJet', 'https://regiojet.cz/', 'RegioJet'],
  [/Leo Express/i, 'Leo Express', 'https://www.leoexpress.com/cs', 'Leo Express'],
  [/FlixBus|Flix/i, 'FlixBus', 'https://shop.flixbus.cz/', 'FlixBus'],
  [/GW ?Train|GW BUS/i, 'GW Train Regio', 'https://www.gwtr.cz/', 'GW Train'],
  [/Arriva/i, 'Arriva', 'https://shop.arriva.cz/', 'e-shop Arriva']
 ];
 /* přímo nákup (e-shop), ne úvodní stránka systému; kde web jízdenky na jednu cestu neprodává, je to v popisu */
 T.SYS_SHOP = {
  PID: ['https://www.pidlitacka.cz/', 'jednotlivé jízdenky v aplikaci PID Lítačka, předplatné na pidlitacka.cz'],
  IDSJMK: ['https://eshop.idsjmk.cz/', 'e-shop IDS JMK'],
  ODIS: ['https://www.odiska.cz/', 'e-shop ODIS (ODISka)'],
  IDSOK: ['https://eshop.idsok.cz/', 'e-shop IDSOK'],
  IDPK: ['https://www.cd.cz/eshop/jizdenky-IDPK/default.htm', 'jízdenky IDPK v e-shopu ČD'],
  IDZK: ['https://www.cd.cz/eshop/', 'jízdné IDZK ve vlaku v e-shopu ČD, v autobusu u řidiče'],
  DUK: ['https://www.cd.cz/eshop/', 'jízdenky DÚK v aplikaci DÚKapka nebo Můj vlak'],
  IREDO: ['https://www.cd.cz/eshop/', 'jízdenky IREDO v aplikaci IREDO, ve vlaku i v e-shopu ČD'],
  IDOL: ['https://www.cd.cz/eshop/', 'jízdenky IDOL v aplikaci Idolka, ve vlaku i v e-shopu ČD']
 };
 const fold = s => MG.fold(String(s || '')).replace(/\s+/g, '');
 /* kde koupit jízdenku na spoj: vlak a dálkový autobus u dopravce, MHD a regionální doprava v systému kraje
    → {label, url, how, sys?, carrier?} nebo null (jen u řidiče) */
 T.buyLink = (L, p) => {
  if (!L) return null;
  const names = T.carrierOf(L, p).names;
  const shop = () => { for (const n of names) for (const [re, label, url, short] of T.SHOPS) if (re.test(n)) return {label, url, short, how: 'e-shop dopravce', carrier: true}; return null; };
  const sysLink = () => {
   const s = L.sys ? T.SYS.find(x => fold(x.name) === fold(L.sys) || fold(x.id) === fold(L.sys)) : null; if (!s) return null;
   const d = T.SYS_SHOP[s.id]; if (d) return {label: s.name, url: d[0], how: d[1], sys: s, short: s.name};
   const l = (s.links || []).find(x => /e-shop|eshop|elektronick|aplikac/i.test(x[0]));
   const url = l ? l[1] : s.web; if (!url) return null;
   return {label: s.name, url, how: l ? l[0] : 'jízdné ' + s.name, sys: s, short: s.name};
  };
  return L.k === 'vlak' || L.k === 'mezi' ? shop() || sysLink() : sysLink() || shop();
 };
 /* kde jde jízdenku zaplatit platební kartou přímo ve voze – jen ověřené (oficiální weby a tiskové zprávy, prosinec 2026);
    jinde to neuvádíme. Platba kartou ve voze je doplňková služba, při poruše terminálu platí hotovost nebo aplikace. */
 const CITY = ['mhd', 'tram', 'trol'];
 T.CARD = [
  [/České dráhy/i, ['vlak'], 'Ve vlaku zaplatíte kartou u průvodčího.'],
  [/Dopravní podnik hl\. ?m\. ?Prahy/i, CITY, 'Kartou i ve voze – bezkontaktní terminál v tramvaji, autobusu i trolejbusu.'],
  [/Dopravní podnik města Brna/i, CITY, 'Kartou i ve voze – přiložte kartu k validátoru.'],
  [/^DPO$|Dopravní podnik Ostrava/i, CITY, 'Kartou i ve voze – přiložte kartu k validátoru.'],
  [/Městský dopravní podnik Opava/i, CITY, 'Kartou i ve voze (bezkontaktně).'],
  [/Plzeňské městské dopravní podniky/i, CITY, 'Kartou i ve voze – terminál vytiskne jízdenku.'],
  [/Dopravní podnik města Olomouce/i, CITY, 'Kartou i ve voze – terminál ve voze.'],
  [/Dopravní podnik města Pardubic/i, CITY, 'Kartou i ve voze (bezkontaktně).'],
  [/Dopravní podnik města Hradce Králové/i, CITY, 'Kartou i ve voze – terminál ve voze (i mobilem nebo hodinkami).'],
  [/Dopravní podnik měst Liberce a Jablonce/i, CITY, 'Kartou i ve voze – validátor vytiskne jízdenku.']
 ];
 T.cardOnBoard = (L, p) => {
  if (!L) return null;
  const c = T.carrierOf(L, p), names = c.names;
  for (const [re, kinds, txt] of T.CARD) if (kinds.includes(L.k) && names.length && (c.sure ? re.test(names[0]) : names.every(n => re.test(n)))) return txt;
  /* PID: příměstské a regionální autobusy prodávají jízdenky u řidiče i na kartu */
  if (/^PID$/i.test(L.sys || '') && (L.k === 'regio' || L.k === 'mezi')) return 'Kartou i u řidiče (bezkontaktně).';
  return null;
 };
 T.forKraj = code => T.SYS.find(s => s.kraje.includes(code)) || null;
 T.forPoint = (lat, lon) => { const D = MG.D; if (!D.geo) return null; const oi = D.okresAt(lat, lon); if (oi < 0) return null; const k = D.kraj(oi); return k ? T.forKraj(k.code) : null; };
 T.idos = (from, to, ymd, t) => IDOS + '?f=' + encodeURIComponent(from) + '&t=' + encodeURIComponent(to) + (ymd ? '&date=' + ymd.split('-').reverse().map(Number).join('.') : '') + (t != null ? '&time=' + MG.hm(t) : '');
 /* pro AI rádce: strukturovaný výpis (jen ověřené ceny) */
 T.summary = (s) => s && ({system: s.name + ' – ' + s.full, web: s.web || null, verified_prices: s.prices ? {area: s.prices.title, valid: s.prices.valid, currency: 'CZK', columns: s.prices.cols, rows: s.prices.rows, note: s.prices.note || ''} : null,
  how_to_buy: s.buy.map(b => b[1] + (b[2] ? ' (' + b[2] + ')' : '')), official_links: (s.links || []).map(l => ({title: l[0], url: l[1]})), note: s.tip || ''});
})();
