const ROTATION_TOLERANCE = 1e-5;
const PLACE_TOLERANCE = 1e-6;

function readJoints(text) {
  const tokens = text.split(/\s+/).filter(Boolean);
  let i = 0;
  const take = () => {
    if (i >= tokens.length) throw Error('the file ends inside its HIERARCHY');
    return tokens[i++];
  };
  const value = () => {
    const v = Number(take());
    if (!Number.isFinite(v)) throw Error(`${tokens[i - 1]} isn't a number`);
    return v;
  };
  const joints = [];
  const readJoint = (parent) => {
    const joint = { name: take(), parent, offset: [0, 0, 0], channels: [] };
    joints.push(joint);
    if (take() !== '{') throw Error(`the joint ${joint.name} opens with no brace`);
    for (let word = take(); word !== '}'; word = take()) {
      const upper = word.toUpperCase();
      if (upper === 'OFFSET') joint.offset = [value(), value(), value()];
      else if (upper === 'CHANNELS') {
        const count = value();
        for (let k = 0; k < count; k++) {
          const name = take();
          const parsed = /^([XYZ])(POSITION|ROTATION)$/.exec(name.toUpperCase());
          if (!parsed) throw Error(`the joint ${joint.name} lists the channel ${name}`);
          joint.channels.push({ name, axis: parsed[1], rotation: parsed[2] === 'ROTATION' });
        }
      } else if (upper === 'JOINT') readJoint(joint);
      else if (upper === 'END') {
        while (take() !== '}');
      } else throw Error(`the joint ${joint.name} holds ${word}`);
    }
  };
  if (take().toUpperCase() !== 'HIERARCHY') throw Error('it doesn\'t start with HIERARCHY');
  while (tokens[i]?.toUpperCase() === 'ROOT') { i++; readJoint(null); }
  if (!joints.length) throw Error('its HIERARCHY holds no ROOT');
  if (take().toUpperCase() !== 'MOTION' || take().toUpperCase() !== 'FRAMES:') throw Error('its MOTION section has no Frames line');
  const frames = value();
  if (take().toUpperCase() !== 'FRAME' || take().toUpperCase() !== 'TIME:') throw Error('its MOTION section has no Frame Time line');
  const frameTime = value();
  const columns = joints.reduce((sum, j) => sum + j.channels.length, 0);
  const rows = [];
  for (let f = 0; f < frames; f++) rows.push(Array.from({ length: columns }, value));
  return { joints, frames, frameTime, rows };
}

const quatMul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
const about = (axis, degrees) => {
  const half = (degrees * Math.PI) / 360;
  const q = [0, 0, 0, Math.cos(half)];
  q['XYZ'.indexOf(axis)] = Math.sin(half);
  return q;
};
const conjugate = (q) => [-q[0], -q[1], -q[2], q[3]];
const angleBetween = (a, b) => {
  const d = quatMul(conjugate(a), b);
  return 2 * Math.atan2(Math.hypot(d[0], d[1], d[2]), Math.abs(d[3]));
};

