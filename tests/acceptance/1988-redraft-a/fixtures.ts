export const HIPS_CHANNELS = 'Zrotation Xrotation Yrotation';
export const BVH_FRAMES = 4;
export const CLIP = 'Wave';
export const SOURCE_FPS = 30;
export const PLANTED_FPS = 24;
export const CLIP_FRAMES = 30;

interface Joint { name: string; offset: [number, number, number]; children: Joint[]; end?: [number, number, number] }

const joint = (name: string, offset: [number, number, number], children: Joint[] = [], end?: [number, number, number]): Joint => ({ name, offset, children, ...(end && { end }) });

const HUMANOID = joint('Hips', [0, 0, 0], [
  joint('Spine', [0, 10, 0], [
    joint('Chest', [0, 12, 0], [
      joint('Neck', [0, 14, 0], [joint('Head', [0, 6, 0], [], [0, 12, 0])]),
      joint('LeftArm', [15, 10, 0], [joint('LeftForeArm', [28, 0, 0], [joint('LeftHand', [25, 0, 0], [], [10, 0, 0])])]),
      joint('RightArm', [-15, 10, 0], [joint('RightForeArm', [-28, 0, 0], [joint('RightHand', [-25, 0, 0], [], [-10, 0, 0])])]),
    ]),
  ]),
  joint('LeftUpLeg', [9, -6, 0], [joint('LeftLeg', [0, -42, 0], [joint('LeftFoot', [0, -40, 0], [], [0, -4, 12])])]),
  joint('RightUpLeg', [-9, -6, 0], [joint('RightLeg', [0, -42, 0], [joint('RightFoot', [0, -40, 0], [], [0, -4, 12])])]),
]);

function jointsInOrder(j: Joint): Joint[] { return [j, ...j.children.flatMap(jointsInOrder)]; }

function hierarchy(j: Joint, depth: number, hipsChannels: string): string[] {
  const pad = '\t'.repeat(depth);
  const root = depth === 0;
  return [
    `${pad}${root ? 'ROOT' : 'JOINT'} ${j.name}`,
    `${pad}{`,
    `${pad}\tOFFSET ${j.offset.map((v) => v.toFixed(6)).join(' ')}`,
    `${pad}\tCHANNELS ${root ? `6 Xposition Yposition Zposition ${hipsChannels}` : `3 ${HIPS_CHANNELS}`}`,
    ...j.children.flatMap((c) => hierarchy(c, depth + 1, hipsChannels)),
    ...(j.end ? [`${pad}\tEnd Site`, `${pad}\t{`, `${pad}\t\tOFFSET ${j.end.map((v) => v.toFixed(6)).join(' ')}`, `${pad}\t}`] : []),
    `${pad}}`,
  ];
}

export function humanoidBvh(): string {
  const rest = jointsInOrder(HUMANOID).slice(1).map(() => '0.000000 0.000000 0.000000').join(' ');
  const frame = `0.000000 0.000000 0.000000 90.000000 90.000000 0.000000 ${rest}`;
  return [
    'HIERARCHY',
    ...hierarchy(HUMANOID, 0, HIPS_CHANNELS),
    'MOTION',
    `Frames: ${BVH_FRAMES}`,
    'Frame Time: 0.0333333',
    ...Array.from({ length: BVH_FRAMES }, () => frame),
    '',
  ].join('\n');
}

export function hipsListedInXyzOrder(bvh: string): string {
  const lines = bvh.split('\n');
  const hips = lines.findIndex((l) => l.includes(`CHANNELS 6 Xposition Yposition Zposition ${HIPS_CHANNELS}`));
  if (hips < 0) throw Error('the BVH lists no hips channels in Z, X, Y order');
  lines[hips] = lines[hips]!.replace(HIPS_CHANNELS, 'Xrotation Yrotation Zrotation');
  const motion = lines.findIndex((l) => l.startsWith('Frame Time:'));
  for (let i = motion + 1; i < lines.length; i++) {
    const v = lines[i]!.trim().split(/\s+/);
    if (v.length < 6) continue;
    const [z, x, y] = [v[3]!, v[4]!, v[5]!];
    v.splice(3, 3, x, y, z);
    lines[i] = v.join(' ');
  }
  return lines.join('\n');
}

