import { createHash } from 'node:crypto';
import { bend } from './bend.mjs';
import { accessor, Refused, writeGlb } from './glb.mjs';

const PLANT = process.env.DEEP_289_PLANT;
const WRITE = { 5121: ['setUint8', 1, 255], 5123: ['setUint16', 2, 65535], 5126: ['setFloat32', 4, 1] };

export function skinnedItem(json, items) {
  const skinned = items.filter((i) => json.nodes[i.node].skin !== undefined);
  if (skinned.length > 1) throw new Refused(`simplify takes a skinned .glb that places its mesh once, and this one places it ${skinned.length} times`);
  return skinned[0];
}

function file(glb, primitives) {
  const json = structuredClone(glb.json);
  const parts = [Buffer.from(glb.bin)];
  let length = glb.bin.length;
  const add = (raw, meta, target) => {
    const gap = Buffer.alloc((4 - (length % 4)) % 4);
    json.bufferViews.push({ buffer: 0, byteOffset: length + gap.length, byteLength: raw.length, target });
    json.accessors.push({ bufferView: json.bufferViews.length - 1, ...meta });
    parts.push(gap, raw);
    length += gap.length + raw.length;
    return json.accessors.length - 1;
  };
  const bytes = () => {
    json.buffers = [{ ...json.buffers?.[0], byteLength: length }, ...(json.buffers ?? []).slice(1)];
    return writeGlb(json, Buffer.concat(parts));
  };
  const own = (k, used) => Object.fromEntries(Object.entries(primitives[k].attributes).map(([name, a]) => {
    const raw = Buffer.concat(used.map((v) => a.raw.subarray(v * a.size, (v + 1) * a.size)));
    return [name, add(raw, { componentType: a.componentType, normalized: a.normalized, count: used.length, type: a.type, ...bounds(name, used.map((v) => a.values[v])) }, 34962)];
  }));
  return { json, add, bytes, own, bin: parts[0] };
}

function bounds(name, values) {
  if (name !== 'POSITION') return {};
  const by = (pick) => [0, 1, 2].map((c) => values.reduce((m, v) => pick(m, Math.fround(v[c])), values[0][c]));
  return { min: by(Math.min), max: by(Math.max) };
}

function requantize({ json, bin }, index, kept) {
  const a = json.accessors[index];
  const view = json.bufferViews[a.bufferView];
  const [write, bytes, most] = WRITE[a.componentType];
  const data = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
  const { values } = accessor({ json, bin }, index);
  for (const v of kept) values[v].forEach((w, c) => {
    const at = (view.byteOffset ?? 0) + (a.byteOffset ?? 0) + v * (view.byteStride || 4 * bytes) + c * bytes;
    const coarse = Math.round(w * 15) / 15;
    data[write](at, most === 1 ? coarse : Math.round(coarse * most), true);
  });
}

function made(call) {
  try { return bend(call).levels; } catch (e) { throw new Refused(e.message); }
}

function played(json, from, levels) {
  for (const animation of json.animations ?? []) {
    animation.channels = animation.channels.flatMap((c) => (c.target.node === from && c.target.path === 'weights' ? levels.map((node) => ({ ...c, target: { ...c.target, node } })) : [c]));
  }
}

export function simplifySkinned({ glb, item, primitives, firsts, targets, triangles, params, bytes }) {
  const starts = primitives.map((_, k) => primitives.slice(0, k).reduce((n, p) => n + p.count, 0));
  const kept = params.keep.filter((n) => primitives.every((p) => p.attributes[n]));
  const aware = params.skin === 'aware';
  const levels = made({
    glb: Buffer.from(bytes).toString('base64'), node: item.node, posed: params.posed, targets, auto: params.auto, error: params.error,
    joint_rule: aware && PLANT !== 'skips-joint-test', bends: aware && PLANT !== 'bind-pose-only', lock_border: params.lock_border,
    welds: params.weld ? primitives.flatMap((p, k) => firsts(p).map((v) => v + starts[k])) : [],
    kept: kept.length ? primitives.flatMap((p) => Array.from({ length: p.count }, (_, v) => kept.flatMap((a) => p.attributes[a].values[v]))) : [],
  });
  if (PLANT === 'flips-triangle') levels.forEach((l) => l.indices.splice(0, 2, l.indices[1], l.indices[0]));
  if (PLANT === 'log-leaves-one-out') levels.forEach((l) => l.log.pop());
  const out = file(glb, primitives);
  const node = { ...out.json.nodes[item.node] };
  const mesh = out.json.meshes[item.mesh];
  out.json.meshes = [];
  for (const n of out.json.nodes.filter((n) => n.mesh !== undefined)) for (const key of ['mesh', 'skin', 'weights']) delete n[key];
  const drawn = levels.map((_, i) => out.json.nodes.length + i);
  const scene = out.json.scenes?.[out.json.scene ?? 0];
  levels.forEach((level, i) => {
    const faces = primitives.map(() => []);
    for (let t = 0; t < level.indices.length; t += 3) {
      const k = starts.findLastIndex((s) => s <= level.indices[t]);
      faces[k].push(...level.indices.slice(t, t + 3).map((v) => v - starts[k]));
    }
    const used = faces.map((f) => [...new Set(f)].sort((a, b) => a - b));
    if (PLANT === 'requantizes-weights') mesh.primitives.forEach((p, k) => requantize(out, p.attributes.WEIGHTS_0, used[k]));
    const own = PLANT === 'new-vertex-buffer';
    out.json.meshes.push({
      ...mesh,
      primitives: mesh.primitives.map((p, k) => ({
        ...p, ...(own ? { attributes: out.own(k, used[k]) } : {}),
        indices: out.add(Buffer.from(Uint32Array.from(own ? faces[k].map((v) => used[k].indexOf(v)) : faces[k]).buffer), { componentType: 5125, count: faces[k].length, type: 'SCALAR' }, 34963),
      })),
    });
    out.json.nodes.push({ name: `lod${i + 1}`, mesh: out.json.meshes.length - 1, skin: node.skin, ...(node.weights ? { weights: node.weights } : {}) });
    scene?.nodes?.push(drawn[i]);
  });
  played(out.json, item.node, drawn);
  const told = levels.map((l, i) => ({
    level: i + 1, triangles: l.indices.length / 3, vertices: new Set(l.indices).size, error: l.error, bind_error: l.bind_error,
    posed_error: PLANT === 'bind-pose-only' ? l.bind_error : l.posed_error, worst_joint: l.worst_joint,
    cross_joint_collapses: PLANT === 'skips-joint-test' ? 0 : l.cross_joint_collapses,
    collapse_log: createHash('sha256').update(JSON.stringify(l.log)).digest('hex'),
  }));
  return {
    lods: out.bytes(),
    receipt: Buffer.from(`${JSON.stringify({ triangles_in: triangles, levels: told })}\n`),
    collapses: Buffer.from(`${JSON.stringify({ levels: levels.map((l) => l.log) })}\n`),
  };
}
