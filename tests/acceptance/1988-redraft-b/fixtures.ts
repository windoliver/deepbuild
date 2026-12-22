export const HUMANOID_FRAMES = 4;
export const HUMANOID_FRAME_TIME = 0.0333333;

interface Joint { name: string; offset: [number, number, number]; children: Joint[]; end?: [number, number, number] }
const j = (name: string, offset: [number, number, number], children: Joint[] = [], end?: [number, number, number]): Joint => ({ name, offset, children, ...(end && { end }) });
const arm = (side: 'Left' | 'Right', s: number): Joint => j(`${side}Shoulder`, [s * 0.05, 0.1, 0], [j(`${side}Arm`, [s * 0.12, 0, 0], [j(`${side}ForeArm`, [s * 0.28, 0, 0], [j(`${side}Hand`, [s * 0.25, 0, 0], [], [s * 0.1, 0, 0])])])]);
const leg = (side: 'Left' | 'Right', s: number): Joint => j(`${side}UpLeg`, [s * 0.1, -0.05, 0], [j(`${side}Leg`, [0, -0.45, 0], [j(`${side}Foot`, [0, -0.45, 0], [], [0, -0.05, 0.1])])]);
const SKELETON = j('Hips', [0, 0, 0], [
  j('Spine', [0, 0.1, 0], [j('Chest', [0, 0.15, 0], [j('Neck', [0, 0.15, 0], [j('Head', [0, 0.1, 0], [], [0, 0.15, 0])]), arm('Left', 1), arm('Right', -1)])]),
  leg('Left', 1),
  leg('Right', -1),
]);

export function humanoidBvh(): Buffer {
  const lines = ['HIERARCHY'];
  const order: Joint[] = [];
  const write = (joint: Joint, depth: number, root: boolean): void => {
    const pad = '\t'.repeat(depth);
    order.push(joint);
    lines.push(`${pad}${root ? 'ROOT' : 'JOINT'} ${joint.name}`, `${pad}{`, `${pad}\tOFFSET ${joint.offset.join(' ')}`);
    lines.push(`${pad}\tCHANNELS ${root ? '6 Xposition Yposition Zposition ' : '3 '}Zrotation Xrotation Yrotation`);
    for (const c of joint.children) write(c, depth + 1, false);
    if (joint.end) lines.push(`${pad}\tEnd Site`, `${pad}\t{`, `${pad}\t\tOFFSET ${joint.end.join(' ')}`, `${pad}\t}`);
    lines.push(`${pad}}`);
  };
  write(SKELETON, 0, true);
  lines.push('MOTION', `Frames: ${HUMANOID_FRAMES}`, `Frame Time: ${HUMANOID_FRAME_TIME}`);
  for (let f = 0; f < HUMANOID_FRAMES; f++) lines.push(order.map((joint) => (joint === SKELETON ? '0 1 0 90 90 0' : '0 0 0')).join(' '));
  return Buffer.from(`${lines.join('\n')}\n`, 'utf8');
}

export const TICKS = 46186158000;
export const CHARACTER = { clip: 'Wave', fps: 30, seconds: 1, joints: ['Hips', 'Spine', 'Head'], shape: 'Smile', mesh: 'Body' };

const list = (values: number[]): string => values.map((v) => (Number.isInteger(v) ? String(v) : v.toFixed(6))).join(',');
const array = (name: string, values: number[], pad: string): string[] => [`${pad}${name}: *${values.length} {`, `${pad}\ta: ${list(values)}`, `${pad}}`];
const props = (pad: string, rows: string[]): string[] => [`${pad}Properties70:  {`, ...rows.map((r) => `${pad}\tP: ${r}`), `${pad}}`];
const translated = (y: number): number[] => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, y, 0, 1];
const moved = (y: number): number[] => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, -y, 0, 1];

