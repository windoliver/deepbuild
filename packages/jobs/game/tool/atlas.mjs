import { crc32, deflateSync } from 'node:zlib';
import { apply, IDENTITY, joined, placed, readGlb, Refused, values, writeGlb } from './glb.mjs';
import { colourAt, nearestFace, readSource } from './source.mjs';

const PAD = 4;

function png(size, rgba) {
  const rows = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y += 1) rgba.copy(rows, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  const chunk = (type, body) => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(body.length, 0);
    head.write(type, 4, 'latin1');
    const tail = Buffer.alloc(4);
    tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), body])) >>> 0, 0);
    return Buffer.concat([head, body, tail]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

const byte = (x) => Math.round(Math.min(1, Math.max(0, x)) * 255);
const srgb = (x) => (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055);

function fill(rgba, owner, size, [a, b, c], colour, id) {
  const px = [a, b, c].map(([u, v]) => [u * size, v * size]);
  const [x0, x1] = [Math.floor(Math.min(...px.map((p) => p[0]))), Math.ceil(Math.max(...px.map((p) => p[0])))];
  const [y0, y1] = [Math.floor(Math.min(...px.map((p) => p[1]))), Math.ceil(Math.max(...px.map((p) => p[1])))];
  const area = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const whole = area(...px);
  if (!whole) return;
  for (let y = Math.max(0, y0); y < Math.min(size, y1); y += 1) {
    for (let x = Math.max(0, x0); x < Math.min(size, x1); x += 1) {
      const s = [x + 0.5, y + 0.5];
      const w = [area(px[1], px[2], s), area(px[2], px[0], s), area(px[0], px[1], s)].map((v) => v / whole);
      if (w.some((v) => v < 0)) continue;
      rgba.set(colour(w), (y * size + x) * 4);
      owner[y * size + x] = id;
    }
  }
}

function dilate(rgba, owner, size) {
  for (let pass = 0; pass < PAD; pass += 1) {
    const next = Int32Array.from(owner);
    for (let i = 0; i < size * size; i += 1) {
      if (owner[i] >= 0) continue;
      const [x, y] = [i % size, Math.floor(i / size)];
      const near = [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]].find(([u, v]) => u >= 0 && v >= 0 && u < size && v < size && owner[v * size + u] >= 0);
      if (!near) continue;
      const j = near[1] * size + near[0];
      rgba.copyWithin(i * 4, j * 4, j * 4 + 4);
      next[i] = owner[j];
    }
    owner.set(next);
  }
}

function atlas(params, bytes, source) {
  const glb = readGlb(bytes, 'the mesh');
  const size = params.size;
  const rgba = Buffer.alloc(size * size * 4);
  const owner = new Int32Array(size * size).fill(-1);
  const materials = glb.json.materials ?? [];
  const nearest = source && nearestFace(readSource(source));
  const at = new Map(placed(glb).reverse().map((item) => [item.mesh, item.matrix]));
  let faces = 0;
  (glb.json.meshes ?? []).forEach((mesh, n) => {
    for (const p of mesh.primitives) {
      if (p.attributes.TEXCOORD_1 === undefined) throw new Refused('the atlas bake reads uv1, and a primitive has no TEXCOORD_1; unwrap it first');
      const uv = values(glb, p.attributes.TEXCOORD_1);
      const order = p.indices === undefined ? uv.map((_, i) => i) : values(glb, p.indices).map(([i]) => i);
      let colour;
      if (nearest) {
        const positions = values(glb, p.attributes.POSITION).map((v) => apply(at.get(n) ?? IDENTITY, v));
        colour = (corners) => (w) => {
          const hit = nearest([0, 1, 2].map((k) => w[0] * positions[corners[0]][k] + w[1] * positions[corners[1]][k] + w[2] * positions[corners[2]][k]));
          return colourAt(hit.face, hit.w);
        };
      } else {
        const m = materials[p.material] ?? {};
        if (m.pbrMetallicRoughness?.baseColorTexture) throw new Refused(`the atlas bake reads base colour factors, and the material ${m.name ?? p.material} has a base colour texture; give the textured mesh it was made from as source`);
        const f = m.pbrMetallicRoughness?.baseColorFactor ?? [1, 1, 1, 1];
        const flat = [byte(srgb(f[0])), byte(srgb(f[1])), byte(srgb(f[2])), byte(f[3])];
        colour = () => () => flat;
      }
      for (let i = 0; i < order.length; i += 3) {
        const corners = [order[i], order[i + 1], order[i + 2]];
        fill(rgba, owner, size, corners.map((k) => uv[k]), colour(corners), faces++);
      }
    }
  });
  dilate(rgba, owner, size);
  const image = png(size, rgba);
  for (const mesh of glb.json.meshes ?? []) for (const p of mesh.primitives) p.material = 0;
  const { json, bin: packed } = joined(glb);
  const offset = packed.length + ((4 - (packed.length % 4)) % 4);
  json.bufferViews = [...(json.bufferViews ?? []), { buffer: 0, byteOffset: offset, byteLength: image.length }];
  json.images = [{ bufferView: json.bufferViews.length - 1, mimeType: 'image/png', name: 'atlas' }];
  json.samplers = [{ magFilter: 9729, minFilter: 9729 }];
  json.textures = [{ source: 0, sampler: 0 }];
  json.materials = [{ name: 'atlas', pbrMetallicRoughness: { baseColorTexture: { index: 0, texCoord: 1 }, metallicFactor: 0, roughnessFactor: 1 } }];
  const bin = Buffer.concat([packed, Buffer.alloc(offset - packed.length), image]);
  json.buffers = [{ byteLength: bin.length }];
  const receipt = { materials_in: materials.length, size, faces, padding: PAD };
  return { mesh: writeGlb(json, bin), receipt: Buffer.from(`${JSON.stringify(receipt)}\n`) };
}

const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);
const { params, inputs = {} } = JSON.parse(Buffer.concat(chunks).toString('utf8'));
let answer;
try {
  const sources = [inputs.source ?? []].flat();
  if (sources.length > 1) throw new Refused(`the atlas bake reads one source mesh, and it was given ${sources.length}`);
  const wrote = atlas(params, Buffer.from(String(inputs.mesh ?? ''), 'base64'), sources.length ? Buffer.from(String(sources[0]), 'base64') : null);
  answer = { outputs: Object.fromEntries(Object.entries(wrote).map(([n, b]) => [n, b.toString('base64')])) };
} catch (e) {
  if (!(e instanceof Refused)) throw e;
  answer = { refused: `atlas: ${e.message}` };
}
process.stdout.write(`${JSON.stringify(answer)}\n`);
