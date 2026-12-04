import { createHash } from 'node:crypto';
import { readGlb, Refused, triangles } from './gltf.mjs';
import { encodeRgba } from './png.mjs';
import { capture, degrees, layout } from './ring.mjs';

const srgb = (c) => Math.round(255 * Math.min(1, Math.max(0, c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055)));

export function impostor(params, file) {
  const glb = readGlb(file);
  const textured = (glb.json.materials ?? []).findIndex((m) => m?.pbrMetallicRoughness?.baseColorTexture);
  if (textured >= 0) throw new Refused(`the material ${glb.json.materials[textured].name ?? textured} has a base color texture, which this tool doesn't sample; only base color factors`);
  const mesh = triangles(glb);
  const { n, tile, below } = layout(params);
  const data = new Uint8Array(params.size * params.size * 4);
  const covered = [];
  for (let view = 0; view < params.views; view++) {
    const owner = capture(mesh, view, params.views, below, tile);
    const [ox, oy] = [(view % n) * tile, Math.floor(view / n) * tile];
    let pixels = 0;
    for (let y = 0; y < tile; y++) for (let x = 0; x < tile; x++) {
      const t = owner[y * tile + x];
      if (t < 0) continue;
      pixels++;
      const c = mesh.colours[t];
      data.set([srgb(c[0]), srgb(c[1]), srgb(c[2]), 255], ((oy + y) * params.size + ox + x) * 4);
    }
    covered.push({ view, degrees: degrees(view, params.views), pixels });
  }
  const atlas = encodeRgba(params.size, params.size, data);
  const receipt = { views: params.views, size: params.size, below_px: below, tile, tiles_a_side: n, maps: params.maps, atlas: createHash('sha256').update(atlas).digest('hex'), covered };
  return { atlas, receipt: Buffer.from(`${JSON.stringify(receipt)}\n`, 'utf8') };
}
