import { Refused } from './gltf.mjs';

const SIDED = ['shoulder', 'upper_arm', 'lower_arm', 'hand', 'upper_leg', 'lower_leg', 'foot', 'toes'];
export const BONES = ['hips', 'spine', 'chest', 'upper_chest', 'neck', 'head', ...SIDED.flatMap((b) => [`${b}_l`, `${b}_r`])];
export const REQUIRED = ['hips', 'spine', 'head', ...['upper_arm', 'lower_arm', 'hand', 'upper_leg', 'lower_leg', 'foot'].flatMap((b) => [`${b}_l`, `${b}_r`])];

const ALIASES = {
  hips: ['hips', 'hip', 'pelvis'],
  spine: ['spine', 'spine01', 'spine0'],
  chest: ['chest', 'spine1', 'spine02'],
  upper_chest: ['upperchest', 'spine2', 'spine03'],
  neck: ['neck', 'neck01', 'neck1'],
  head: ['head'],
  shoulder: ['shoulder', 'clavicle', 'collar'],
  upper_arm: ['upperarm', 'arm'],
  lower_arm: ['lowerarm', 'forearm'],
  hand: ['hand', 'wrist'],
  upper_leg: ['upperleg', 'upleg', 'thigh'],
  lower_leg: ['lowerleg', 'leg', 'calf', 'shin'],
  foot: ['foot', 'ankle'],
  toes: ['toes', 'toe', 'toebase', 'ball'],
};
const CORE = new Map(Object.entries(ALIASES).flatMap(([bone, names]) => names.map((n) => [n, bone])));
const NOISE = new Set(['j', 'bip', 'bip01', 'c', 'def', 'mixamorig', 'jnt', 'bn']);

export function boneOf(name) {
  const tokens = String(name ?? '').replace(/^.*:/, '').replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  let side = '';
  const rest = [];
  for (const t of tokens) {
    if (t === 'left' || t === 'l') side ||= 'l';
    else if (t === 'right' || t === 'r') side ||= 'r';
    else if (!NOISE.has(t)) rest.push(t);
  }
  const bone = CORE.get(rest.join(''));
  if (!bone) return undefined;
  if (SIDED.includes(bone)) return side ? `${bone}_${side}` : undefined;
  return side ? undefined : bone;
}

export function mapBones(json) {
  const nodes = json.nodes ?? [];
  const joints = json.skins?.length ? [...new Set(json.skins.flatMap((s) => s.joints ?? []))] : nodes.map((_, i) => i);
  const parent = new Map(nodes.flatMap((n, i) => (n.children ?? []).map((c) => [c, i])));
  const depth = (i) => { let d = 0; for (let p = parent.get(i); p !== undefined && d <= nodes.length; p = parent.get(p)) d++; return d; };
  const found = {};
  for (const node of [...joints].sort((a, b) => depth(a) - depth(b) || a - b)) {
    const bone = boneOf(nodes[node]?.name);
    if (bone && found[bone] === undefined) found[bone] = node;
  }
  const bones = Object.fromEntries(BONES.filter((b) => found[b] !== undefined).map((b) => [b, { node: found[b], name: nodes[found[b]].name ?? null }]));
  return { bones, unmapped: BONES.filter((b) => found[b] === undefined) };
}

export function lacking(map, required) {
  const missing = required.filter((b) => map?.bones?.[b] === undefined);
  if (missing.length) throw new Refused(`the bone map lacks the required bone${missing.length > 1 ? 's' : ''} ${missing.join(', ')}`);
}

const REFERENCE = {
  spine: [0, 1, 0], chest: [0, 1, 0], upper_chest: [0, 1, 0], neck: [0, 1, 0],
  shoulder_l: [1, 0, 0], upper_arm_l: [1, 0, 0], lower_arm_l: [1, 0, 0], hand_l: [1, 0, 0],
  shoulder_r: [-1, 0, 0], upper_arm_r: [-1, 0, 0], lower_arm_r: [-1, 0, 0], hand_r: [-1, 0, 0],
  upper_leg_l: [0, -1, 0], lower_leg_l: [0, -1, 0], upper_leg_r: [0, -1, 0], lower_leg_r: [0, -1, 0],
};
const CHILD = {
  spine: ['chest', 'upper_chest', 'neck', 'head'], chest: ['upper_chest', 'neck', 'head'], upper_chest: ['neck', 'head'], neck: ['head'],
  ...Object.fromEntries(['l', 'r'].flatMap((s) => [
    [`shoulder_${s}`, [`upper_arm_${s}`]], [`upper_arm_${s}`, [`lower_arm_${s}`]], [`lower_arm_${s}`, [`hand_${s}`]],
    [`upper_leg_${s}`, [`lower_leg_${s}`]], [`lower_leg_${s}`, [`foot_${s}`]],
  ])),
};

export function referenceDirection(bone, bones, position) {
  const to = REFERENCE[bone];
  const next = (CHILD[bone] ?? []).find((c) => bones[c] !== undefined);
  if (!to || next === undefined) return undefined;
  const a = position(bones[bone].node);
  const b = position(bones[next].node);
  return { from: [b[0] - a[0], b[1] - a[1], b[2] - a[2]], to };
}
