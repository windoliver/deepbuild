export type V3 = [number, number, number];
export interface Fixture { file: string; bytes: Buffer }
export interface Atom { element: string; name: string; pos: V3 }

const text = (file: string, lines: string[]): Fixture => ({ file, bytes: Buffer.from(`${lines.join('\n')}\n`, 'utf8') });

export const WATER_ATOMS: Atom[] = [
  { element: 'O', name: '', pos: [0, 0, 0] },
  { element: 'H', name: '', pos: [0.9572, 0, 0] },
  { element: 'H', name: '', pos: [-0.239987, 0.926627, 0] },
];
export function waterXyz(): Fixture {
  return text('water.xyz', ['3', 'water, O-H 0.9572 A at 104.52 degrees', ...WATER_ATOMS.map((a) => `${a.element} ${a.pos.map((v) => v.toFixed(6)).join(' ')}`)]);
}

const RING = 1.397;
const CH = 1.09;
const around = (r: number, k: number): V3 => [r * Math.cos((k * Math.PI) / 3), r * Math.sin((k * Math.PI) / 3), 0];
export const BENZENE_ATOMS: Atom[] = [
  ...[0, 1, 2, 3, 4, 5].map((k): Atom => ({ element: 'C', name: '', pos: around(RING, k) })),
  ...[0, 1, 2, 3, 4, 5].map((k): Atom => ({ element: 'H', name: '', pos: around(RING + CH, k) })),
];
export const BENZENE_RING: [number, number, number][] = [[1, 2, 2], [2, 3, 1], [3, 4, 2], [4, 5, 1], [5, 6, 2], [6, 1, 1]];
const sdfNumber = (v: number): string => v.toFixed(4).padStart(10);
const three = (n: number): string => String(n).padStart(3);
export function benzeneSdf(): Fixture {
  const atoms = BENZENE_ATOMS.map((a) => `${a.pos.map(sdfNumber).join('')} ${a.element.padEnd(3)} 0  0  0  0  0  0  0  0  0  0  0  0`);
  const bonds = [...BENZENE_RING, ...[1, 2, 3, 4, 5, 6].map((c): [number, number, number] => [c, c + 6, 1])].map(([a, b, o]) => `${three(a)}${three(b)}${three(o)}  0  0  0  0`);
  return text('benzene.sdf', ['benzene', '  acceptance 517', 'Kekule form, six ring bonds 2 1 2 1 2 1', `${three(BENZENE_ATOMS.length)}${three(bonds.length)}  0  0  0  0  0  0  0  0999 V2000`, ...atoms, ...bonds, 'M  END', '$$$$']);
}

export const ALANINE_ATOMS: Atom[] = [
  { element: 'N', name: ' N  ', pos: [-0.966, 0.493, 1.5] },
  { element: 'C', name: 'CA  ', pos: [0.257, 0.418, 0.692] },
  { element: 'C', name: ' C  ', pos: [-0.094, 0.017, -0.716] },
  { element: 'O', name: ' O  ', pos: [-1.056, -0.682, -0.923] },
  { element: 'C', name: ' CB ', pos: [1.204, -0.62, 1.296] },
  { element: 'O', name: ' OXT', pos: [0.661, 0.439, -1.742] },
];
export const ALANINE_CA_ROW = 1;
export const ALANINE_SECOND_MODEL_SHIFT: V3 = [5, 0, 0];
export const ALANINE_RADII_BONDS: [number, number][] = [[0, 1], [1, 2], [1, 4], [2, 3], [2, 5]];
const pdbNumber = (v: number): string => v.toFixed(3).padStart(8);
function pdbAtom(serial: number, a: Atom, shift: V3): string {
  const xyz = a.pos.map((v, i) => pdbNumber(v + shift[i]!)).join('');
  return `ATOM  ${String(serial).padStart(5)} ${a.name} ALA A   1    ${xyz}  1.00  0.00          ${a.element.padStart(2)}  `;
}
export function alaninePdb(): Fixture {
  const model = (n: number, shift: V3): string[] => [`MODEL     ${String(n).padStart(4)}`, ...ALANINE_ATOMS.map((a, i) => pdbAtom(i + 1, a, shift)), 'TER', 'ENDMDL'];
  return text('alanine.pdb', ['HEADER    ALANINE, TWO MODELS', ...model(1, [0, 0, 0]), ...model(2, ALANINE_SECOND_MODEL_SHIFT), 'END']);
}

