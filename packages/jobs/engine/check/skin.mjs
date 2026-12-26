import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { bend } from './bend.mjs';
import { itemsOf, primitivesOf, readGlb } from './glb.mjs';

const AGREES = 1e-9;
const turned = ([a, b, c]) => { const k = Math.min(a, b, c); return (k === a ? [a, b, c] : k === b ? [b, c, a] : [c, a, b]).join('/'); };
const faces = (indices) => Array.from({ length: indices.length / 3 }, (_, t) => indices.slice(3 * t, 3 * t + 3));

function replayed(indices, log) {
  const onto = new Map();
  for (const [from, to] of [...log].reverse()) onto.set(from, onto.get(to) ?? to);
  return faces(indices.map((v) => onto.get(v) ?? v)).filter(([a, b, c]) => a !== b && b !== c && a !== c);
}

function apart(have, want) {
  const left = new Map();
  for (const f of want) left.set(turned(f), (left.get(turned(f)) ?? 0) + 1);
  const extra = have.map(turned).find((f) => { const n = left.get(f) ?? 0; left.set(f, n - 1); return n === 0; });
  return extra ?? [...left].find(([, n]) => n > 0)?.[0];
}

function ownVertices(level, held, source, starts) {
  if (held.length !== source.length) return `${level} has ${held.length} primitives, and the input ${source.length}`;
  for (const [k, p] of held.entries()) {
    if (p.count !== source[k].count) return `${level}'s primitive ${k} has a vertex buffer of its own, of ${p.count} vertices where the input's holds ${source[k].count}`;
    for (const [name, a] of Object.entries(source[k].attributes)) {
      const b = p.attributes[name];
      if (!b) return `${level}'s primitive ${k} lacks ${name}, which the input has`;
      if (b.raw.equals(a.raw)) continue;
      const v = [...p.indices, ...a.values.keys()].find((i) => !b.raw.subarray(i * b.size, (i + 1) * b.size).equals(a.raw.subarray(i * a.size, (i + 1) * a.size)));
      return `${level}'s vertex ${starts[k] + v} has ${name} ${b.values[v].join(', ')}, and the input's vertex ${starts[k] + v} has ${a.values[v].join(', ')}`;
    }
  }
  return null;
}

function stored({ json, bin }, index) {
  const viewed = (part) => {
    const { byteOffset = 0, byteLength, byteStride } = json.bufferViews[part.bufferView] ?? {};
    return { ...part, bufferView: { byteStride, bytes: bin.subarray(byteOffset, byteOffset + (byteLength ?? 0)) } };
  };
  const { sparse, ...a } = json.accessors[index];
  return [viewed(a), ...(sparse ? [sparse.count, viewed(sparse.indices), viewed(sparse.values)] : [])];
}

function bending({ json, bin }, at) {
  const { mesh, skin, weights } = json.nodes[at];
  const read = (a) => stored({ json, bin }, a);
  const { joints, skeleton, inverseBindMatrices: binds } = json.skins?.[skin] ?? {};
  return {
    joints, skeleton, binds: binds === undefined ? null : read(binds),
    morphs: [weights ?? json.meshes[mesh].weights, json.meshes[mesh].extras?.targetNames, json.meshes[mesh].primitives.map((p) => (p.targets ?? []).map((t) => Object.entries(t).map(([name, a]) => [name, read(a)])))],
    played: (json.animations ?? []).map(({ channels, samplers }) => channels.filter((c) => c.target.node === at && c.target.path === 'weights').map((c) => [read(samplers[c.sampler].input), read(samplers[c.sampler].output), samplers[c.sampler].interpolation])),
  };
}

function ownBody(node, lods, glb, item) {
  const [held, want] = [bending(lods, lods.json.nodes.indexOf(node)), bending(glb, item.node)];
  const same = (key) => isDeepStrictEqual(held[key], want[key]);
  if (!held.joints) return `${node.name} has no skin, so no joint bends it`;
  if (!same('joints') || !same('skeleton')) return `${node.name}'s skin lists the joints ${held.joints.join(', ')}, and the input's ${want.joints.join(', ')}`;
  if (!same('binds')) return `${node.name}'s skin has inverse bind matrices that aren't the input's`;
  const place = ({ mesh: _mesh, skin: _skin, weights: _weights, ...n }) => n;
  const moved = glb.json.nodes.findIndex((n, i) => !isDeepStrictEqual(place(lods.json.nodes[i] ?? {}), place(n)));
  if (moved >= 0) return `${node.name} hangs on joints that aren't the input's: node ${moved}, ${glb.json.nodes[moved].name ?? 'unnamed'}, differs`;
  if (!same('morphs')) return `${node.name}'s morph targets aren't the input's`;
  if (!same('played')) return `${node.name} doesn't play the input's morph weights`;
  return null;
}

