import { localMatrix, readAccessor, readGlb, Refused, worldMatrices, writeGlb } from './gltf.mjs';
import { jsonBytes, sha256 } from './bones.mjs';
import { lacking, REQUIRED, referenceDirection } from './humanoid.mjs';
import { fromMatrix, fromTo, IDENTITY, inv, mul, rotate, slerp } from './quat.mjs';

function skeleton(glb) {
  const nodes = glb.json.nodes ?? [];
  const parent = new Map(nodes.flatMap((n, i) => (n.children ?? []).map((c) => [c, i])));
  const world = worldMatrices(glb.json);
  const rest = nodes.map((n) => (n.rotation ? [...n.rotation] : fromMatrix(localMatrix(n))));
  const position = (i) => { const m = world.get(i); if (!m) throw new Refused(`the node ${i} is in no scene`); return [m[12], m[13], m[14]]; };
  return { nodes, parent, world, rest, position };
}

export function sampler(glb, anim, s) {
  const { input, output, interpolation = 'LINEAR' } = anim.samplers[s];
  if (interpolation === 'CUBICSPLINE') throw new Refused('the clip holds a cubic spline channel, which it doesn\'t read');
  const times = readAccessor(glb, input).values;
  const { values, width } = readAccessor(glb, output);
  return (t) => {
    let k = 0;
    while (k + 1 < times.length && times[k + 1] <= t) k++;
    const at = (i) => Array.from(values.subarray(i * width, (i + 1) * width));
    if (k + 1 >= times.length || interpolation === 'STEP' || t <= times[0]) return at(t <= times[0] ? 0 : k);
    const f = (t - times[k]) / (times[k + 1] - times[k]);
    return width === 4 ? slerp(at(k), at(k + 1), f) : at(k).map((v, i) => v + (at(k + 1)[i] - v) * f);
  };
}

function alignments(sk, map) {
  const out = {};
  const ordered = Object.keys(map.bones).sort((a, b) => depthOf(sk, map.bones[a].node) - depthOf(sk, map.bones[b].node));
  for (const bone of ordered) {
    const dir = referenceDirection(bone, map.bones, sk.position);
    if (dir) out[bone] = fromTo(dir.from, dir.to);
    else {
      let up = sk.parent.get(map.bones[bone].node);
      const owner = (n) => Object.keys(map.bones).find((b) => map.bones[b].node === n);
      while (up !== undefined && !(owner(up) && out[owner(up)])) up = sk.parent.get(up);
      out[bone] = up === undefined ? IDENTITY : out[owner(up)];
    }
  }
  return out;
}

function depthOf(sk, n) {
  let d = 0;
  for (let p = sk.parent.get(n); p !== undefined; p = sk.parent.get(p)) d++;
  return d;
}

function worldRotation(sk, n, local) {
  const chain = [];
  for (let p = n; p !== undefined; p = sk.parent.get(p)) chain.unshift(p);
  return chain.reduce((q, i) => mul(q, local(i)), IDENTITY);
}

function checkedMap(bytes, asset, which) {
  let map;
  try { map = JSON.parse(Buffer.from(bytes).toString('utf8')); } catch { throw new Refused(`the ${which} bone map isn't JSON`); }
  if (map?.profile !== 'humanoid') throw new Refused(`the ${which} bone map is of the profile ${String(map?.profile)}, not humanoid`);
  if (map.asset !== asset) throw new Refused(`the ${which} bone map maps the asset ${String(map.asset)}, not ${asset}`);
  lacking(map, REQUIRED);
  return map;
}

