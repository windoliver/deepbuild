import { primitivesOf, readGlb } from './glb.mjs';

const BOUND = 1e-6;
const DEGENERATE = 1e-12;
const NAMED = 64;
const fixed = (n) => String(Number(n.toPrecision(6)));
const uvSigned = (a, b, c) => ((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2;

export function checkTangents(params, outputs) {
  const glb = readGlb(outputs.mesh);
  let receipt;
  try { receipt = JSON.parse(Buffer.from(outputs.receipt ?? '').toString('utf8')); } catch { receipt = undefined; }
  const uvName = params.uv === 'uv1' ? 'TEXCOORD_1' : 'TEXCOORD_0';
  const corners = [];
  const found = [];
  const degenerate = [];
  let base = 0;
  (glb.json.meshes ?? []).forEach((_, m) => primitivesOf(glb, m).forEach((p, k) => {
    const where = `mesh ${m} primitive ${k}`;
    const t = p.attributes.TANGENT?.values;
    const n = p.attributes.NORMAL?.values;
    const uv = p.attributes[uvName]?.values;
    const F = p.indices.length / 3;
    if (!t || !n || !uv) { found.push(`${where} lacks ${['TANGENT', 'NORMAL', uvName].filter((a) => !p.attributes[a]).join(', ')}`); base += F; return; }
    const areas = Array.from({ length: F }, (_, f) => uvSigned(...[0, 1, 2].map((c) => uv[p.indices[f * 3 + c]])));
    const total = areas.reduce((s, a) => s + Math.abs(a), 0);
    for (let f = 0; f < F; f += 1) {
      const flat = Math.abs(areas[f]) < DEGENERATE * total;
      if (flat) degenerate.push(base + f);
      for (let c = 0; c < 3; c += 1) {
        const v = p.indices[f * 3 + c];
        const [x, y, z, w] = t[v];
        const nl = Math.hypot(...n[v]) || 1;
        const length = Math.hypot(x, y, z);
        const along = (x * n[v][0] + y * n[v][1] + z * n[v][2]) / nl;
        const wrong = [];
        if (!(Math.abs(length - 1) <= BOUND)) wrong.push(`its tangent's length is ${fixed(length)}, not 1`);
        if (!(Math.abs(along) <= BOUND)) wrong.push(`t · n is ${fixed(along)}, not 0`);
        if (!flat && w !== Math.sign(areas[f])) wrong.push(`w is ${w}, and its face's UV area is ${areas[f] > 0 ? 'positive' : 'negative'}`);
        if (wrong.length) corners.push(`${where} face ${f} corner ${c} (vertex ${v}): ${wrong.join('; ')}`);
      }
    }
    base += F;
  }));
  found.push(...corners.slice(0, NAMED));
  if (corners.length > NAMED) found.push(`and ${corners.length - NAMED} more corners`);
  const listed = Array.isArray(receipt?.degenerate) ? [...receipt.degenerate].sort((a, b) => a - b) : receipt?.degenerate;
  if (JSON.stringify(listed) !== JSON.stringify(degenerate)) found.push(`the receipt lists the faces of no UV area as ${JSON.stringify(listed)}, and they are ${JSON.stringify(degenerate)}`);
  return found;
}
