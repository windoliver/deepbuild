import { axisAngle, GlbWriter, multiply, quatMultiply, translation, type Matrix, type Quat, type Vec3 } from './glb.ts';

interface Joint { name: string; offset: Vec3; channels: string[]; children: Joint[]; end?: Vec3 }

const ZXY = ['Zrotation', 'Xrotation', 'Yrotation'];
const SKELETON: Joint = {
  name: 'Hips', offset: [0, 1, 0], channels: ['Xposition', 'Yposition', 'Zposition', ...ZXY], children: [
    { name: 'Spine', offset: [0, 0.125, 0], channels: ZXY, children: [
      { name: 'Chest', offset: [0, 0.15, 0], channels: ZXY, children: [
        { name: 'Neck', offset: [0, 0.2, 0], channels: ZXY, children: [
          { name: 'Head', offset: [0, 0.1, 0], channels: ZXY, children: [], end: [0, 0.15, 0] },
        ] },
        ...(['Left', 'Right'] as const).map((side): Joint => {
          const x = side === 'Left' ? 1 : -1;
          return { name: `${side}Arm`, offset: [0.15 * x, 0.15, 0], channels: ZXY, children: [
            { name: `${side}ForeArm`, offset: [0.25 * x, 0, 0], channels: ZXY, children: [
              { name: `${side}Hand`, offset: [0.25 * x, 0, 0], channels: ZXY, children: [], end: [0.1 * x, 0, 0] },
            ] },
          ] };
        }),
      ] },
    ] },
    ...(['Left', 'Right'] as const).map((side): Joint => {
      const x = side === 'Left' ? 1 : -1;
      return { name: `${side}UpLeg`, offset: [0.1 * x, 0, 0], channels: ZXY, children: [
        { name: `${side}Leg`, offset: [0, -0.45, 0], channels: ZXY, children: [
          { name: `${side}Foot`, offset: [0, -0.45, 0], channels: ZXY, children: [], end: [0, -0.05, 0.15] },
        ] },
      ] };
    }),
  ],
};

export const BVH_FRAMES = 4;
export const BVH_FRAME_TIME = 0.04;
export const HIPS_KEY = { Xposition: 0, Yposition: 1, Zposition: 0, Zrotation: 90, Xrotation: 90, Yrotation: 0 } as const;

function joints(j: Joint): Joint[] { return [j, ...j.children.flatMap(joints)]; }

function hierarchy(j: Joint, depth: number, root: boolean): string[] {
  const pad = '\t'.repeat(depth);
  const lines = [`${pad}${root ? 'ROOT' : 'JOINT'} ${j.name}`, `${pad}{`, `${pad}\tOFFSET ${j.offset.join(' ')}`, `${pad}\tCHANNELS ${j.channels.length} ${j.channels.join(' ')}`];
  for (const c of j.children) lines.push(...hierarchy(c, depth + 1, false));
  if (j.end) lines.push(`${pad}\tEnd Site`, `${pad}\t{`, `${pad}\t\tOFFSET ${j.end.join(' ')}`, `${pad}\t}`);
  lines.push(`${pad}}`);
  return lines;
}

export function humanoidBvh(): string {
  const frame = joints(SKELETON).flatMap((j) => j.channels.map((c) => (j.name === 'Hips' ? HIPS_KEY[c as keyof typeof HIPS_KEY] : 0)));
  return [
    'HIERARCHY', ...hierarchy(SKELETON, 0, true),
    'MOTION', `Frames: ${BVH_FRAMES}`, `Frame Time: ${BVH_FRAME_TIME}`,
    ...Array.from({ length: BVH_FRAMES }, () => frame.join(' ')),
    '',
  ].join('\n');
}

export interface ParsedBvh { root: Joint; frameTime: number; frames: number[][] }

export function parseBvh(text: string): ParsedBvh {
  const tokens = text.split(/\s+/).filter(Boolean);
  let at = 0;
  const next = (): string => { const t = tokens[at++]; if (t === undefined) throw Error('the BVH ends early'); return t; };
  const expectToken = (want: string) => { const t = next(); if (t !== want) throw Error(`the BVH has ${t} where ${want} belongs`); };
  const vec = (): Vec3 => [Number(next()), Number(next()), Number(next())];
  const joint = (): Joint => {
    const j: Joint = { name: next(), offset: [0, 0, 0], channels: [], children: [] };
    expectToken('{');
    for (let t = next(); t !== '}'; t = next()) {
      if (t === 'OFFSET') j.offset = vec();
      else if (t === 'CHANNELS') j.channels = Array.from({ length: Number(next()) }, next);
      else if (t === 'JOINT') j.children.push(joint());
      else if (t === 'End') { expectToken('Site'); expectToken('{'); expectToken('OFFSET'); j.end = vec(); expectToken('}'); }
      else throw Error(`the BVH has ${t} inside the joint ${j.name}`);
    }
    return j;
  };
  expectToken('HIERARCHY');
  expectToken('ROOT');
  const root = joint();
  expectToken('MOTION');
  expectToken('Frames:');
  const count = Number(next());
  expectToken('Frame');
  expectToken('Time:');
  const frameTime = Number(next());
  const width = joints(root).reduce((n, j) => n + j.channels.length, 0);
  const frames = Array.from({ length: count }, () => Array.from({ length: width }, () => Number(next())));
  return { root, frameTime, frames };
}

