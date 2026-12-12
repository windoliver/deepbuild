import type { JsonObject } from '../169/helpers.ts';

export const AC9 = 'AC9 #517.092ecc8d';
export const CRITERION = '#517.092ecc8d';
export const SCENE_TOOL = 'scene-import@1.0.0';
export const MOLECULE_TOOL = 'molecule-import@1.0.0';

type V3 = [number, number, number];

const BOX_FACES = [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]];
const CHAIR_BOXES_CM: [V3, V3][] = [
  [[-22, -22, 42], [22, 22, 47]],
  [[-22, 18, 47], [22, 22, 92]],
  [[-22, -22, 0], [-18, -18, 42]],
  [[18, -22, 0], [22, -18, 42]],
  [[-22, 18, 0], [-18, 22, 42]],
  [[18, 18, 0], [22, 22, 42]],
];
export const CHAIR_POSITIONS_CM: V3[] = [[-80, 0, 0], [0, 0, 0], [80, 0, 0]];

function chairBody(): { points: V3[]; counts: number[]; indices: number[] } {
  const points: V3[] = [];
  const counts: number[] = [];
  const indices: number[] = [];
  for (const [lo, hi] of CHAIR_BOXES_CM) {
    const base = points.length;
    for (let k = 0; k < 8; k++) points.push([k & 1 ? hi[0] : lo[0], k & 2 ? hi[1] : lo[1], k & 4 ? hi[2] : lo[2]]);
    for (const face of BOX_FACES) {
      counts.push(4);
      indices.push(...face.map((v) => base + v));
    }
  }
  return { points, counts, indices };
}

const tuple = (p: readonly number[]): string => `(${p.join(', ')})`;

export function chairsUsda(): Buffer {
  const body = chairBody();
  const chairs = CHAIR_POSITIONS_CM.flatMap((p, i) => [
    `    def Xform "Chair_${i + 1}" (`,
    '        instanceable = true',
    '        prepend references = </ChairPrototype>',
    '    )',
    '    {',
    `        double3 xformOp:translate = ${tuple(p)}`,
    '        uniform token[] xformOpOrder = ["xformOp:translate"]',
    '    }',
  ]);
  return Buffer.from([
    '#usda 1.0',
    '(',
    '    defaultPrim = "World"',
    '    metersPerUnit = 0.01',
    '    upAxis = "Z"',
    ')',
    '',
    'class Xform "ChairPrototype"',
    '{',
    '    def Mesh "Body" (',
    '        prepend apiSchemas = ["MaterialBindingAPI"]',
    '    )',
    '    {',
    `        int[] faceVertexCounts = [${body.counts.join(', ')}]`,
    `        int[] faceVertexIndices = [${body.indices.join(', ')}]`,
    `        point3f[] points = [${body.points.map(tuple).join(', ')}]`,
    '        rel material:binding = </ChairPrototype/Looks/Oak>',
    '    }',
    '',
    '    def Scope "Looks"',
    '    {',
    '        def Material "Oak"',
    '        {',
    '            token outputs:surface.connect = </ChairPrototype/Looks/Oak/Surface.outputs:surface>',
    '',
    '            def Shader "Surface"',
    '            {',
    '                uniform token info:id = "UsdPreviewSurface"',
    '                color3f inputs:diffuseColor = (0.6, 0.36, 0.18)',
    '                float inputs:metallic = 0',
    '                float inputs:roughness = 0.55',
    '                token outputs:surface',
    '            }',
    '        }',
    '    }',
    '}',
    '',
    'def Xform "World"',
    '{',
    ...chairs,
    '}',
    '',
  ].join('\n'));
}

const OH_ANGSTROM = 0.9572;
const HOH_DEGREES = 104.52;
const fixed = (x: number, digits: number): string => (Math.round(x * 10 ** digits) / 10 ** digits + 0).toFixed(digits);

export function waterXyz(): Buffer {
  const a = (HOH_DEGREES * Math.PI) / 180;
  const atoms: [string, number, number, number][] = [
    ['O', 0, 0, 0],
    ['H', OH_ANGSTROM, 0, 0],
    ['H', OH_ANGSTROM * Math.cos(a), OH_ANGSTROM * Math.sin(a), 0],
  ];
  return Buffer.from(['3', 'water', ...atoms.map(([e, x, y, z]) => `${e} ${fixed(x, 6)} ${fixed(y, 6)} ${fixed(z, 6)}`), ''].join('\n'));
}

const RING_ANGSTROM = 1.39;
const HYDROGEN_ANGSTROM = 2.47;
const KEKULE_ORDERS = [2, 1, 2, 1, 2, 1];
const column = (n: number, width: number): string => String(n).padStart(width);

export function benzeneSdf(): Buffer {
  const atoms: [string, number, number][] = [];
  for (let k = 0; k < 6; k++) atoms.push(['C', RING_ANGSTROM * Math.cos((k * Math.PI) / 3), RING_ANGSTROM * Math.sin((k * Math.PI) / 3)]);
  for (let k = 0; k < 6; k++) atoms.push(['H', HYDROGEN_ANGSTROM * Math.cos((k * Math.PI) / 3), HYDROGEN_ANGSTROM * Math.sin((k * Math.PI) / 3)]);
  const bonds: [number, number, number][] = [
    ...KEKULE_ORDERS.map((order, k): [number, number, number] => [k + 1, ((k + 1) % 6) + 1, order]),
    ...[0, 1, 2, 3, 4, 5].map((k): [number, number, number] => [k + 1, k + 7, 1]),
  ];
  const atomLine = ([e, x, y]: [string, number, number]): string =>
    `${fixed(x, 4).padStart(10)}${fixed(y, 4).padStart(10)}${fixed(0, 4).padStart(10)} ${e.padEnd(3)} 0${'  0'.repeat(11)}`;
  const bondLine = ([a, b, order]: [number, number, number]): string => `${column(a, 3)}${column(b, 3)}${column(order, 3)}  0  0  0  0`;
  return Buffer.from([
    'benzene',
    '  acceptance',
    '',
    `${column(atoms.length, 3)}${column(bonds.length, 3)}  0  0  0  0  0  0  0  0999 V2000`,
    ...atoms.map(atomLine),
    ...bonds.map(bondLine),
    'M  END',
    '$$$$',
    '',
  ].join('\n'));
}

const ulid = (n: number): string => `01JB0517D${String(n).padStart(17, '0')}`;
export const DOC = { chairs: ulid(1), water: ulid(2), benzene: ulid(3) } as const;

export function chairsDocument(meshSha: string): JsonObject {
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [1.7, 1.5, 2.8], target: [0, 0.4, 0], fov: 40, near: 0.1, far: 100 } },
    sun: { kind: 'light.sun@1', params: { illuminance: 3, color: [1, 1, 1], shadow: false }, at: { rot: [-50, 30, 0] } },
    chairs: { kind: 'mesh.asset@1', params: { sha256: meshSha, node: { scene: 0 } }, at: { pos: [0, 0, 0] } },
  };
  return {
    format: 1, id: DOC.chairs, profile: 'scene', title: 'Three instanced chairs', description: 'The scene import of three instanced chairs, as the #517 acceptance test shows it.',
    size: [1280, 720], camera: 'cam', seed: 517, transport: { span: '1s', frame_rate: [30, 1] }, requires: { modules: { scene3d: '^1' } },
    items: Object.fromEntries(Object.entries(items).map(([id, item], k) => [id, { id, name: id, order: `a${String(k).padStart(4, '0')}`, ...item }])),
  };
}
