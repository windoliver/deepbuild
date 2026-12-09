import { axisAngle, GlbWriter, multiply, quatMultiply, translation, type Matrix, type Quat, type Vec3 } from './glb.ts';

export const FRAME_RATE = 30;
export const CLIP = 'Wave';
export const CLIP_SECONDS = 1;
export const BLEND_SHAPE = 'Smile';
const KEY_FRAMES = [0, 7, 19, 30];
const KTIME_PER_SECOND = 46186158000n;
const ktime = (frame: number): bigint => (BigInt(frame) * KTIME_PER_SECOND) / BigInt(FRAME_RATE);

type Curves = [number[], number[], number[]];
interface FbxJoint { name: string; parent: string | null; rest: Vec3; T: Curves; R: Curves }
const still = (v: number): number[] => KEY_FRAMES.map(() => v);
const at = (rest: Vec3): Curves => [still(rest[0]), still(rest[1]), still(rest[2])];

export const JOINTS: FbxJoint[] = [
  { name: 'Hips', parent: null, rest: [0, 1, 0], T: [[0, 0.25, 0.25, 0.5], still(1), still(0)], R: [still(0), [0, 30, -15, 0], still(0)] },
  { name: 'Spine', parent: 'Hips', rest: [0, 0.5, 0], T: at([0, 0.5, 0]), R: [still(0), still(0), [0, 20, 45, 10]] },
  { name: 'Head', parent: 'Spine', rest: [0, 0.5, 0], T: at([0, 0.5, 0]), R: [[0, -25, 15, 0], still(0), still(0)] },
  { name: 'LeftArm', parent: 'Spine', rest: [0.25, 0.25, 0], T: at([0.25, 0.25, 0]), R: [still(0), still(0), [0, 60, 60, -30]] },
];
const DEFORM_PERCENT = [0, 100, 40, 0];

const A = 0.125;
const RINGS = [1, 1.5, 2];
export const CONTROL_POINTS: Vec3[] = RINGS.flatMap((y) => [[-A, y, -A], [A, y, -A], [A, y, A], [-A, y, A]] as Vec3[]);
const QUADS = [[0, 3, 2, 1], [8, 9, 10, 11], ...[0, 1].flatMap((r) => [0, 1, 2, 3].map((c) => [r * 4 + c, r * 4 + ((c + 1) % 4), (r + 1) * 4 + ((c + 1) % 4), (r + 1) * 4 + c]))];
const INFLUENCES: Record<string, [number, number][]> = {
  Hips: [[0, 1], [1, 1], [2, 1], [3, 1]],
  Spine: [[4, 1], [5, 1], [6, 1], [7, 1]],
  Head: [[8, 1], [9, 0.5], [10, 0.5], [11, 1]],
  LeftArm: [[9, 0.5], [10, 0.5]],
};
export const SHAPE_DELTAS = new Map<number, Vec3>([[8, [0, 0.125, 0]], [9, [0.0625, 0.125, 0]], [10, [0.0625, 0.25, 0.0625]], [11, [0, 0.25, 0]]]);

export function curveAt(values: number[], seconds: number): number {
  const frame = seconds * FRAME_RATE;
  if (frame <= KEY_FRAMES[0]!) return values[0]!;
  let k = 0;
  while (k + 2 < KEY_FRAMES.length && KEY_FRAMES[k + 1]! < frame) k++;
  const f = Math.min(1, (frame - KEY_FRAMES[k]!) / (KEY_FRAMES[k + 1]! - KEY_FRAMES[k]!));
  return values[k]! + (values[k + 1]! - values[k]!) * f;
}
const eulerXyz = (x: number, y: number, z: number): Quat => quatMultiply(quatMultiply(axisAngle('Z', z), axisAngle('Y', y)), axisAngle('X', x));

function bindWorlds(): Map<string, Matrix> {
  const worlds = new Map<string, Matrix>();
  for (const j of JOINTS) worlds.set(j.name, multiply(j.parent ? worlds.get(j.parent)! : translation([0, 0, 0]), translation(j.rest)));
  return worlds;
}
const inverseTranslation = (m: Matrix): Matrix => translation([-m[12]!, -m[13]!, -m[14]!]);

const list = (values: (number | bigint)[]): string => values.map(String).join(',');
const arrayField = (pad: string, name: string, values: (number | bigint)[]): string[] => [`${pad}${name}: *${values.length} {`, `${pad}\ta: ${list(values)}`, `${pad}}`];

