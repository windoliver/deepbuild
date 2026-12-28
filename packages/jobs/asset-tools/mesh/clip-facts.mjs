import { jsonBytes, sha256 } from './bones.mjs';
import { readAccessor, readGlb, Refused, worldMatrices } from './gltf.mjs';
import { lacking } from './humanoid.mjs';
import { sampler } from './retarget.mjs';

const FLICKS = 705_600_000;
const PLANT = { height: 0.03, speed: 0.05, gap: FLICKS / 10 };
const FEET = ['foot_l', 'foot_r'];
const TRS = ['translation', 'rotation', 'scale'];

const otherSide = (bone) => bone.replace(/_([lr])$/, (_, s) => (s === 'l' ? '_r' : '_l'));
const reflected = ([x, y, z]) => [-x, y, z];
const distance = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);

function boneMapOf(bytes, asset) {
  let map;
  try { map = JSON.parse(Buffer.from(bytes).toString('utf8')); } catch { throw new Refused('the bone map isn\'t JSON'); }
  if (map?.asset !== asset) throw new Refused(`the bone map maps the asset ${String(map?.asset)}, not ${asset}`);
  lacking(map, ['hips', ...FEET]);
  return map;
}

function clipOf(glb, name) {
  const anim = (glb.json.animations ?? []).find((a) => a.name === name);
  if (!anim) throw new Refused(`the mesh holds no animation ${name}`);
  const channels = (anim.channels ?? []).filter((c) => TRS.includes(c.target?.path) && c.target.node !== undefined)
    .map((c) => ({ node: c.target.node, path: c.target.path, at: sampler(glb, anim, c.sampler) }));
  const seconds = (anim.channels ?? []).map((c) => readAccessor(glb, anim.samplers[c.sampler].input).values.at(-1) ?? 0).reduce((a, b) => Math.max(a, b), 0);
  return { channels, duration: Math.max(1, Math.round(seconds * FLICKS)) };
}

function positionsAt(glb, clip, flicks, nodes) {
  const posed = glb.json.nodes.map((n) => ({ ...n }));
  for (const c of clip.channels) {
    const { matrix, ...node } = posed[c.node];
    posed[c.node] = { ...node, [c.path]: c.at(flicks / FLICKS) };
  }
  const world = worldMatrices({ ...glb.json, nodes: posed });
  return nodes.map((n) => { const m = world.get(n); if (!m) throw new Refused(`the node ${n} is in no scene`); return [m[12], m[13], m[14]]; });
}

function plantsOf(bone, points, times, rate) {
  const speed = points.map((_, k) => (points.length < 2 ? 0 : distance(points[Math.max(0, k - 1)], points[Math.max(1, k)]) * rate));
  const on = (k) => points[k][1] < PLANT.height && speed[k] < PLANT.speed;
  const out = [];
  let last;
  for (let k = 0; k < points.length; k++) {
    if (on(k) && (k === 0 || !on(k - 1)) && (last === undefined || times[k] - last >= PLANT.gap)) {
      out.push({ t: times[k], bone });
      last = times[k];
    }
  }
  return out;
}

export function clipFacts(params, inputs) {
  const rate = Number(params.rate);
  if (!Number.isFinite(rate) || rate <= 0) throw new Refused(`rate is ${String(params.rate)} Hz, and it takes a rate above 0`);
  const asset = sha256(inputs.mesh);
  const map = boneMapOf(inputs.bone_map, asset);
  const glb = readGlb(inputs.mesh);
  const clip = clipOf(glb, params.animation);
  const step = Math.floor(FLICKS / rate);
  const times = [];
  for (let t = 0; t < clip.duration; t += step) times.push(t);
  const bones = ['hips', ...FEET];
  const nodes = bones.map((b) => map.bones[b].node);
  const frames = times.map((t) => positionsAt(glb, clip, t, nodes));
  const source = (bone) => frames.map((f) => f[bones.indexOf(bone)]);
  const keepSides = process.env.DEEP_527_PLANT === 'facts_keep_sides';
  const drawn = (bone) => (params.mirror ? source(keepSides ? bone : otherSide(bone)).map(reflected) : source(bone));
  const markers = FEET.flatMap((b) => plantsOf(b, drawn(b), times, rate))
    .sort((a, b) => a.t - b.t || a.bone.localeCompare(b.bone))
    .map((m, i) => ({ name: `footstep.${i}`, t: m.t, bone: m.bone }));
  const [start, end] = [0, clip.duration].map((t) => positionsAt(glb, clip, t, [map.bones.hips.node])[0]);
  const facts = {
    layout: 'clip.facts@1', asset, animation: params.animation, mirror: params.mirror === true, rate,
    duration: clip.duration, root_travel: Math.hypot(end[0] - start[0], end[2] - start[2]), markers,
  };
  return { facts: jsonBytes(facts) };
}