export function accessorValues(json, bin, index) {
  const accessor = json.accessors?.[index];
  const view = accessor && json.bufferViews?.[accessor.bufferView];
  if (!accessor || !view || accessor.componentType !== 5126) throw Error(`accessor ${index} isn't a float accessor the .glb holds`);
  const width = { SCALAR: 1, VEC3: 3, VEC4: 4 }[accessor.type];
  const stride = view.byteStride ?? width * 4;
  const start = (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
  const out = [];
  for (let k = 0; k < accessor.count; k++) {
    const row = [];
    for (let c = 0; c < width; c++) row.push(bin.readFloatLE(start + k * stride + c * 4));
    out.push(row);
  }
  return out;
}

function sampleAt(times, values, t) {
  if (t <= times[0]) return values[0];
  let k = 0;
  while (k + 1 < times.length && times[k + 1] <= t) k++;
  if (k + 1 >= times.length) return values[k];
  const f = (t - times[k]) / (times[k + 1] - times[k]);
  const a = values[k];
  let b = values[k + 1];
  if (a.length === 4) {
    if (a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0) b = b.map((v) => -v);
    const mixed = a.map((v, i) => v + (b[i] - v) * f);
    const n = Math.hypot(...mixed);
    return mixed.map((v) => v / n);
  }
  return a.map((v, i) => v + (b[i] - v) * f);
}

export function bvhHolds(params, file, glb) {
  let bvh;
  try { bvh = readJoints(Buffer.from(file ?? []).toString('utf8')); } catch (e) { return [`the BVH source can't be read: ${e.message}`]; }
  const scale = params.unit_scale ?? 1;
  const zUp = params.up === 'z';
  const toGlb = ([x, y, z]) => (zUp ? [x * scale, z * scale, -y * scale] : [x * scale, y * scale, z * scale]);
  const upTurn = zUp ? about('X', -90) : null;
  const turned = (q) => (upTurn ? quatMul(quatMul(upTurn, q), conjugate(upTurn)) : q);
  const { json, bin } = glb;
  const nodes = json.nodes ?? [];
  const animations = json.animations ?? [];
  if (animations.length !== 1) return [`the .glb holds ${animations.length} animations, and a BVH file converts to one clip`];
  const clip = animations[0];
  const found = [];
  const channelOf = (node, path) => {
    const c = (clip.channels ?? []).find((ch) => ch.target?.node === node && ch.target?.path === path);
    if (!c) return undefined;
    const sampler = clip.samplers[c.sampler];
    return { times: accessorValues(json, bin, sampler.input).map((r) => r[0]), values: accessorValues(json, bin, sampler.output) };
  };
  let column = 0;
  for (const joint of bvh.joints) {
    const first = column;
    column += joint.channels.length;
    const node = nodes.findIndex((n) => n.name === joint.name);
    if (node < 0) { found.push(`the .glb holds no node named ${joint.name}, a joint of the BVH`); continue; }
    const parentNode = joint.parent ? nodes.findIndex((n) => n.name === joint.parent.name) : -1;
    if (parentNode >= 0 && !(nodes[parentNode].children ?? []).includes(node)) found.push(`the joint ${joint.name} isn't a child of ${joint.parent.name} in the .glb, as the BVH nests it`);
    const moves = joint.channels.some((c) => !c.rotation);
    const turns = joint.channels.some((c) => c.rotation);
    const rest = nodes[node].translation ?? [0, 0, 0];
    const offset = toGlb(joint.offset);
    if (!moves && offset.some((v, k) => Math.abs(v - rest[k]) > PLACE_TOLERANCE * Math.max(1, Math.abs(v)))) found.push(`the joint ${joint.name}'s rest translation is (${rest.join(', ')}), and the BVH's offset is (${offset.join(', ')})`);
    const rotation = turns ? channelOf(node, 'rotation') : undefined;
    const translation = moves ? channelOf(node, 'translation') : undefined;
    if (turns && !rotation) { found.push(`the clip has no rotation channel for the joint ${joint.name}, whose BVH channels turn it`); continue; }
    if (moves && !translation) { found.push(`the clip has no translation channel for the joint ${joint.name}, whose BVH channels move it`); continue; }
    for (let f = 0; f < bvh.frames; f++) {
      const t = f * bvh.frameTime;
      const own = bvh.rows[f].slice(first, column);
      if (rotation) {
        const want = turned(joint.channels.reduce((q, c, k) => (c.rotation ? quatMul(q, about(c.axis, own[k])) : q), [0, 0, 0, 1]));
        const got = sampleAt(rotation.times, rotation.values, t);
        const off = angleBetween(want, got);
        if (!(off <= ROTATION_TOLERANCE)) {
          found.push(`the clip turns the joint ${joint.name} at frame ${f} (t = ${t} s) ${(off * 180 / Math.PI).toFixed(6)}° away from its BVH channels ${joint.channels.filter((c) => c.rotation).map((c) => c.name).join(' ')} composed in that order`);
          break;
        }
      }
      if (translation) {
        const p = [...joint.offset];
        joint.channels.forEach((c, k) => { if (!c.rotation) p['XYZ'.indexOf(c.axis)] = own[k]; });
        const want = toGlb(p);
        const got = sampleAt(translation.times, translation.values, t);
        if (want.some((v, k) => Math.abs(v - got[k]) > PLACE_TOLERANCE * Math.max(1, Math.abs(v)))) {
          found.push(`the clip places the joint ${joint.name} at frame ${f} (t = ${t} s) at (${got.join(', ')}), and its BVH channels place it at (${want.join(', ')})`);
          break;
        }
      }
    }
  }
  return found;
}