export function skinnedCharacterFbx(): string {
  let next = 100_000;
  const id = () => next++;
  const objects: string[] = [];
  const links: string[] = [];
  const oo = (child: number, parent: number) => links.push(`\tC: "OO",${child},${parent}`);
  const op = (child: number, parent: number, property: string) => links.push(`\tC: "OP",${child},${parent}, "${property}"`);
  const counts: Record<string, number> = {};
  const object = (type: string, head: string, body: string[]) => { counts[type] = (counts[type] ?? 0) + 1; objects.push(`\t${type}: ${head} {`, ...body.map((l) => `\t\t${l}`), '\t}'); };
  const worlds = bindWorlds();
  const stop = ktime(CLIP_SECONDS * FRAME_RATE);

  const model = new Map<string, number>();
  for (const j of JOINTS) {
    const attribute = id();
    const m = id();
    model.set(j.name, m);
    object('NodeAttribute', `${attribute}, "NodeAttribute::${j.name}", "LimbNode"`, ['Properties70:  {', '\tP: "Size", "double", "Number", "",10', '}', 'TypeFlags: "Skeleton"']);
    object('Model', `${m}, "Model::${j.name}", "LimbNode"`, ['Version: 232', 'Properties70:  {', `\tP: "Lcl Translation", "Lcl Translation", "", "A",${list(j.rest)}`, '}', 'Shading: Y', 'Culling: "CullingOff"']);
    oo(attribute, m);
    oo(m, j.parent ? model.get(j.parent)! : 0);
  }
  const geometry = id();
  const body = id();
  object('Geometry', `${geometry}, "Geometry::Body", "Mesh"`, [
    ...arrayField('', 'Vertices', CONTROL_POINTS.flat()),
    ...arrayField('', 'PolygonVertexIndex', QUADS.flatMap((q) => q.map((v, i) => (i === q.length - 1 ? -v - 1 : v)))),
    'GeometryVersion: 124',
  ]);
  object('Model', `${body}, "Model::Body", "Mesh"`, ['Version: 232', 'Properties70:  {', '}', 'Shading: T', 'Culling: "CullingOff"']);
  oo(geometry, body);
  oo(body, 0);

  const pose = id();
  object('Pose', `${pose}, "Pose::BIND_POSES", "BindPose"`, [
    'Type: "BindPose"', 'Version: 100', `NbPoseNodes: ${JOINTS.length + 1}`,
    ...[...JOINTS.map((j) => [model.get(j.name)!, worlds.get(j.name)!] as const), [body, translation([0, 0, 0])] as const].flatMap(([node, m]) => ['PoseNode:  {', `\tNode: ${node}`, ...arrayField('\t', 'Matrix', m), '}']),
  ]);

  const skin = id();
  object('Deformer', `${skin}, "Deformer::Skin", "Skin"`, ['Version: 101', 'Link_DeformAcuracy: 50']);
  oo(skin, geometry);
  for (const j of JOINTS) {
    const cluster = id();
    const influence = INFLUENCES[j.name]!;
    object('Deformer', `${cluster}, "SubDeformer::${j.name}", "Cluster"`, [
      'Version: 100', 'UserData: "", ""',
      ...arrayField('', 'Indexes', influence.map(([v]) => v)),
      ...arrayField('', 'Weights', influence.map(([, w]) => w)),
      ...arrayField('', 'Transform', inverseTranslation(worlds.get(j.name)!)),
      ...arrayField('', 'TransformLink', worlds.get(j.name)!),
    ]);
    oo(cluster, skin);
    oo(model.get(j.name)!, cluster);
  }

  const blend = id();
  const channel = id();
  const shape = id();
  const indexes = [...SHAPE_DELTAS.keys()];
  object('Deformer', `${blend}, "Deformer::Body", "BlendShape"`, ['Version: 100']);
  object('Deformer', `${channel}, "SubDeformer::${BLEND_SHAPE}", "BlendShapeChannel"`, ['Version: 100', 'DeformPercent: 0', ...arrayField('', 'FullWeights', [100])]);
  object('Geometry', `${shape}, "Geometry::${BLEND_SHAPE}", "Shape"`, [
    'Version: 100',
    ...arrayField('', 'Indexes', indexes),
    ...arrayField('', 'Vertices', indexes.flatMap((i) => SHAPE_DELTAS.get(i)!)),
    ...arrayField('', 'Normals', indexes.flatMap(() => [0, 0, 0])),
  ]);
  oo(shape, channel);
  oo(channel, blend);
  oo(blend, geometry);

  const stack = id();
  const layer = id();
  object('AnimationStack', `${stack}, "AnimStack::${CLIP}", ""`, ['Properties70:  {', ...['LocalStart', 'LocalStop', 'ReferenceStart', 'ReferenceStop'].map((p) => `\tP: "${p}", "KTime", "Time", "",${p.endsWith('Start') ? 0 : stop}`), '}']);
  object('AnimationLayer', `${layer}, "AnimLayer::BaseLayer", ""`, []);
  oo(layer, stack);
  const curve = (values: number[], node: number, property: string) => {
    const c = id();
    object('AnimationCurve', `${c}, "AnimCurve::", ""`, [
      `Default: ${values[0]}`, 'KeyVer: 4009',
      ...arrayField('', 'KeyTime', KEY_FRAMES.map(ktime)),
      ...arrayField('', 'KeyValueFloat', values),
      ...arrayField('', 'KeyAttrFlags', [4]),
      ...arrayField('', 'KeyAttrDataFloat', [0, 0, 218434821, 0]),
      ...arrayField('', 'KeyAttrRefCount', [KEY_FRAMES.length]),
    ]);
    op(c, node, property);
  };
  const curveNode = (name: string, channels: [string, number[]][], target: number, property: string) => {
    const n = id();
    object('AnimationCurveNode', `${n}, "AnimCurveNode::${name}", ""`, ['Properties70:  {', ...channels.map(([c, v]) => `\tP: "d|${c}", "Number", "", "A",${v[0]}`), '}']);
    oo(n, layer);
    op(n, target, property);
    for (const [c, v] of channels) curve(v, n, `d|${c}`);
  };
  for (const j of JOINTS) {
    curveNode('T', [['X', j.T[0]], ['Y', j.T[1]], ['Z', j.T[2]]], model.get(j.name)!, 'Lcl Translation');
    curveNode('R', [['X', j.R[0]], ['Y', j.R[1]], ['Z', j.R[2]]], model.get(j.name)!, 'Lcl Rotation');
  }
  curveNode('DeformPercent', [['DeformPercent', DEFORM_PERCENT]], channel, 'DeformPercent');

  const total = Object.values(counts).reduce((a, b) => a + b, 1);
  return [
    '; FBX 7.4.0 project file',
    '; ----------------------------------------------------',
    '',
    'FBXHeaderExtension:  {',
    '\tFBXHeaderVersion: 1003',
    '\tFBXVersion: 7400',
    '\tCreationTimeStamp:  {',
    ...['Version: 1000', 'Year: 1970', 'Month: 1', 'Day: 1', 'Hour: 10', 'Minute: 0', 'Second: 0', 'Millisecond: 0'].map((l) => `\t\t${l}`),
    '\t}',
    '\tCreator: "deepbuild acceptance 1988"',
    '}',
    'GlobalSettings:  {',
    '\tVersion: 1000',
    '\tProperties70:  {',
    ...[['UpAxis', 1], ['UpAxisSign', 1], ['FrontAxis', 2], ['FrontAxisSign', 1], ['CoordAxis', 0], ['CoordAxisSign', 1], ['OriginalUpAxis', 1], ['OriginalUpAxisSign', 1]].map(([n, v]) => `\t\tP: "${n}", "int", "Integer", "",${v}`),
    '\t\tP: "UnitScaleFactor", "double", "Number", "",100',
    '\t\tP: "OriginalUnitScaleFactor", "double", "Number", "",100',
    '\t\tP: "TimeMode", "enum", "", "",6',
    '\t\tP: "TimeSpanStart", "KTime", "Time", "",0',
    `\t\tP: "TimeSpanStop", "KTime", "Time", "",${stop}`,
    `\t\tP: "CustomFrameRate", "double", "Number", "",${FRAME_RATE}`,
    '\t}',
    '}',
    'Documents:  {',
    '\tCount: 1',
    '\tDocument: 99999, "Scene", "Scene" {',
    '\t\tProperties70:  {',
    '\t\t\tP: "SourceObject", "object", "", ""',
    `\t\t\tP: "ActiveAnimStackName", "KString", "", "", "${CLIP}"`,
    '\t\t}',
    '\t\tRootNode: 0',
    '\t}',
    '}',
    'References:  {',
    '}',
    'Definitions:  {',
    '\tVersion: 100',
    `\tCount: ${total}`,
    '\tObjectType: "GlobalSettings" {',
    '\t\tCount: 1',
    '\t}',
    ...Object.entries(counts).flatMap(([type, n]) => [`\tObjectType: "${type}" {`, `\t\tCount: ${n}`, '\t}']),
    '}',
    'Objects:  {',
    ...objects,
    '}',
    'Connections:  {',
    ...links,
    '}',
    'Takes:  {',
    `\tCurrent: "${CLIP}"`,
    `\tTake: "${CLIP}" {`,
    `\t\tFileName: "${CLIP}.tak"`,
    `\t\tLocalTime: 0,${stop}`,
    `\t\tReferenceTime: 0,${stop}`,
    '\t}',
    '}',
    '',
  ].join('\n');
}

