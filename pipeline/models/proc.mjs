/* zpracování modelů ze Sketchfabu (CC BY) pro 3D mapu: na střed, na zem, délka podél osy Z, předek k +Z,
   skutečná velikost v metrech, zjednodušená síť a menší textury */
import {NodeIO, VertexLayout} from '@gltf-transform/core';
import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {dedup, prune, flatten, join, weld, simplify, getBounds, palette, normals} from '@gltf-transform/functions';
import {MeshoptSimplifier} from 'meshoptimizer';
import sharp from 'sharp';
const [, , inp, out, scale = '1', rotY = '0', ratio = '0.5', tex = '512', err = '0.0005', mode = '', cfgPath = ''] = process.argv;
/* normály „auto smooth“: hladké uvnitř ploch, ostré na hranách nad 40° (indexovaná síť, jen POSITION) */
function autoSmooth(pr, deg) {
 const P = pr.getAttribute('POSITION'), I = pr.getIndices(); if (!P || !I) return;
 const pos = P.getArray(), idx = I.getArray(), nt = idx.length / 3, fn = new Float32Array(nt * 3), cos = Math.cos(deg * Math.PI / 180);
 for (let t = 0; t < nt; t++) {
  const a = idx[3 * t] * 3, b = idx[3 * t + 1] * 3, c = idx[3 * t + 2] * 3;
  const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
  let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; const l = Math.hypot(x, y, z) || 1; fn[3 * t] = x / l; fn[3 * t + 1] = y / l; fn[3 * t + 2] = z / l;
 }
 const vf = new Map(); for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) { const v = idx[3 * t + k]; let L = vf.get(v); if (!L) vf.set(v, L = []); L.push(t); }
 const outP = [], outN = [], src = [], outI = new Uint32Array(idx.length), key = new Map();
 for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) {
  const v = idx[3 * t + k]; let nx = 0, ny = 0, nz = 0; const grp = [];
  for (const u of vf.get(v)) { const d = fn[3 * t] * fn[3 * u] + fn[3 * t + 1] * fn[3 * u + 1] + fn[3 * t + 2] * fn[3 * u + 2]; if (d >= cos) { nx += fn[3 * u]; ny += fn[3 * u + 1]; nz += fn[3 * u + 2]; grp.push(u); } }
  const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
  const kk = v + ':' + Math.round(nx * 50) + ',' + Math.round(ny * 50) + ',' + Math.round(nz * 50);
  let id = key.get(kk); if (id == null) { id = outP.length / 3; key.set(kk, id); outP.push(pos[3 * v], pos[3 * v + 1], pos[3 * v + 2]); outN.push(nx, ny, nz); src.push(v); }
  outI[3 * t + k] = id;
 }
 for (const sem of pr.listSemantics()) { if (sem === 'POSITION' || sem === 'NORMAL') continue; const A = pr.getAttribute(sem), arr = A.getArray(), n = A.getElementSize(), na = new arr.constructor(src.length * n); src.forEach((v, i) => { for (let q = 0; q < n; q++) na[i * n + q] = arr[v * n + q]; }); A.setArray(na); }
 P.setArray(new Float32Array(outP));
 const N = pr.getAttribute('NORMAL') || docRef.createAccessor().setType('VEC3').setBuffer(P.getBuffer()); N.setArray(new Float32Array(outN)); pr.setAttribute('NORMAL', N);
 I.setArray(outP.length / 3 > 65535 ? outI : new Uint16Array(outI));
}
let docRef;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).setVertexLayout(VertexLayout.SEPARATE);
const doc = await io.read(inp); const root = doc.getRoot(); docRef = doc;
for (const e of root.listExtensionsUsed()) e.dispose();
for (const a of root.listAnimations()) a.dispose();
/* úpravy materiálů: vnitřek pryč (na mapě není vidět), barvy podle skutečného nátěru, okna neprůhledná */
if (cfgPath) {
 const fs0 = await import('fs'); const cfg = JSON.parse(fs0.readFileSync(cfgPath, 'utf8'));
 for (const m of root.listMaterials()) {
  const n = m.getName();
  if ((cfg.drop || []).includes(n)) { for (const me of root.listMeshes()) for (const pr of me.listPrimitives()) if (pr.getMaterial() === m) pr.dispose(); m.dispose(); continue; }
  if (cfg.color && cfg.color[n]) m.setBaseColorFactor(cfg.color[n]);
  if ((cfg.opaque || []).includes(n)) { m.setAlphaMode('OPAQUE'); const c = m.getBaseColorFactor(); m.setBaseColorFactor([c[0], c[1], c[2], 1]); }
  if (cfg.emissiveOff) m.setEmissiveFactor([0, 0, 0]);
  if (cfg.glassDark && (m.getAlphaMode() === 'BLEND' || /glass|window|okno|sklo/i.test(n))) { m.setAlphaMode('OPAQUE'); m.setBaseColorTexture(null); m.setBaseColorFactor([0.03, 0.035, 0.045, 1]); m.setMetallicFactor(0.2); m.setRoughnessFactor(0.15); }
 }
 /* nátěr dopravce: barvy v rozsahu odstínu (textury po pixelech se zachováním stínování, barvy materiálů) */
 if (cfg.hue && cfg.hue.length) {
  const hsv = (R, G, B) => { const mx = Math.max(R, G, B), mn = Math.min(R, G, B), s = mx ? (mx - mn) / mx : 0; let h = mx === mn ? 0 : mx === R ? 60 * (((G - B) / (mx - mn)) % 6) : mx === G ? 60 * ((B - R) / (mx - mn) + 2) : 60 * ((R - G) / (mx - mn) + 4); if (h < 0) h += 360; return [h, s, mx]; };
  const hit = (ru, h, s, v) => (!ru.h || (h >= ru.h[0] && h <= ru.h[1])) && s >= (ru.s ? ru.s[0] : 0) && s <= (ru.s ? ru.s[1] : 1) && v >= (ru.v ? ru.v[0] : 0) && v <= (ru.v ? ru.v[1] : 1);
  for (const t of root.listTextures()) {
   const img = t.getImage(); if (!img) continue;
   const {data, info} = await sharp(Buffer.from(img)).ensureAlpha().raw().toBuffer({resolveWithObject: true});
   const vs = cfg.hue.map(() => []);
   for (let i = 0; i < data.length; i += 4) { const [h, s2, v] = hsv(data[i] / 255, data[i + 1] / 255, data[i + 2] / 255); const k = cfg.hue.findIndex(ru => hit(ru, h, s2, v)); if (k >= 0 && vs[k].length < 200000) vs[k].push(v); }
   const med = vs.map(a => { if (!a.length) return 1; a.sort((x, y) => x - y); return a[a.length >> 1] || 1; });
   let n = 0;
   for (let i = 0; i < data.length; i += 4) { const [h, s2, v] = hsv(data[i] / 255, data[i + 1] / 255, data[i + 2] / 255); const k = cfg.hue.findIndex(ru => hit(ru, h, s2, v)); if (k < 0) continue; const f = Math.max(.55, Math.min(1.12, v / med[k])), to = cfg.hue[k].to; data[i] = Math.min(255, to[0] * f); data[i + 1] = Math.min(255, to[1] * f); data[i + 2] = Math.min(255, to[2] * f); n++; }
   if (n) t.setImage(new Uint8Array(await sharp(data, {raw: {width: info.width, height: info.height, channels: 4}}).png().toBuffer())).setMimeType('image/png');
  }
  const toS = c => c <= .0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - .055, toL = c => c <= .04045 ? c / 12.92 : Math.pow((c + .055) / 1.055, 2.4);
  for (const m of root.listMaterials()) { const c = m.getBaseColorFactor(), [h, s2, v] = hsv(toS(c[0]), toS(c[1]), toS(c[2])); const ru = cfg.hue.find(r => hit(r, h, s2, v)); if (ru && !m.getBaseColorTexture()) m.setBaseColorFactor([toL(ru.to[0] / 255), toL(ru.to[1] / 255), toL(ru.to[2] / 255), c[3]]); }
 }
}
await doc.transform(dedup(), flatten(), prune());
await MeshoptSimplifier.ready;
/* mode „flat“: textury nahradit průměrnou barvou (malé vozidlo na mapě), bez UV a normál → síť jde zjednodušit mnohem víc */
if (mode === 'flat') {
 for (const m of root.listMaterials()) {
  const t = m.getBaseColorTexture();
  if (t && t.getImage()) { try { const st = await sharp(Buffer.from(t.getImage())).stats(); const c = st.channels.slice(0, 3).map(ch => Math.pow(ch.mean / 255, 2.2)); const f = m.getBaseColorFactor(); m.setBaseColorFactor([c[0] * f[0], c[1] * f[1], c[2] * f[2], f[3]]); } catch (_) {} }
  m.setBaseColorTexture(null); m.setNormalTexture(null); m.setOcclusionTexture(null); m.setMetallicRoughnessTexture(null); m.setEmissiveTexture(null);
 }
}
if (mode) for (const me of root.listMeshes()) for (const pr of me.listPrimitives()) for (const sem of pr.listSemantics()) if (sem !== 'POSITION') pr.setAttribute(sem, null);
await doc.transform(prune());
await doc.transform(palette({min: 2}), weld(), simplify({simplifier: MeshoptSimplifier, ratio: +ratio, error: +err, lockBorder: false}), join({keepNamed: false}), dedup(), prune());
if (mode) for (const me of root.listMeshes()) for (const pr of me.listPrimitives()) autoSmooth(pr, 40);
/* textury: zmenšit, bez průhlednosti → JPEG */
for (const t of root.listTextures()) {
 const img = t.getImage(); if (!img) continue;
 let s = sharp(Buffer.from(img)); const m = await s.metadata(); const max = +tex;
 let alpha = false; if (m.hasAlpha) { const st = await sharp(Buffer.from(img)).stats(); alpha = st.channels[3] && st.channels[3].min < 250; }
 s = s.resize({width: Math.min(max, m.width), height: Math.min(max, m.height), fit: 'inside'});
 const buf = alpha ? await s.png({compressionLevel: 9, palette: true}).toBuffer() : await s.jpeg({quality: 78, mozjpeg: true}).toBuffer();
 t.setImage(new Uint8Array(buf)).setMimeType(alpha ? 'image/png' : 'image/jpeg');
}
/* nový kořen: otočení (délka podél Z, předek k +Z), měřítko, posunutí na střed a na zem */
const sc = root.getDefaultScene() || root.listScenes()[0];
const kids = sc.listChildren();
const inner = doc.createNode('inner'); kids.forEach(k => { sc.removeChild(k); inner.addChild(k); });
const a = +rotY * Math.PI / 180; inner.setRotation([0, Math.sin(a / 2), 0, Math.cos(a / 2)]); inner.setScale([+scale, +scale, +scale]);
const top = doc.createNode('vehicle').addChild(inner); sc.addChild(top);
const b = getBounds(sc); top.setTranslation([-(b.min[0] + b.max[0]) / 2, -b.min[1], -(b.min[2] + b.max[2]) / 2]);
await doc.transform(prune());
await io.write(out, doc);
const b2 = getBounds(sc); let tri = 0; for (const m of root.listMeshes()) for (const p of m.listPrimitives()) { const i = p.getIndices(), q = p.getAttribute('POSITION'); tri += (i ? i.getCount() : q.getCount()) / 3; }
const fs = await import('fs');
console.log(out, Math.round(fs.statSync(out).size / 1024) + ' KB', 'size', b2.max.map((x, i) => (x - b2.min[i]).toFixed(2)).join(' x '), 'tri', Math.round(tri), 'prims', root.listMeshes().reduce((n, m) => n + m.listPrimitives().length, 0), 'tex', root.listTextures().length);