export function retarget(params, inputs) {
  const fromSha = sha256(inputs.from);
  const toSha = sha256(inputs.to);
  if (params.from.asset !== fromSha) throw new Refused(`from.asset names ${params.from.asset}, and the input from is ${fromSha}`);
  if (params.to !== toSha) throw new Refused(`to names ${params.to}, and the input to is ${toSha}`);
  const fromMap = checkedMap(inputs.from_map, fromSha, 'from');
  const toMap = checkedMap(inputs.to_map, toSha, 'to');
  const src = readGlb(inputs.from);
  const dst = readGlb(inputs.to);
  const anim = (src.json.animations ?? []).find((a) => a.name === params.from.animation);
  if (!anim) throw new Refused(`the asset from holds no animation ${params.from.animation}`);
  const s = skeleton(src);
  const d = skeleton(dst);
  const rot = new Map();
  const move = new Map();
  for (const c of anim.channels ?? []) {
    if (c.target?.path === 'rotation') rot.set(c.target.node, sampler(src, anim, c.sampler));
    if (c.target?.path === 'translation') move.set(c.target.node, sampler(src, anim, c.sampler));
  }
  const times = [...new Set((anim.channels ?? []).flatMap((c) => Array.from(readAccessor(src, anim.samplers[c.sampler].input).values)))].sort((a, b) => a - b);
  if (!times.length) throw new Refused(`the animation ${params.from.animation} has no keys`);
  const shared = Object.keys(toMap.bones).filter((b) => fromMap.bones[b] !== undefined);
  const aS = alignments(s, fromMap);
  const aD = alignments(d, toMap);
  const restS = Object.fromEntries(shared.map((b) => [b, worldRotation(s, fromMap.bones[b].node, (i) => s.rest[i])]));
  const restD = Object.fromEntries(shared.map((b) => [b, worldRotation(d, toMap.bones[b].node, (i) => d.rest[i])]));
  const hipsS = s.position(fromMap.bones.hips.node);
  const hipsD = d.position(toMap.bones.hips.node);
  const scale = params.root === 'keep' ? 1 : hipsD[1] / hipsS[1];
  if (!Number.isFinite(scale) || scale <= 0) throw new Refused('a skeleton\'s hips are at or below the ground, so no hip-height ratio scales root travel');
  const byNode = new Map(shared.map((b) => [toMap.bones[b].node, b]));
  const rotations = shared.map(() => []);
  const root = [];
  const hipsParent = d.parent.get(toMap.bones.hips.node);
  const parentWorld = hipsParent === undefined ? null : d.world.get(hipsParent);
  const ordered = [...shared].sort((a, b) => depthOf(d, toMap.bones[a].node) - depthOf(d, toMap.bones[b].node));
  for (const t of times) {
    const localS = (i) => (rot.has(i) ? rot.get(i)(t) : s.rest[i]);
    const target = {};
    for (const b of ordered) {
      const wS = worldRotation(s, fromMap.bones[b].node, localS);
      const delta = mul(mul(aS[b], mul(wS, inv(restS[b]))), inv(aS[b]));
      target[b] = mul(mul(mul(inv(aD[b]), delta), aD[b]), restD[b]);
    }
    shared.forEach((b, k) => rotations[k].push(...localOf(d, toMap.bones[b].node, target, byNode)));
    const hipNode = fromMap.bones.hips.node;
    const at = move.has(hipNode) ? worldPoint(s, hipNode, move.get(hipNode)(t)) : hipsS;
    const w = hipsD.map((v, i) => v + (at[i] - hipsS[i]) * scale);
    root.push(...(parentWorld ? toLocal(parentWorld, w) : w));
  }
  return writeClip(dst, params.from.animation, times, shared.map((b, k) => [toMap.bones[b].node, rotations[k]]), [toMap.bones.hips.node, root], { scale, shared });
}

function localOf(d, node, target, byNode) {
  const bone = byNode.get(node);
  const p = d.parent.get(node);
  const parentWorld = (n) => {
    if (n === undefined) return IDENTITY;
    const b = byNode.get(n);
    if (b !== undefined) return target[b];
    return mul(parentWorld(d.parent.get(n)), d.rest[n]);
  };
  return mul(inv(parentWorld(p)), target[bone]);
}

function worldPoint(sk, node, local) {
  const p = sk.parent.get(node);
  return p === undefined ? local : transform(sk.world.get(p), local);
}
const transform = (m, [x, y, z]) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];
function toLocal(m, p) {
  const q = fromMatrix(m);
  const s = Math.hypot(m[0], m[1], m[2]) || 1;
  return rotate(inv(q), [p[0] - m[12], p[1] - m[13], p[2] - m[14]]).map((v) => v / s);
}

function writeClip(dst, name, times, rotations, [hips, root], { scale, shared }) {
  const json = structuredClone(dst.json);
  const parts = [Buffer.from(dst.bin)];
  let offset = dst.bin.length;
  json.bufferViews ??= [];
  json.accessors ??= [];
  const add = (values, type, extra = {}) => {
    const pad = (4 - (offset % 4)) % 4;
    if (pad) { parts.push(Buffer.alloc(pad)); offset += pad; }
    const data = Buffer.from(Float32Array.from(values).buffer);
    json.bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: data.length });
    parts.push(data);
    offset += data.length;
    const width = { SCALAR: 1, VEC3: 3, VEC4: 4 }[type];
    json.accessors.push({ bufferView: json.bufferViews.length - 1, componentType: 5126, count: values.length / width, type, ...extra });
    return json.accessors.length - 1;
  };
  const input = add(times, 'SCALAR', { min: [times[0]], max: [times[times.length - 1]] });
  const samplers = [];
  const channels = [];
  for (const [node, values] of rotations) {
    samplers.push({ input, output: add(values, 'VEC4'), interpolation: 'LINEAR' });
    channels.push({ sampler: samplers.length - 1, target: { node, path: 'rotation' } });
  }
  samplers.push({ input, output: add(root, 'VEC3'), interpolation: 'LINEAR' });
  channels.push({ sampler: samplers.length - 1, target: { node: hips, path: 'translation' } });
  json.animations = [{ name, samplers, channels }];
  const bin = Buffer.concat(parts);
  json.buffers = [{ byteLength: bin.length }];
  const clip = writeGlb(json, bin);
  return { clip, receipt: jsonBytes({ animation: name, bones: shared, frames: times.length, root_scale: scale, clip: sha256(clip) }) };
}