export function skinnedCharacterFbx(): Buffer {
  const ring = (y: number): number[] => [-0.15, y, -0.15, 0.15, y, -0.15, 0.15, y, 0.15, -0.15, y, 0.15];
  const vertices = [...ring(1), ...ring(1.5), ...ring(2)];
  const quad = (a: number, b: number, c: number, d: number): number[] => [a, b, c, -d - 1];
  const sides = [0, 4].flatMap((r) => [0, 1, 2, 3].flatMap((k) => quad(r + k, r + ((k + 1) % 4), r + 4 + ((k + 1) % 4), r + 4 + k)));
  const polygons = [...quad(3, 2, 1, 0), ...sides, ...quad(8, 9, 10, 11)];
  const frames = CHARACTER.fps * CHARACTER.seconds;
  const keys = Array.from({ length: frames + 1 }, (_, k) => k);
  const keyTimes = keys.map((k) => (k * TICKS) / CHARACTER.fps);
  const bend = keys.map((k) => 20 * Math.sin((2 * Math.PI * k) / frames));
  const smile = keys.map((k) => (100 * k) / frames);
  const stop = TICKS * CHARACTER.seconds;
  const joints: [number, string, number, number][] = [[2001, 'Hips', 1, 1], [2002, 'Spine', 0.5, 1.5], [2003, 'Head', 0.5, 2]];
  const clusters: [number, number, number[], number[]][] = [
    [3101, 2001, [0, 1, 2, 3, 4, 5, 6, 7], [1, 1, 1, 1, 0.5, 0.5, 0.5, 0.5]],
    [3102, 2002, [4, 5, 6, 7], [0.5, 0.5, 0.5, 0.5]],
    [3103, 2003, [8, 9, 10, 11], [1, 1, 1, 1]],
  ];
  const curve = (id: number, values: number[]): string[] => [
    `\tAnimationCurve: ${id}, "AnimCurve::", "" {`,
    '\t\tDefault: 0', '\t\tKeyVer: 4009',
    ...array('KeyTime', keyTimes, '\t\t'), ...array('KeyValueFloat', values, '\t\t'),
    ...array('KeyAttrFlags', [4], '\t\t'), ...array('KeyAttrDataFloat', [0, 0, 0, 0], '\t\t'), ...array('KeyAttrRefCount', [keys.length], '\t\t'),
    '\t}',
  ];
  const lines = [
    '; FBX 7.4.0 project file',
    'FBXHeaderExtension:  {', '\tFBXHeaderVersion: 1003', '\tFBXVersion: 7400', '\tCreator: "acceptance fixture"', '}',
    'GlobalSettings:  {', '\tVersion: 1000',
    ...props('\t', ['"UpAxis", "int", "Integer", "",1', '"UpAxisSign", "int", "Integer", "",1', '"FrontAxis", "int", "Integer", "",2', '"FrontAxisSign", "int", "Integer", "",1', '"CoordAxis", "int", "Integer", "",0', '"CoordAxisSign", "int", "Integer", "",1', '"UnitScaleFactor", "double", "Number", "",100', '"TimeMode", "enum", "", "",6', `"TimeSpanStart", "KTime", "Time", "",0`, `"TimeSpanStop", "KTime", "Time", "",${stop}`, '"CustomFrameRate", "double", "Number", "",-1']),
    '}',
    'Definitions:  {', '\tVersion: 100', '\tCount: 18',
    ...[['Model', 4], ['Geometry', 2], ['Deformer', 6], ['AnimationStack', 1], ['AnimationLayer', 1], ['AnimationCurveNode', 2], ['AnimationCurve', 2]].flatMap(([t, n]) => [`\tObjectType: "${t}" {`, `\t\tCount: ${n}`, '\t}']),
    '}',
    'Objects:  {',
    `\tGeometry: 1001, "Geometry::${CHARACTER.mesh}", "Mesh" {`, ...array('Vertices', vertices, '\t\t'), ...array('PolygonVertexIndex', polygons, '\t\t'), '\t\tGeometryVersion: 124', '\t}',
    `\tGeometry: 1002, "Geometry::${CHARACTER.shape}", "Shape" {`, '\t\tVersion: 100', ...array('Indexes', [8, 9, 10, 11], '\t\t'), ...array('Vertices', [0, 0.05, 0, 0, 0.05, 0, 0, 0.05, 0, 0, 0.05, 0], '\t\t'), ...array('Normals', new Array(12).fill(0), '\t\t'), '\t}',
    `\tModel: 2000, "Model::${CHARACTER.mesh}", "Mesh" {`, '\t\tVersion: 232', ...props('\t\t', []), '\t}',
    ...joints.flatMap(([id, name, y]) => [`\tModel: ${id}, "Model::${name}", "LimbNode" {`, '\t\tVersion: 232', ...props('\t\t', [`"Lcl Translation", "Lcl Translation", "", "A",0,${y},0`]), '\t}']),
    `\tDeformer: 3000, "Deformer::Skin", "Skin" {`, '\t\tVersion: 101', '\t\tLink_DeformAcuracy: 50', '\t}',
    ...clusters.flatMap(([id, joint, indexes, weights]) => {
      const y = joints.find(([jid]) => jid === joint)![3];
      return [`\tDeformer: ${id}, "SubDeformer::Cluster", "Cluster" {`, '\t\tVersion: 100', ...array('Indexes', indexes, '\t\t'), ...array('Weights', weights, '\t\t'), ...array('Transform', moved(y), '\t\t'), ...array('TransformLink', translated(y), '\t\t'), '\t}'];
    }),
    `\tDeformer: 4000, "Deformer::Faces", "BlendShape" {`, '\t\tVersion: 100', '\t}',
    `\tDeformer: 4001, "SubDeformer::${CHARACTER.shape}", "BlendShapeChannel" {`, '\t\tVersion: 100', '\t\tDeformPercent: 0', ...array('FullWeights', [100], '\t\t'), ...props('\t\t', ['"DeformPercent", "Number", "", "A",0']), '\t}',
    `\tAnimationStack: 5000, "AnimStack::${CHARACTER.clip}", "" {`, ...props('\t\t', [`"LocalStop", "KTime", "Time", "",${stop}`, `"ReferenceStop", "KTime", "Time", "",${stop}`]), '\t}',
    '\tAnimationLayer: 5001, "AnimLayer::BaseLayer", "" {', '\t}',
    '\tAnimationCurveNode: 5100, "AnimCurveNode::R", "" {', ...props('\t\t', ['"d|X", "Number", "", "A",0', '"d|Y", "Number", "", "A",0', '"d|Z", "Number", "", "A",0']), '\t}',
    '\tAnimationCurveNode: 5200, "AnimCurveNode::DeformPercent", "" {', ...props('\t\t', ['"d|DeformPercent", "Number", "", "A",0']), '\t}',
    ...curve(5101, bend), ...curve(5201, smile),
    '}',
    'Connections:  {',
    '\tC: "OO",2000,0', '\tC: "OO",2001,0', '\tC: "OO",2002,2001', '\tC: "OO",2003,2002', '\tC: "OO",1001,2000',
    '\tC: "OO",3000,1001', ...clusters.flatMap(([id, joint]) => [`\tC: "OO",${id},3000`, `\tC: "OO",${joint},${id}`]),
    '\tC: "OO",4000,1001', '\tC: "OO",4001,4000', '\tC: "OO",1002,4001',
    '\tC: "OO",5001,5000', '\tC: "OO",5100,5001', '\tC: "OO",5200,5001',
    '\tC: "OP",5100,2002, "Lcl Rotation"', '\tC: "OP",5101,5100, "d|Z"',
    '\tC: "OP",5200,4001, "DeformPercent"', '\tC: "OP",5201,5200, "d|DeformPercent"',
    '}',
    'Takes:  {', `\tCurrent: "${CHARACTER.clip}"`, `\tTake: "${CHARACTER.clip}" {`, `\t\tFileName: "${CHARACTER.clip}.tak"`, `\t\tLocalTime: 0,${stop}`, `\t\tReferenceTime: 0,${stop}`, '\t}', '}',
  ];
  return Buffer.from(`${lines.join('\n')}\n`, 'utf8');
}
