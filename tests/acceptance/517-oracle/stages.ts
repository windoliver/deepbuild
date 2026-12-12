export type V3 = readonly [number, number, number];
type Quat = readonly [number, number, number, number];

const tuple = (v: readonly number[]): string => `(${v.join(', ')})`;
const tuples = (vs: readonly (readonly number[])[]): string => `[${vs.map(tuple).join(', ')}]`;
const indent = (text: string, by: string): string => text.split('\n').map((l) => (l ? by + l : l)).join('\n');
const matrix = (t: V3): string => `( (1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 1, 0), ${tuple([...t, 1])} )`;

function header(fields: Record<string, string | number>): string {
  const lines = Object.entries(fields).map(([k, v]) => `    ${k} = ${typeof v === 'string' ? `"${v}"` : String(v)}`);
  return `#usda 1.0\n(\n${lines.join('\n')}\n)\n`;
}
function meshFields(points: readonly (readonly number[])[], faces: readonly (readonly number[])[]): string {
  return [
    `point3f[] points = ${tuples(points)}`,
    `int[] faceVertexCounts = [${faces.map((f) => f.length).join(', ')}]`,
    `int[] faceVertexIndices = [${faces.flat().join(', ')}]`,
    'uniform token subdivisionScheme = "none"',
  ].join('\n');
}
function boxCorners(min: V3, max: V3): V3[] {
  const [x0, y0, z0] = min;
  const [x1, y1, z1] = max;
  return [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
}
const BOX_FACES = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
function instanceOf(name: string, proto: string, ops: { translate: readonly number[]; scale?: readonly number[] }): string {
  const order = ['"xformOp:translate"', ...(ops.scale ? ['"xformOp:scale"'] : [])];
  return `def Xform "${name}" (
    instanceable = true
    prepend references = </${proto}>
)
{
    double3 xformOp:translate = ${tuple(ops.translate)}
${ops.scale ? `    float3 xformOp:scale = ${tuple(ops.scale)}\n` : ''}    uniform token[] xformOpOrder = [${order.join(', ')}]
}`;
}

const NESTED_ROWS = 2;
const NESTED_LEAVES = 3;
export function nestedInstancingUsda(): string {
  const leaves = Array.from({ length: NESTED_LEAVES }, (_, l) => instanceOf(`Leaf_${l + 1}`, 'LeafAsset', { translate: [l, 0, 0] }));
  const rows = Array.from({ length: NESTED_ROWS }, (_, r) => instanceOf(`Row_${r + 1}`, 'RowAsset', { translate: [0, 2 * r, 0] }));
  return `${header({ defaultPrim: 'World', metersPerUnit: 1, upAxis: 'Z' })}
class "LeafAsset"
{
    def Mesh "Cube"
    {
${indent(meshFields(boxCorners([-0.2, -0.2, 0], [0.2, 0.2, 0.4]), BOX_FACES), '        ')}
    }
}

class "RowAsset"
{
${leaves.map((l) => indent(l, '    ')).join('\n\n')}
}

def Xform "World"
{
${rows.map((r) => indent(r, '    ')).join('\n\n')}
}
`;
}

export interface GeneratorNode { translation: V3; scale: V3 }
export const GENERATOR_MESH = 'Quad';
export const generatorNodePath = (i: number): string => `/World/Node_${i}/${GENERATOR_MESH}`;
export function generatorInstancingUsda(points: readonly (readonly number[])[], indices: readonly number[], nodes: readonly GeneratorNode[]): string {
  const triangles = Array.from({ length: indices.length / 3 }, (_, t) => indices.slice(t * 3, t * 3 + 3));
  const placed = nodes.map((n, i) => instanceOf(`Node_${i}`, 'QuadAsset', { translate: n.translation, ...(n.scale.every((s) => s === 1) ? {} : { scale: n.scale }) }));
  return `${header({ defaultPrim: 'World', metersPerUnit: 1, upAxis: 'Y' })}
class "QuadAsset"
{
    def Mesh "${GENERATOR_MESH}"
    {
${indent(meshFields(points, triangles), '        ')}
    }
}

def Xform "World"
{
${placed.map((p) => indent(p, '    ')).join('\n\n')}
}
`;
}

export const SIDES_RATE = 24;
export const SIDES_CLIP = 'Armature_001';
export const SIDES_JOINTS = ['side_a', 'side_b'] as const;
const SIDES_AT: readonly V3[] = [[-1, 0, 0], [1, 0, 0]];
const SIDES_HALF = 0.25;
const SIDES_FRAMES = [1, 5] as const;
const QUARTER_TURN_Z: Quat = [0.70710677, 0, 0, 0.70710677];
const SIDES_ROTATIONS: Record<number, readonly Quat[]> = { 1: [[1, 0, 0, 0], [1, 0, 0, 0]], 5: [QUARTER_TURN_Z, QUARTER_TURN_Z] };
const SIDES_SCALES: Record<number, readonly V3[]> = { 1: [[1, 1, 1], [1, 1, 1]], 5: [[0.5, 0.5, 0.5], [2, 2, 2]] };
export const sidePath = (j: number): string => `/${SIDES_CLIP}/${SIDES_JOINTS[j]}`;
export function sideCorners(j: number): V3[] {
  const [x, y, z] = SIDES_AT[j]!;
  const h = SIDES_HALF;
  return [[x - h, y, z - h], [x + h, y, z - h], [x + h, y, z + h], [x - h, y, z + h]];
}
export function sidesUsda(): string {
  const joints = `[${SIDES_JOINTS.map((j) => `"${j}"`).join(', ')}]`;
  const sample = (values: Record<number, readonly (readonly number[])[]>): string => SIDES_FRAMES.map((f) => `                ${f}: ${tuples(values[f]!)},`).join('\n');
  const side = (j: number): string => `def Mesh "${SIDES_JOINTS[j]}" (
    prepend apiSchemas = ["SkelBindingAPI"]
)
{
${indent(meshFields(sideCorners(j), [[0, 1, 2, 3]]), '    ')}
    int[] primvars:skel:jointIndices = [${sideCorners(j).map(() => j).join(', ')}] (
        elementSize = 1
        interpolation = "vertex"
    )
    float[] primvars:skel:jointWeights = [${sideCorners(j).map(() => 1).join(', ')}] (
        elementSize = 1
        interpolation = "vertex"
    )
    matrix4d primvars:skel:geomBindTransform = ${matrix([0, 0, 0])}
    rel skel:skeleton = </${SIDES_CLIP}/Skel>
}`;
  return `${header({ defaultPrim: SIDES_CLIP, metersPerUnit: 1, upAxis: 'Z', timeCodesPerSecond: SIDES_RATE, startTimeCode: SIDES_FRAMES[0], endTimeCode: SIDES_FRAMES[1] })}
def SkelRoot "${SIDES_CLIP}" (
    prepend apiSchemas = ["SkelBindingAPI"]
)
{
    def Skeleton "Skel" (
        prepend apiSchemas = ["SkelBindingAPI"]
    )
    {
        uniform token[] joints = ${joints}
        uniform matrix4d[] bindTransforms = [${SIDES_AT.map(matrix).join(', ')}]
        uniform matrix4d[] restTransforms = [${SIDES_AT.map(matrix).join(', ')}]
        rel skel:animationSource = </${SIDES_CLIP}/Skel/ArmatureAction_001>

        def SkelAnimation "ArmatureAction_001"
        {
            uniform token[] joints = ${joints}
            float3[] translations = ${tuples(SIDES_AT)}
            quatf[] rotations.timeSamples = {
${sample(SIDES_ROTATIONS)}
            }
            half3[] scales.timeSamples = {
${sample(SIDES_SCALES)}
            }
        }
    }

${[0, 1].map((j) => indent(side(j), '    ')).join('\n\n')}
}
`;
}

export const XFORM_RATE = 24;
export const XFORM_CLIP = 'usd_anim_test';
export const XFORM_PATH = `/${XFORM_CLIP}/cube_anim_xform`;
export const XFORM_CHILD_PATH = `${XFORM_PATH}/cube_anim_child_mesh`;
const XFORM_TRANSLATE: Record<number, V3> = { 1: [0, -2, 0], 5: [3, -2, 0] };
const XFORM_CHILD_TRANSLATE: V3 = [0, 0, 1];
const XFORM_CHILD_ROTATE: Record<number, V3> = { 1: [0, 0, 0], 5: [0, 90, 0] };
export function xformAnimationUsda(): string {
  const frames = Object.keys(XFORM_TRANSLATE).map(Number);
  const samples = (values: Record<number, V3>): string => frames.map((f) => `            ${f}: ${tuple(values[f]!)},`).join('\n');
  return `${header({ defaultPrim: XFORM_CLIP, metersPerUnit: 1, upAxis: 'Z', timeCodesPerSecond: XFORM_RATE, startTimeCode: frames[0]!, endTimeCode: frames[frames.length - 1]! })}
def Xform "${XFORM_CLIP}"
{
    def Xform "cube_anim_xform"
    {
        double3 xformOp:translate.timeSamples = {
${samples(XFORM_TRANSLATE)}
        }
        uniform token[] xformOpOrder = ["xformOp:translate"]

        def Mesh "cube_anim_child_mesh"
        {
            double3 xformOp:translate = ${tuple(XFORM_CHILD_TRANSLATE)}
            float3 xformOp:rotateXYZ.timeSamples = {
${indent(samples(XFORM_CHILD_ROTATE), '    ')}
            }
            uniform token[] xformOpOrder = ["xformOp:translate", "xformOp:rotateXYZ"]
${indent(meshFields(boxCorners([-0.5, -0.5, -0.5], [0.5, 0.5, 0.5]), BOX_FACES), '            ')}
        }
    }
}
`;
}