export function checkSkin(params, input, outputs) {
  const glb = readGlb(input);
  const item = itemsOf(glb.json).find((i) => glb.json.nodes[i.node].skin !== undefined);
  if (!item) return { found: [], readings: {} };
  for (const name of ['lods', 'receipt', 'collapses']) if (!outputs[name]) return { found: [`simplify of a skinned mesh wrote no ${name}`], readings: {} };
  const source = primitivesOf(glb, item.mesh);
  const starts = source.map((_, k) => source.slice(0, k).reduce((n, p) => n + p.count, 0));
  const indices = source.flatMap((p, k) => p.indices.map((v) => v + starts[k]));
  const lods = readGlb(outputs.lods);
  const receipt = JSON.parse(outputs.receipt.toString('utf8'));
  const logs = JSON.parse(outputs.collapses.toString('utf8')).levels;
  const nodes = (lods.json.nodes ?? []).filter((n) => /^lod\d+$/.test(n.name ?? ''));
  const found = [];
  if (logs.length !== nodes.length || receipt.levels.length !== nodes.length) found.push(`the lods hold ${nodes.length} levels, the receipt ${receipt.levels.length} and the collapse logs ${logs.length}`);
  const levels = nodes.map((n) => primitivesOf(lods, n.mesh));
  const buffers = new Set(nodes.map((n) => JSON.stringify(lods.json.meshes[n.mesh].primitives.map((p) => Object.entries(p.attributes).sort()))));
  if (buffers.size > 1) found.push(`the levels ${nodes.map((n) => n.name).join(', ')} read ${buffers.size} vertex buffers, and the levels of a skinned mesh share the input's`);
  const drawn = levels.map((held) => held.flatMap((p, k) => p.indices.map((v) => v + (starts[k] ?? 0))));
  const { levels: measured, dominant, joints, bend: angle } = bend({ glb: Buffer.from(input).toString('base64'), node: item.node, posed: params.posed, measure: drawn.map((l) => l.filter((v) => v < starts.at(-1) + source.at(-1).count)) });
  const readings = {};
  nodes.forEach((node, i) => {
    const { name } = node;
    const told = receipt.levels[i] ?? {};
    const log = logs[i] ?? [];
    const bent = measured[i];
    readings[`${name}.bind_error`] = bent.bind_error;
    readings[`${name}.posed_error`] = bent.posed_error;
    const own = ownVertices(name, levels[i], source, starts);
    if (own) found.push(own);
    const body = ownBody(node, lods, glb, item);
    if (body) found.push(body);
    if (!drawn[i].length) found.push(`${name} has no triangles, so there is nothing of it to measure`);
    if (createHash('sha256').update(JSON.stringify(log)).digest('hex') !== told.collapse_log) found.push(`${name}'s collapse log isn't the one its receipt names`);
    const crossed = log.filter(([from, onto]) => dominant[from] !== dominant[onto]);
    if (params.skin === 'aware' && crossed.length) {
      const [from, onto] = crossed[0];
      found.push(`${name} collapses ${crossed.length} edges across joints, the first ${from}/${onto} from ${joints[dominant[from]]} to ${joints[dominant[onto]]}`);
    }
    if (told.cross_joint_collapses !== crossed.length) found.push(`${name}'s receipt counts ${told.cross_joint_collapses} collapses across joints, and its log holds ${crossed.length}`);
    const wrong = apart(faces(drawn[i]), replayed(indices, log));
    if (wrong) found.push(`${name}'s collapse log doesn't give its triangles: replayed on the input's indices, the triangle ${wrong} differs`);
    if (bent.posed_error > params.error) found.push(`${name}'s posed error ${bent.posed_error} passes ${params.error} with the joint ${bent.worst_joint} bent ${angle}°`);
    for (const key of ['bind_error', 'posed_error']) if (!(Math.abs(told[key] - bent[key]) <= AGREES)) found.push(`${name}'s receipt gives ${key} ${told[key]}, and the check measures ${bent[key]} at the joint ${bent.worst_joint}`);
  });
  return { found, readings };
}
