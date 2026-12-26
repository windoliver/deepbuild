import { readGlb } from './glb.mjs';

const COPY = ['hips', 'spine', 'head', ...['upper_arm', 'lower_arm', 'hand', 'upper_leg', 'lower_leg', 'foot'].flatMap((b) => [`${b}_l`, `${b}_r`])];
const ALIASES = {
  hips: ['hips', 'hip', 'pelvis'], spine: ['spine', 'spine01', 'spine0'], chest: ['chest', 'spine1', 'spine02'], upper_chest: ['upperchest', 'spine2', 'spine03'],
  neck: ['neck', 'neck01', 'neck1'], head: ['head'], shoulder: ['shoulder', 'clavicle', 'collar'],
  upper_arm: ['upperarm', 'arm'], lower_arm: ['lowerarm', 'forearm'], hand: ['hand', 'wrist'],
  upper_leg: ['upperleg', 'upleg', 'thigh'], lower_leg: ['lowerleg', 'leg', 'calf', 'shin'], foot: ['foot', 'ankle'], toes: ['toes', 'toe', 'toebase', 'ball'],
};
const CORE = new Map(Object.entries(ALIASES).flatMap(([bone, names]) => names.map((n) => [n, bone])));
const NOISE = new Set(['j', 'bip', 'bip01', 'c', 'def', 'mixamorig', 'jnt', 'bn']);

function boneOf(name, sided) {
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
  if (sided.has(bone)) return side ? `${bone}_${side}` : undefined;
  return side ? undefined : bone;
}

export function profile(bytes, humanoid, plant) {
  const bones = humanoid?.bones;
  if (!bones || typeof bones !== 'object') return { blocked: 'the job carries no humanoid profile as its data profile.humanoid, so there are no required bones to read the clip against' };
  const required = plant === 'clip-profile-copy' ? COPY : Object.keys(bones).filter((b) => bones[b]?.required);
  const sided = new Set(Object.keys(bones).filter((b) => bones[b]?.side).map((b) => b.slice(0, -2)));
  const { json } = readGlb(bytes);
  const nodes = json.nodes ?? [];
  const joints = json.skins?.length ? [...new Set(json.skins.flatMap((s) => s.joints ?? []))] : nodes.map((_, i) => i);
  const joined = new Map();
  for (const j of joints) {
    const bone = boneOf(nodes[j]?.name, sided);
    if (bone && !joined.has(bone)) joined.set(bone, j);
  }
  const found = [];
  const missing = required.filter((b) => !joined.has(b));
  if (missing.length) found.push(`the clip isn't on the humanoid profile: it has no joint for ${missing.join(', ')}`);
  const animations = json.animations ?? [];
  if (animations.length !== 1) found.push(`the clip holds ${animations.length} animations, not one`);
  const moved = new Set(animations.flatMap((a) => (a.channels ?? []).map((c) => c.target?.node)).filter((n) => n !== undefined));
  const profiled = new Set(joined.values());
  if (animations.length && ![...moved].some((n) => profiled.has(n))) found.push('the clip moves no joint of the humanoid profile');
  const span = Math.max(0, ...animations.flatMap((a) => (a.samplers ?? []).map((s) => json.accessors?.[s.input]?.max?.[0] ?? 0)));
  if (animations.length && !(span > 0)) found.push('the clip spans no time');
  return { found, readings: { bones: joined.size, span } };
}
