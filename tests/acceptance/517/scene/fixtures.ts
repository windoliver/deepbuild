import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32 } from 'node:zlib';

export const sha256 = (b: Buffer | string): string => createHash('sha256').update(b).digest('hex');

export type V3 = readonly [number, number, number];
const tuple = (v: readonly number[]): string => `(${v.join(', ')})`;
const tuples = (vs: readonly (readonly number[])[]): string => `[${vs.map(tuple).join(', ')}]`;
const indent = (text: string, by: string): string => text.split('\n').map((l) => (l ? by + l : l)).join('\n');

function header(fields: Record<string, string | number>): string {
  const lines = Object.entries(fields).map(([k, v]) => `    ${k} = ${typeof v === 'string' ? `"${v}"` : String(v)}`);
  return `#usda 1.0\n(\n${lines.join('\n')}\n)\n`;
}

function boxCorners(min: V3, max: V3): V3[] {
  const [x0, y0, z0] = min;
  const [x1, y1, z1] = max;
  return [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
}
const BOX_FACES = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];

function meshFields(points: readonly V3[], faces: readonly (readonly number[])[]): string {
  return [
    `point3f[] points = ${tuples(points)}`,
    `int[] faceVertexCounts = [${faces.map((f) => f.length).join(', ')}]`,
    `int[] faceVertexIndices = [${faces.flat().join(', ')}]`,
    'uniform token subdivisionScheme = "none"',
  ].join('\n');
}
const boxFields = (min: V3, max: V3): string => meshFields(boxCorners(min, max), BOX_FACES);

function previewMaterial(name: string, path: string, inputs: readonly string[]): string {
  return `def Material "${name}"
{
    token outputs:surface.connect = <${path}/Surface.outputs:surface>

    def Shader "Surface"
    {
        uniform token info:id = "UsdPreviewSurface"
${inputs.map((i) => `        ${i}`).join('\n')}
        token outputs:surface
    }
}`;
}
const color = (c: V3): string => `color3f inputs:diffuseColor = ${tuple(c)}`;

export const SEAT_MIN: V3 = [-20, -10, 0];
export const SEAT_MAX: V3 = [20, 30, 45];
export const CHAIRS: readonly { path: string; at: V3 }[] = [
  { path: '/World/Chair_1', at: [100, 200, 0] },
  { path: '/World/Chair_2', at: [-150, 50, 0] },
  { path: '/World/Chair_3', at: [40, -300, 0] },
];
export const CHAIRS_METERS_PER_UNIT = 0.01;
export const LACQUER = '/World/Looks/Lacquer';

export function chairsUsda(): string {
  const chairs = CHAIRS.map((c) => `def Xform "${c.path.split('/').pop()!}" (
    instanceable = true
    prepend references = </ChairAsset>
)
{
    double3 xformOp:translate = ${tuple(c.at)}
    uniform token[] xformOpOrder = ["xformOp:translate"]
}`);
  return `${header({ defaultPrim: 'World', metersPerUnit: CHAIRS_METERS_PER_UNIT, upAxis: 'Z' })}
class "ChairAsset"
{
    def Mesh "Seat"
    {
${indent(boxFields(SEAT_MIN, SEAT_MAX), '        ')}
    }
}

def Xform "World" (
    prepend apiSchemas = ["MaterialBindingAPI"]
)
{
    rel material:binding = <${LACQUER}>

    def Scope "Looks"
    {
${indent(previewMaterial('Lacquer', LACQUER, [color([0.6, 0.3, 0.1]), 'float inputs:clearcoat = 0.5', 'float inputs:roughness = 0.4']), '        ')}
    }

${chairs.map((c) => indent(c, '    ')).join('\n\n')}
}
`;
}