export function carbonLineXyz(count: number): Fixture {
  const rows = Array.from({ length: count }, (_, i) => `C ${3 * i} 0 0`);
  return text(`carbon-line-${count}.xyz`, [String(count), `${count} carbon atoms 3 A apart on a line`, ...rows]);
}
export const GRID_SIDE = 33;
export const GRID_STEP = 1.5;
export function carbonGridXyz(): Fixture {
  const rows: string[] = [];
  for (let i = 0; i < GRID_SIDE; i++) for (let j = 0; j < GRID_SIDE; j++) for (let k = 0; k < GRID_SIDE; k++) rows.push(`C ${i * GRID_STEP} ${j * GRID_STEP} ${k * GRID_STEP}`);
  return text('carbon-grid-33.xyz', [String(rows.length), `${GRID_SIDE} x ${GRID_SIDE} x ${GRID_SIDE} carbon grid ${GRID_STEP} A apart`, ...rows]);
}

type Box = [V3, V3];
function boxesMesh(name: string, boxes: Box[]): string[] {
  const points: V3[] = [];
  const indices: number[] = [];
  for (const [[x0, y0, z0], [x1, y1, z1]] of boxes) {
    const b = points.length;
    points.push([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]);
    for (const face of [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]) indices.push(...face.map((v) => v + b));
  }
  return [
    `    def Mesh "${name}"`,
    '    {',
    `        int[] faceVertexCounts = [${Array.from({ length: indices.length / 4 }, () => 4).join(', ')}]`,
    `        int[] faceVertexIndices = [${indices.join(', ')}]`,
    `        point3f[] points = [${points.map((p) => `(${p.join(', ')})`).join(', ')}]`,
    '        uniform token subdivisionScheme = "none"',
    '    }',
  ];
}
const LEGS: Box[] = [[-20, -20], [16, -20], [16, 16], [-20, 16]].map(([x, y]): Box => [[x!, y!, 0], [x! + 4, y! + 4, 45]]);
export const CHAIR_PLACES: V3[] = [[-70, 0, 0], [0, 0, 0], [70, 0, 0]];
export function chairsUsda(): Fixture {
  const chair = (n: number, [x, y, z]: V3): string[] => [
    `    def Xform "Chair_${n}" (`,
    '        instanceable = true',
    '        prepend references = </ChairProto>',
    '    )',
    '    {',
    `        double3 xformOp:translate = (${x}, ${y}, ${z})`,
    '        uniform token[] xformOpOrder = ["xformOp:translate"]',
    '    }',
  ];
  return text('chairs.usda', [
    '#usda 1.0',
    '(',
    '    defaultPrim = "World"',
    '    metersPerUnit = 0.01',
    '    upAxis = "Z"',
    ')',
    '',
    'def Xform "World"',
    '{',
    ...CHAIR_PLACES.flatMap((p, k) => chair(k + 1, p)),
    '}',
    '',
    'class Xform "ChairProto" (',
    '    prepend apiSchemas = ["MaterialBindingAPI"]',
    ')',
    '{',
    '    rel material:binding = </ChairProto/Looks/Wood>',
    '',
    '    def Scope "Looks"',
    '    {',
    '        def Material "Wood"',
    '        {',
    '            token outputs:surface.connect = </ChairProto/Looks/Wood/Surface.outputs:surface>',
    '',
    '            def Shader "Surface"',
    '            {',
    '                uniform token info:id = "UsdPreviewSurface"',
    '                color3f inputs:diffuseColor = (0.6, 0.32, 0.12)',
    '                float inputs:metallic = 0',
    '                float inputs:roughness = 0.55',
    '                token outputs:surface',
    '            }',
    '        }',
    '    }',
    '',
    ...boxesMesh('Legs', LEGS),
    ...boxesMesh('Seat', [[[-21, -21, 45], [21, 21, 49]]]),
    ...boxesMesh('Back', [[[-21, 17, 49], [21, 21, 95]]]),
    '}',
  ]);
}
