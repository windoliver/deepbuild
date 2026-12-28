import { importUrdf } from '../../../../../packages/jobs/import/urdf/urdf.mjs';

export const PLANTED = [
  'places_joint_at_zero',
  'leaves_links_at_zero_pose',
  'leaves_item_at_zero_pose',
  'leaves_lower_links_behind',
  'places_at_far_end',
  'writes_every_start',
  'swaps_reversed_limit',
];

const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const unit = (a) => scale(a, 1 / Math.hypot(...a));
const qmul = ([ax, ay, az, aw], [bx, by, bz, bw]) => [
  aw * bx + ax * bw + ay * bz - az * by,
  aw * by - ax * bz + ay * bw + az * bx,
  aw * bz + ax * by - ay * bx + az * bw,
  aw * bw - ax * bx - ay * by - az * bz,
];
const conj = ([x, y, z, w]) => [-x, -y, -z, w];
const qrot = (q, v) => qmul(qmul(q, [...v, 0]), conj(q)).slice(0, 3);
const qabout = (axis, rad) => { const [x, y, z] = unit(axis); const s = Math.sin(rad / 2); return [x * s, y * s, z * s, Math.cos(rad / 2)]; };

function quatOf(rot) {
  if (Array.isArray(rot) && rot.length === 4) { const n = Math.hypot(...rot); return rot.map((c) => c / n); }
  if (Array.isArray(rot) && rot.length === 3) {
    const r = Math.PI / 180;
    return qmul(qabout([0, 0, 1], rot[2] * r), qmul(qabout([0, 1, 0], rot[1] * r), qabout([1, 0, 0], rot[0] * r)));
  }
  return [0, 0, 0, 1];
}

const worldOf = (document) => Object.values(document.worlds ?? {}).find(isObject);
const poseOf = (body) => ({ pos: body?.pose?.pos ?? [0, 0, 0], rot: quatOf(body?.pose?.rot) });

function frameOf(world, joint, side) {
  const j = world.joints[joint];
  const name = String(j[side]).split('#')[0];
  const frame = j[`frame_${side}`] ?? {};
  const anchor = frame.anchor ?? [0, 0, 0];
  const axis = frame.axis ?? [1, 0, 0];
  if (name === 'world') return { point: anchor, axis: unit(axis), rot: [0, 0, 0, 1] };
  const { pos, rot } = poseOf(world.bodies[name]);
  return { point: add(pos, qrot(rot, anchor)), axis: unit(qrot(rot, axis)), rot };
}

function coordinateOf(world, joint) {
  const j = world.joints[joint];
  const a = frameOf(world, joint, 'a');
  const b = frameOf(world, joint, 'b');
  if (j.kind === 'slider') return dot(sub(b.point, a.point), a.axis);
  const rel = qmul(conj(a.rot), b.rot);
  const local = qrot(conj(a.rot), a.axis);
  return (2 * Math.atan2(dot(rel.slice(0, 3), local), rel[3]) * 180) / Math.PI;
}

function below(world, body) {
  const out = [];
  for (const j of Object.values(world.joints)) {
    if (String(j.a).split('#')[0] !== body) continue;
    const child = String(j.b).split('#')[0];
    out.push(child, ...below(world, child));
  }
  return out;
}

function moveOne(document, world, id, step, bodies, items) {
  const body = world.bodies[id];
  if (bodies && isObject(body)) {
    const { pos, rot } = poseOf(body);
    const moved = step({ pos, rot });
    body.pose = { ...(body.pose ?? {}), pos: moved.pos, rot: moved.rot };
  }
  const item = document.items?.[id];
  if (items && isObject(item)) {
    const at = item.at ?? {};
    const moved = step({ pos: at.pos ?? [0, 0, 0], rot: quatOf(at.rot) });
    item.at = { ...at, pos: moved.pos, rot: moved.rot };
  }
}

function moveJoint(document, joint, delta, { bodies = true, items = true, skipChild = false } = {}) {
  const world = worldOf(document);
  const j = world.joints[joint];
  const a = frameOf(world, joint, 'a');
  const child = String(j.b).split('#')[0];
  const ids = skipChild ? below(world, child) : [child, ...below(world, child)];
  const step = j.kind === 'slider'
    ? ({ pos, rot }) => ({ pos: add(pos, scale(a.axis, delta)), rot })
    : ({ pos, rot }) => { const q = qabout(a.axis, (delta * Math.PI) / 180); return { pos: add(a.point, qrot(q, sub(pos, a.point))), rot: qmul(q, rot) }; };
  for (const id of ids) moveOne(document, world, id, step, bodies, items);
}

const movable = (world) => Object.keys(world.joints).sort().filter((id) => ['hinge', 'slider'].includes(world.joints[id].kind));

function spoilDocument(name, document, report) {
  const world = worldOf(document);
  for (const joint of movable(world)) {
    const at = coordinateOf(world, joint);
    if (name === 'writes_every_start') world.joints[joint].start = at;
    if (Math.abs(at) < 1e-9) continue;
    if (name === 'places_at_far_end') {
      const { min, max } = world.joints[joint].limits ?? {};
      if (typeof min === 'number' && typeof max === 'number') moveJoint(document, joint, (Math.abs(min) > Math.abs(max) ? min : max) - at);
    }
    if (name === 'places_joint_at_zero' || name === 'leaves_links_at_zero_pose') moveJoint(document, joint, -at);
    if (name === 'leaves_item_at_zero_pose') moveJoint(document, joint, -at, { bodies: false });
    if (name === 'leaves_lower_links_behind') moveJoint(document, joint, -at, { skipChild: true });
  }
  if (name === 'places_joint_at_zero') report.placed = [];
}

export function plantedConverter(name) {
  if (!PLANTED.includes(name)) throw Error(`no planted converter ${name}`);
  return (params, file) => {
    if (name === 'swaps_reversed_limit') {
      const text = Buffer.from(file).toString('utf8').replace(/lower="([^"]+)" upper="([^"]+)"/g, (whole, lo, hi) => (Number(lo) > Number(hi) ? `lower="${hi}" upper="${lo}"` : whole));
      return importUrdf(params, Buffer.from(text, 'utf8'));
    }
    const right = importUrdf(params, file);
    if (right.refused) return right;
    const document = JSON.parse(String(right.document));
    const report = JSON.parse(String(right.report));
    spoilDocument(name, document, report);
    return { document: Buffer.from(JSON.stringify(document)), look: right.look, report: Buffer.from(JSON.stringify(report)) };
  };
}