export const RED: V3 = [0.8, 0.05, 0.05];
export const BLUE: V3 = [0.05, 0.1, 0.8];
export const LOOK_RED = '/World/Looks/Red';
export const LOOK_BLUE = '/World/Looks/Blue';
const looks = (): string => `def Scope "Looks"
{
${indent(previewMaterial('Red', LOOK_RED, [color(RED)]), '    ')}

${indent(previewMaterial('Blue', LOOK_BLUE, [color(BLUE)]), '    ')}
}`;
const UNIT_BOX = boxFields([-0.5, 0, -0.25], [0.5, 0.05, 0.25]);
const METRES_Y_UP = { metersPerUnit: 1, upAxis: 'Y' } as const;

export const INHERITED = { prim: '/World/Table/Top', from: '/World/Table' } as const;
export function inheritedBindingUsda(): string {
  return `${header({ defaultPrim: 'World', ...METRES_Y_UP })}
def Xform "World"
{
${indent(looks(), '    ')}

    def Xform "Table" (
        prepend apiSchemas = ["MaterialBindingAPI"]
    )
    {
        rel material:binding = <${LOOK_RED}>

        def Mesh "Top"
        {
${indent(UNIT_BOX, '            ')}
        }
    }
}
`;
}

export const STRONGER = { prim: '/World/Shelf/Board', from: '/World/Shelf' } as const;
export function strongerBindingUsda(): string {
  return `${header({ defaultPrim: 'World', ...METRES_Y_UP })}
def Xform "World"
{
${indent(looks(), '    ')}

    def Xform "Shelf" (
        prepend apiSchemas = ["MaterialBindingAPI"]
    )
    {
        rel material:binding = <${LOOK_RED}> (
            bindMaterialAs = "strongerThanDescendants"
        )

        def Mesh "Board" (
            prepend apiSchemas = ["MaterialBindingAPI"]
        )
        {
            rel material:binding = <${LOOK_BLUE}>
${indent(UNIT_BOX, '            ')}
        }
    }
}
`;
}

export const CLIP_RATE = 24;
export const CLIP_NAME = 'Bounce';
export const CLIP_PRIM = '/Bounce/Ball';
export const CLIP_SAMPLES: readonly { code: number; at: V3 }[] = [
  { code: -12, at: [0, 0, 0] },
  { code: 0, at: [1, 0, 0] },
  { code: 6, at: [1, 2, 0] },
  { code: 36, at: [0, 2, -3] },
];
export const CLAY: V3 = [0.5, 0.25, 0.125];
export function clipUsda(): string {
  return `${header({ defaultPrim: CLIP_NAME, ...METRES_Y_UP, timeCodesPerSecond: CLIP_RATE, startTimeCode: -12, endTimeCode: 36 })}
def Xform "${CLIP_NAME}"
{
    def Scope "Looks"
    {
${indent(previewMaterial('Clay', `/${CLIP_NAME}/Looks/Clay`, [color(CLAY)]), '        ')}
    }

    def Xform "Ball" (
        prepend apiSchemas = ["MaterialBindingAPI"]
    )
    {
        rel material:binding = </${CLIP_NAME}/Looks/Clay>
        double3 xformOp:translate.timeSamples = {
${CLIP_SAMPLES.map((s) => `            ${s.code}: ${tuple(s.at)},`).join('\n')}
        }
        uniform token[] xformOpOrder = ["xformOp:translate"]

        def Mesh "Shell"
        {
${indent(boxFields([-0.1, -0.1, -0.1], [0.1, 0.1, 0.1]), '            ')}
        }
    }
}
`;
}