export function bakedAt24FpsGlb(): Buffer {
  const BAKE_RATE = 24;
  const w = new GlbWriter();
  const index = new Map<string, number>();
  for (const j of JOINTS) {
    index.set(j.name, w.json.nodes.length);
    w.json.nodes.push({ name: j.name, translation: j.rest });
  }
  for (const j of JOINTS) if (j.parent) (w.json.nodes[index.get(j.parent)!].children ??= []).push(index.get(j.name)!);
  const body = w.json.nodes.length;
  w.json.nodes.push({ name: 'Body', mesh: 0, skin: 0 });
  w.json.scenes[0].nodes = [index.get('Hips')!, body];
  const weights = CONTROL_POINTS.map((_, v) => JOINTS.map((j) => INFLUENCES[j.name]!.find(([i]) => i === v)?.[1] ?? 0));
  w.json.meshes = [{
    name: 'Body', weights: [0], extras: { targetNames: [BLEND_SHAPE] },
    primitives: [{
      attributes: {
        POSITION: w.accessor(CONTROL_POINTS, 'VEC3', 5126, true),
        JOINTS_0: w.accessor(CONTROL_POINTS.map(() => [0, 1, 2, 3]), 'VEC4', 5123),
        WEIGHTS_0: w.accessor(weights, 'VEC4'),
      },
      targets: [{ POSITION: w.accessor(CONTROL_POINTS.map((_, v) => SHAPE_DELTAS.get(v) ?? [0, 0, 0]), 'VEC3', 5126, true) }],
      indices: w.accessor(QUADS.flatMap(([a, b, c, d]) => [[a!], [b!], [c!], [a!], [c!], [d!]]), 'SCALAR', 5125),
    }],
  }];
  const worlds = bindWorlds();
  w.json.skins = [{ joints: JOINTS.map((j) => index.get(j.name)!), skeleton: index.get('Hips')!, inverseBindMatrices: w.accessor(JOINTS.map((j) => inverseTranslation(worlds.get(j.name)!)), 'MAT4') }];
  const seconds = Array.from({ length: CLIP_SECONDS * BAKE_RATE + 1 }, (_, k) => k / BAKE_RATE);
  const input = w.accessor(seconds.map((t) => [t]), 'SCALAR', 5126, true);
  const samplers: { input: number; output: number; interpolation: string }[] = [];
  const channels: { sampler: number; target: { node: number; path: string } }[] = [];
  const add = (node: number, path: string, rows: number[][], type: string) => {
    samplers.push({ input, output: w.accessor(rows, type), interpolation: 'LINEAR' });
    channels.push({ sampler: samplers.length - 1, target: { node, path } });
  };
  for (const j of JOINTS) {
    add(index.get(j.name)!, 'translation', seconds.map((t) => j.T.map((c) => curveAt(c, t))), 'VEC3');
    add(index.get(j.name)!, 'rotation', seconds.map((t) => eulerXyz(curveAt(j.R[0], t), curveAt(j.R[1], t), curveAt(j.R[2], t))), 'VEC4');
  }
  add(body, 'weights', seconds.map((t) => [curveAt(DEFORM_PERCENT, t) / 100]), 'SCALAR');
  w.json.animations = [{ name: CLIP, samplers, channels }];
  return w.bytes();
}