export type RotationOrder = 'listed' | 'XYZ';

export function bvhToGlb(text: string, hipsOrder: RotationOrder): Buffer {
  const { root, frameTime, frames } = parseBvh(text);
  const w = new GlbWriter();
  const list = joints(root);
  const index = new Map<Joint, number>();
  const node = (j: Joint): number => {
    const i = w.json.nodes.length;
    w.json.nodes.push({ name: j.name, translation: j.offset });
    index.set(j, i);
    const children = j.children.map(node);
    if (j.end) { children.push(w.json.nodes.length); w.json.nodes.push({ name: `${j.name}_end`, translation: j.end }); }
    if (children.length) w.json.nodes[i].children = children;
    return i;
  };
  w.json.scenes[0].nodes = [node(root)];
  const times = w.accessor(frames.map((_, i) => [i * frameTime]), 'SCALAR', 5126, true);
  const samplers: { input: number; output: number; interpolation: string }[] = [];
  const channels: { sampler: number; target: { node: number; path: string } }[] = [];
  let column = 0;
  for (const j of list) {
    const cols = j.channels.map((c, k) => ({ c, k: column + k }));
    column += j.channels.length;
    const rotations = cols.filter(({ c }) => c.endsWith('rotation'));
    const positions = cols.filter(({ c }) => c.endsWith('position'));
    const order = hipsOrder === 'XYZ' && j.name === 'Hips' ? ['X', 'Y', 'Z'].map((a) => rotations.find(({ c }) => c[0] === a)!) : rotations;
    if (rotations.length) {
      const keys = frames.map((f) => order.reduce<Quat>((q, { c, k }) => quatMultiply(q, axisAngle(c[0] as 'X' | 'Y' | 'Z', f[k]!)), [0, 0, 0, 1]));
      samplers.push({ input: times, output: w.accessor(keys, 'VEC4'), interpolation: 'LINEAR' });
      channels.push({ sampler: samplers.length - 1, target: { node: index.get(j)!, path: 'rotation' } });
    }
    if (positions.length) {
      const keys = frames.map((f) => ['X', 'Y', 'Z'].map((a) => f[positions.find(({ c }) => c[0] === a)!.k]!));
      samplers.push({ input: times, output: w.accessor(keys, 'VEC3'), interpolation: 'LINEAR' });
      channels.push({ sampler: samplers.length - 1, target: { node: index.get(j)!, path: 'translation' } });
    }
  }
  w.json.animations = [{ name: 'motion', samplers, channels }];
  return w.bytes();
}

const SKIN_SPELLING: Record<string, string> = { Chest: 'Spine1' };
export const skinName = (bvhName: string): string => `mixamorig:${SKIN_SPELLING[bvhName] ?? bvhName}`;

export function testSkinGlb(): Buffer {
  const w = new GlbWriter();
  const list = joints(SKELETON);
  const worlds: Matrix[] = [];
  const node = (j: Joint, parent: Matrix): number => {
    const i = w.json.nodes.length;
    w.json.nodes.push({ name: skinName(j.name), translation: j.offset });
    worlds[list.indexOf(j)] = multiply(parent, translation(j.offset));
    const children = j.children.map((c) => node(c, worlds[list.indexOf(j)]!));
    if (children.length) w.json.nodes[i].children = children;
    return i;
  };
  const root = node(SKELETON, translation([0, 0, 0]));
  const hips = worlds[0]!;
  const corners: number[][] = [[-0.1, 0, -0.1], [0.1, 0, -0.1], [0.1, 0, 0.1], [-0.1, 0, 0.1]].map(([x, y, z]) => [x! + hips[12]!, y! + hips[13]!, z! + hips[14]!]);
  const mesh = w.json.nodes.length;
  w.json.nodes.push({ name: 'Body', mesh: 0, skin: 0 });
  w.json.scenes[0].nodes = [root, mesh];
  w.json.meshes = [{ name: 'Body', primitives: [{
    attributes: {
      POSITION: w.accessor(corners, 'VEC3', 5126, true),
      JOINTS_0: w.accessor(corners.map(() => [0, 0, 0, 0]), 'VEC4', 5123),
      WEIGHTS_0: w.accessor(corners.map(() => [1, 0, 0, 0]), 'VEC4'),
    },
    indices: w.accessor([[0], [1], [2], [0], [2], [3]], 'SCALAR', 5125),
  }] }];
  const nodeOf = (j: Joint) => (w.json.nodes as { name: string }[]).findIndex((n) => n.name === skinName(j.name));
  w.json.skins = [{ joints: list.map(nodeOf), skeleton: root, inverseBindMatrices: w.accessor(worlds.map((m) => translation([-m[12]!, -m[13]!, -m[14]!])), 'MAT4') }];
  return w.bytes();
}