const KTIME_PER_SECOND = 46186158000;
const list = (values: number[]): string => `*${values.length} {\n\t\t\ta: ${values.join(',')}\n\t\t}`;
const translation = (x: number, y: number, z: number): number[] => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
export const spineSwayDegrees = (frame: number): number => (frame % 2) * 20;

export function skinnedFbx(): string {
  const box = [
    [-10, 90, -10], [10, 90, -10], [10, 90, 10], [-10, 90, 10],
    [-10, 140, -10], [10, 140, -10], [10, 140, 10], [-10, 140, 10],
  ];
  const quads = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
  const polygonIndex = quads.flatMap((q) => [q[0]!, q[1]!, q[2]!, -q[3]! - 1]);
  const keyTimes = Array.from({ length: CLIP_FRAMES + 1 }, (_, i) => Math.round((i * KTIME_PER_SECOND) / SOURCE_FPS));
  const keyValues = Array.from({ length: CLIP_FRAMES + 1 }, (_, i) => spineSwayDegrees(i));
  const stop = KTIME_PER_SECOND;
  const limb = (id: number, name: string) => `\tNodeAttribute: ${id}, "NodeAttribute::${name}", "LimbNode" {\n\t\tTypeFlags: "Skeleton"\n\t}`;
  const model = (id: number, name: string, type: string, t: [number, number, number]) =>
    `\tModel: ${id}, "Model::${name}", "${type}" {\n\t\tVersion: 232\n\t\tProperties70:  {\n\t\t\tP: "Lcl Translation", "Lcl Translation", "", "A",${t.join(',')}\n\t\t}\n\t\tShading: T\n\t\tCulling: "CullingOff"\n\t}`;
  const cluster = (id: number, name: string, indexes: number[], y: number) =>
    `\tDeformer: ${id}, "SubDeformer::${name}", "Cluster" {\n\t\tVersion: 100\n\t\tUserData: "", ""\n\t\tIndexes: ${list(indexes)}\n\t\tWeights: ${list(indexes.map(() => 1))}\n\t\tTransform: ${list(translation(0, -y, 0))}\n\t\tTransformLink: ${list(translation(0, y, 0))}\n\t}`;
  const poseNode = (node: number, matrix: number[]) => `\t\tPoseNode:  {\n\t\t\tNode: ${node}\n\t\t\tMatrix: ${list(matrix)}\n\t\t}`;
  const objectType = (name: string, count: number) => `\tObjectType: "${name}" {\n\t\tCount: ${count}\n\t}`;
  const types: [string, number][] = [['GlobalSettings', 1], ['Model', 3], ['NodeAttribute', 2], ['Geometry', 2], ['Deformer', 5], ['Pose', 1], ['AnimationStack', 1], ['AnimationLayer', 1], ['AnimationCurveNode', 1], ['AnimationCurve', 1]];
  return [
    '; FBX 7.4.0 project file',
    'FBXHeaderExtension:  {',
    '\tFBXHeaderVersion: 1003',
    '\tFBXVersion: 7400',
    '\tCreator: "acceptance fixture"',
    '}',
    'GlobalSettings:  {',
    '\tVersion: 1000',
    '\tProperties70:  {',
    '\t\tP: "UpAxis", "int", "Integer", "",1',
    '\t\tP: "UpAxisSign", "int", "Integer", "",1',
    '\t\tP: "FrontAxis", "int", "Integer", "",2',
    '\t\tP: "FrontAxisSign", "int", "Integer", "",1',
    '\t\tP: "CoordAxis", "int", "Integer", "",0',
    '\t\tP: "CoordAxisSign", "int", "Integer", "",1',
    '\t\tP: "OriginalUpAxis", "int", "Integer", "",1',
    '\t\tP: "OriginalUpAxisSign", "int", "Integer", "",1',
    '\t\tP: "UnitScaleFactor", "double", "Number", "",1',
    '\t\tP: "OriginalUnitScaleFactor", "double", "Number", "",1',
    '\t\tP: "TimeMode", "enum", "", "",6',
    '\t\tP: "TimeSpanStart", "KTime", "Time", "",0',
    `\t\tP: "TimeSpanStop", "KTime", "Time", "",${stop}`,
    '\t\tP: "CustomFrameRate", "double", "Number", "",-1',
    '\t}',
    '}',
    'Definitions:  {',
    '\tVersion: 100',
    `\tCount: ${types.reduce((n, [, c]) => n + c, 0)}`,
    ...types.map(([n, c]) => objectType(n, c)),
    '}',
    'Objects:  {',
    limb(1001, 'Hips'), limb(1002, 'Spine'),
    model(2001, 'Hips', 'LimbNode', [0, 100, 0]),
    model(2002, 'Spine', 'LimbNode', [0, 20, 0]),
    model(2004, 'Body', 'Mesh', [0, 0, 0]),
    `\tGeometry: 3001, "Geometry::Body", "Mesh" {\n\t\tVertices: ${list(box.flat())}\n\t\tPolygonVertexIndex: ${list(polygonIndex)}\n\t\tGeometryVersion: 124\n\t\tLayer: 0 {\n\t\t\tVersion: 100\n\t\t}\n\t}`,
    `\tGeometry: 3002, "Geometry::Smile", "Shape" {\n\t\tVersion: 100\n\t\tIndexes: ${list([4, 5, 6, 7])}\n\t\tVertices: ${list([2, 0, 0, 2, 0, 0, 2, 0, 0, 2, 0, 0])}\n\t\tNormals: ${list(new Array(12).fill(0))}\n\t}`,
    '\tDeformer: 4001, "Deformer::Skin", "Skin" {\n\t\tVersion: 101\n\t\tLink_DeformAcuracy: 50\n\t}',
    cluster(4002, 'Hips', [0, 1, 2, 3], 100),
    cluster(4003, 'Spine', [4, 5, 6, 7], 120),
    '\tDeformer: 4004, "Deformer::Face", "BlendShape" {\n\t\tVersion: 100\n\t}',
    `\tDeformer: 4005, "SubDeformer::Smile", "BlendShapeChannel" {\n\t\tVersion: 100\n\t\tDeformPercent: 0\n\t\tFullWeights: ${list([100])}\n\t}`,
    `\tPose: 5001, "Pose::BindPose", "BindPose" {\n\t\tType: "BindPose"\n\t\tVersion: 100\n\t\tNbPoseNodes: 3\n${[poseNode(2004, translation(0, 0, 0)), poseNode(2001, translation(0, 100, 0)), poseNode(2002, translation(0, 120, 0))].join('\n')}\n\t}`,
    `\tAnimationStack: 6001, "AnimStack::${CLIP}", "" {\n\t\tProperties70:  {\n\t\t\tP: "LocalStart", "KTime", "Time", "",0\n\t\t\tP: "LocalStop", "KTime", "Time", "",${stop}\n\t\t\tP: "ReferenceStart", "KTime", "Time", "",0\n\t\t\tP: "ReferenceStop", "KTime", "Time", "",${stop}\n\t\t}\n\t}`,
    '\tAnimationLayer: 6002, "AnimLayer::BaseLayer", "" {\n\t}',
    '\tAnimationCurveNode: 6003, "AnimCurveNode::R", "" {\n\t\tProperties70:  {\n\t\t\tP: "d|X", "Number", "", "A",0\n\t\t\tP: "d|Y", "Number", "", "A",0\n\t\t\tP: "d|Z", "Number", "", "A",0\n\t\t}\n\t}',
    `\tAnimationCurve: 6004, "AnimCurve::", "" {\n\t\tDefault: 0\n\t\tKeyVer: 4009\n\t\tKeyTime: ${list(keyTimes)}\n\t\tKeyValueFloat: ${list(keyValues)}\n\t\tKeyAttrFlags: ${list([4])}\n\t\tKeyAttrDataFloat: ${list([0, 0, 0, 0])}\n\t\tKeyAttrRefCount: ${list([keyTimes.length])}\n\t}`,
    '}',
    'Connections:  {',
    ...[
      [2001, 0], [2002, 2001], [2004, 0], [1001, 2001], [1002, 2002], [3001, 2004],
      [4001, 3001], [4002, 4001], [4003, 4001], [2001, 4002], [2002, 4003], [4004, 3001], [4005, 4004], [3002, 4005],
      [6002, 6001], [6003, 6002],
    ].map(([a, b]) => `\tC: "OO",${a},${b}`),
    '\tC: "OP",6003,2002, "Lcl Rotation"',
    '\tC: "OP",6004,6003, "d|Z"',
    '}',
    '',
  ].join('\n');
}