export const VARIANT_SET = 'color';
export const VARIANTS: readonly { name: string; color: V3 }[] = [
  { name: 'red', color: [0.9, 0.1, 0.1] },
  { name: 'green', color: [0.1, 0.9, 0.1] },
  { name: 'blue', color: [0.1, 0.2, 0.9] },
];
export const VARIANT_PRIM = '/Chair';
export const VARIANT_MESH = '/Chair/Seat';
export function variantsUsda(): string {
  const variants = VARIANTS.map((v) => `"${v.name}" {
    over "Looks"
    {
        over "Paint"
        {
            over "Surface"
            {
                ${color(v.color)}
            }
        }
    }
}`);
  return `${header({ defaultPrim: 'Chair', ...METRES_Y_UP })}
def Xform "Chair" (
    variants = {
        string ${VARIANT_SET} = "red"
    }
    prepend variantSets = "${VARIANT_SET}"
)
{
    def Scope "Looks"
    {
        def Material "Paint"
        {
            token outputs:surface.connect = </Chair/Looks/Paint/Surface.outputs:surface>

            def Shader "Surface"
            {
                uniform token info:id = "UsdPreviewSurface"
                token outputs:surface
            }
        }
    }

    def Mesh "Seat" (
        prepend apiSchemas = ["MaterialBindingAPI"]
    )
    {
        rel material:binding = </Chair/Looks/Paint>
${indent(boxFields([-0.2, 0, -0.2], [0.2, 0.45, 0.2]), '        ')}
    }
    variantSet "${VARIANT_SET}" = {
${indent(variants.join('\n'), '        ')}
    }
}
`;
}

export type Mat4 = number[];
const IDENTITY: Mat4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const translation = (t: V3): Mat4 => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, t[0], t[1], t[2], 1];
const matrix = (m: Mat4): string => `( ${[0, 1, 2, 3].map((r) => tuple(m.slice(r * 4, r * 4 + 4))).join(', ')} )`;
const round9 = (n: number): number => Number(n.toPrecision(9));
export type Quat = readonly [number, number, number, number];
export const SKIN_RATE = 24;
export const SKIN_LAST_CODE = 24;
export const SKIN_CLIP = 'Lever';
export const SKIN_JOINTS = ['root', 'root/tip'] as const;
export const SKIN_PARENT = [-1, 0] as const;
export const SKIN_BIND: readonly Mat4[] = [IDENTITY, translation([0, 1, 0])];
export const SKIN_TRANSLATIONS: readonly V3[] = [[0, 0, 0], [0, 1, 0]];
export const SKIN_SCALES: readonly V3[] = [[1, 1, 1], [1, 1, 1]];
export const SKIN_GEOM_BIND: Mat4 = IDENTITY;
export function skinRotations(code: number): Quat[] {
  const half = ((Math.PI / 2) * (code / SKIN_LAST_CODE)) / 2;
  return [[1, 0, 0, 0], [round9(Math.cos(half)), round9(Math.sin(half)), 0, 0]];
}
const W = 0.05;
export const SKIN_POINTS: readonly V3[] = [
  [-W, 0, -W], [W, 0, -W], [W, 0, W], [-W, 0, W],
  [-W, 1, -W], [W, 1, -W], [W, 1, W], [-W, 1, W],
  [0, 2, 0],
];
export const SKIN_TIP = 8;
const SKIN_FACES = [[0, 1, 2, 3], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0], [4, 8, 5], [5, 8, 6], [6, 8, 7], [7, 8, 4]];
export const SKIN_INFLUENCE: readonly { joints: [number, number]; weights: [number, number] }[] = SKIN_POINTS.map((p) =>
  p[1] === 0 ? { joints: [0, 1], weights: [1, 0] } : p[1] === 1 ? { joints: [0, 1], weights: [0.5, 0.5] } : { joints: [0, 1], weights: [0, 1] });

