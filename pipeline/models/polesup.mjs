/* varianta trolejbusu se zvednutými sběrači: trojúhelníky tyčí (úzký pruh x≈±0,28 m nad střechou, za středem vozu)
   se oddělí do vlastní části a otočí kolem kloubu o úhel φ (konec tyče se zvedne k troleji ~5,5 m nad silnicí) */
import {NodeIO, VertexLayout} from '@gltf-transform/core';
import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {prune, getBounds} from '@gltf-transform/functions';
const [, , inp, out, deg = '22'] = process.argv;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).setVertexLayout(VertexLayout.SEPARATE);
const doc = await io.read(inp), root = doc.getRoot();
const phi = +deg * Math.PI / 180, cs = Math.cos(phi), sn = Math.sin(phi);
let moved = 0;
for (const node of root.listNodes()) {
 const mesh = node.getMesh(); if (!mesh) continue; const W = node.getWorldMatrix(), s = Math.hypot(W[0], W[1], W[2]), t = [W[12], W[13], W[14]];
 /* svět = s·R·lokál + t (R ortonormální) → lokál = Rᵀ(svět − t)/s */
 const toW = (x, y, z) => [W[0] * x + W[4] * y + W[8] * z + W[12], W[1] * x + W[5] * y + W[9] * z + W[13], W[2] * x + W[6] * y + W[10] * z + W[14]];
 const toL = (a) => { const d = [a[0] - t[0], a[1] - t[1], a[2] - t[2]]; return [(W[0] * d[0] + W[1] * d[1] + W[2] * d[2]) / (s * s), (W[4] * d[0] + W[5] * d[1] + W[6] * d[2]) / (s * s), (W[8] * d[0] + W[9] * d[1] + W[10] * d[2]) / (s * s)]; };
 const dirW = (x, y, z) => [W[0] * x + W[4] * y + W[8] * z, W[1] * x + W[5] * y + W[9] * z, W[2] * x + W[6] * y + W[10] * z].map(q => q / s);
 const dirL = (a) => [(W[0] * a[0] + W[1] * a[1] + W[2] * a[2]) / s, (W[4] * a[0] + W[5] * a[1] + W[6] * a[2]) / s, (W[8] * a[0] + W[9] * a[1] + W[10] * a[2]) / s];
 for (const prim of mesh.listPrimitives()) {
  const P = prim.getAttribute('POSITION').getArray(), I = prim.getIndices().getArray(), wp = v => toW(P[3 * v], P[3 * v + 1], P[3 * v + 2]);
  const isPole = (a) => a[1] > +(process.env.YMIN || 2.84) && a[2] < 0.3 && a[2] > -6.5 && Math.abs(Math.abs(a[0]) - 0.3) < 0.13;
  const keep = [], pole = [];
  for (let q = 0; q < I.length; q += 3) { const tri = [I[q], I[q + 1], I[q + 2]]; (tri.every(v => isPole(wp(v))) ? pole : keep).push(...tri); }
  if (!pole.length) continue;
  /* kloub = přední konec tyčí (největší z), výška střechy u kloubu */
  let zh = -1e9, yh = 0; for (const v of pole) { const a = wp(v); if (a[2] > zh) { zh = a[2]; yh = a[1]; } }
  const vs = [...new Set(pole)], map = new Map(vs.map((v, i) => [v, i]));
  const np = doc.createPrimitive().setMaterial(prim.getMaterial()).setMode(prim.getMode());
  for (const sem of prim.listSemantics()) {
   const A = prim.getAttribute(sem), arr = A.getArray(), n = A.getElementSize(), na = new arr.constructor(vs.length * n);
   vs.forEach((v, i) => { for (let k = 0; k < n; k++) na[i * n + k] = arr[v * n + k]; });
   if (sem === 'POSITION' || sem === 'NORMAL') for (let i = 0; i < vs.length; i++) {
    if (sem === 'POSITION') { const a = toW(na[3 * i], na[3 * i + 1], na[3 * i + 2]), dy = a[1] - yh, dz = a[2] - zh; const L2 = toL([a[0], yh + dy * cs - dz * sn, zh + dy * sn + dz * cs]); na[3 * i] = L2[0]; na[3 * i + 1] = L2[1]; na[3 * i + 2] = L2[2]; }
    else { const a = dirW(na[3 * i], na[3 * i + 1], na[3 * i + 2]); const L2 = dirL([a[0], a[1] * cs - a[2] * sn, a[1] * sn + a[2] * cs]); na[3 * i] = L2[0]; na[3 * i + 1] = L2[1]; na[3 * i + 2] = L2[2]; }
   }
   np.setAttribute(sem, doc.createAccessor().setType(A.getType()).setArray(na).setBuffer(A.getBuffer()).setNormalized(A.getNormalized()));
  }
  np.setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint16Array(pole.map(v => map.get(v)))).setBuffer(prim.getIndices().getBuffer()));
  prim.getIndices().setArray(I.length / 3 > 0 && Math.max(...keep) > 65535 ? new Uint32Array(keep) : new (I.constructor)(keep));
  mesh.addPrimitive(np); moved += pole.length / 3;
  console.log('kloub z', zh.toFixed(2), 'y', yh.toFixed(2), 'trojúhelníků tyčí', pole.length / 3);
 }
}
await doc.transform(prune());
await io.write(out, doc);
const b = getBounds(root.listScenes()[0]); console.log(out, 'výška', (b.max[1] - b.min[1]).toFixed(2), 'délka', (b.max[2] - b.min[2]).toFixed(2), 'přesunuto', moved);