export function skinUsda(): string {
  const codes = Array.from({ length: SKIN_LAST_CODE + 1 }, (_, i) => i);
  return `${header({ defaultPrim: SKIN_CLIP, ...METRES_Y_UP, timeCodesPerSecond: SKIN_RATE, startTimeCode: 0, endTimeCode: SKIN_LAST_CODE })}
def SkelRoot "${SKIN_CLIP}" (
    prepend apiSchemas = ["SkelBindingAPI"]
)
{
    def Skeleton "Skel" (
        prepend apiSchemas = ["SkelBindingAPI"]
    )
    {
        uniform token[] joints = [${SKIN_JOINTS.map((j) => `"${j}"`).join(', ')}]
        uniform matrix4d[] bindTransforms = [${SKIN_BIND.map(matrix).join(', ')}]
        uniform matrix4d[] restTransforms = [${SKIN_TRANSLATIONS.map((t) => matrix(translation(t))).join(', ')}]
        rel skel:animationSource = </${SKIN_CLIP}/Skel/Wave>

        def SkelAnimation "Wave"
        {
            uniform token[] joints = [${SKIN_JOINTS.map((j) => `"${j}"`).join(', ')}]
            float3[] translations = ${tuples(SKIN_TRANSLATIONS)}
            quatf[] rotations.timeSamples = {
${codes.map((c) => `                ${c}: ${tuples(skinRotations(c))},`).join('\n')}
            }
            half3[] scales = ${tuples(SKIN_SCALES)}
        }
    }

    def Mesh "Bar" (
        prepend apiSchemas = ["SkelBindingAPI"]
    )
    {
${indent(meshFields(SKIN_POINTS, SKIN_FACES), '        ')}
        int[] primvars:skel:jointIndices = [${SKIN_INFLUENCE.flatMap((i) => i.joints).join(', ')}] (
            elementSize = 2
            interpolation = "vertex"
        )
        float[] primvars:skel:jointWeights = [${SKIN_INFLUENCE.flatMap((i) => i.weights).join(', ')}] (
            elementSize = 2
            interpolation = "vertex"
        )
        matrix4d primvars:skel:geomBindTransform = ${matrix(SKIN_GEOM_BIND)}
        rel skel:skeleton = </${SKIN_CLIP}/Skel>
    }
}
`;
}

export const MISSING_REF = './parts/seat.usda';
export function stoolRootUsda(): string {
  return `${header({ defaultPrim: 'Stool', ...METRES_Y_UP })}
def Xform "Stool"
{
    def Xform "Leg" (
        prepend references = @./parts/leg.usda@
    )
    {
    }

    def Xform "Seat" (
        prepend references = @${MISSING_REF}@
    )
    {
    }
}
`;
}
export function legUsda(): string {
  return `${header({ defaultPrim: 'Leg', ...METRES_Y_UP })}
def Xform "Leg"
{
    def Mesh "Post"
    {
${indent(boxFields([-0.03, 0, -0.03], [0.03, 0.45, 0.03]), '        ')}
    }
}
`;
}

export function storedZip(entries: readonly { name: string; bytes: Buffer }[]): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const e of entries) {
    const name = Buffer.from(e.name, 'utf8');
    const crc = crc32(e.bytes);
    const bare = offset + 30 + name.length;
    const pad = bare % 64 === 0 ? 0 : (((64 - ((bare + 4) % 64)) % 64) + 4);
    const extra = Buffer.alloc(pad);
    if (pad) { extra.writeUInt16LE(0x1986, 0); extra.writeUInt16LE(pad - 4, 2); }
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0x21, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(e.bytes.length, 18);
    local.writeUInt32LE(e.bytes.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(extra.length, 28);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0x21, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(e.bytes.length, 20);
    central.writeUInt32LE(e.bytes.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, name, extra, e.bytes);
    centrals.push(central, name);
    offset += 30 + name.length + extra.length + e.bytes.length;
  }
  const directory = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}
export const stoolUsdz = (): Buffer => storedZip([
  { name: 'root.usda', bytes: Buffer.from(stoolRootUsda()) },
  { name: 'parts/leg.usda', bytes: Buffer.from(legUsda()) },
]);

export const FIXTURES: Record<string, () => Buffer> = {
  'chairs.usda': () => Buffer.from(chairsUsda()),
  'binding-inherited.usda': () => Buffer.from(inheritedBindingUsda()),
  'binding-stronger.usda': () => Buffer.from(strongerBindingUsda()),
  'clip.usda': () => Buffer.from(clipUsda()),
  'variants.usda': () => Buffer.from(variantsUsda()),
  'skin.usda': () => Buffer.from(skinUsda()),
  'stool.usdz': stoolUsdz,
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = process.argv[2] ?? '.';
  mkdirSync(dir, { recursive: true });
  for (const [name, make] of Object.entries(FIXTURES)) {
    const bytes = make();
    writeFileSync(join(dir, name), bytes);
    console.log(`${name} ${bytes.length} ${sha256(bytes)}`);
  }
}
