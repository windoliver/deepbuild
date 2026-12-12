import { beforeAll, expect, it } from 'vitest';
import { accessor, nodeAt, nodes, validatorErrors, worldMatrix } from '../517/scene/gltf.ts';
import {
  AC, TIMEOUT, frontTriangles, importedStage, inZUpFrame, must, nodeTriangles, openWorld, plantRejected, sameAt5, show, translationOf, trianglesDiffer, trsMatrix, upstreamFile,
  type Glb, type Line, type Pin, type World,
} from './helpers.ts';
import { GENERATOR_MESH, generatorInstancingUsda, generatorNodePath, nestedInstancingUsda, type GeneratorNode, type V3 } from './stages.ts';

const SUITE = { repo: 'blender/blender', commit: '0a185570987c77ae54d4f77fa7888f08609e2b96' };
const SHAPES: Pin = { ...SUITE, path: 'tests/files/usd/usd_shapes_test.usda', sha256: '31672121f638ec877caf8de26ea96ac853c4c27c8d9a02f2b040498688cf7f7a', size: 6238 };
const SHAPES_ROOT_SCALE = 0.01;
const SHAPES_XFORMS: Record<string, V3> = {
  '/root': [0, 0, 0], '/root/Pill': [0, 0, 0], '/root/Pill_1': [0, 2, 0], '/root/PillColor': [-2, 0, 0], '/root/Hat': [2, 0, 0], '/root/Box': [4, 0, 0],
  '/root/BoxUniformColor': [4, 2, 0], '/root/Tube': [6, 0, 0], '/root/Tube_1': [6, 2, 0], '/root/Ball': [8, 0, 0], '/root/Ground': [10, 0, 0],
};
const NATIVE_REAL_MESHES = 1;
const NATIVE_INSTANCES = 6;

const GENERATOR = { repo: 'KhronosGroup/glTF-Asset-Generator', commit: '3d99767e9a67fbfe109f0d298c1e8d909bcac9db' };
const FOLDER = 'Output/Positive/Instancing';
const MODELS = [
  {
    name: 'Instancing_06',
    gltf: { ...GENERATOR, path: `${FOLDER}/Instancing_06.gltf`, sha256: '98c7f227dd89e1baf40a62ed901d764937564f97ffcad9a0eb5c00e11449d82b', size: 1843 },
    bin: { ...GENERATOR, path: `${FOLDER}/Instancing_06.bin`, sha256: '37c1f25c8a88e178c7c73cae6a95bfefe364fc41dd2502e8db6a107f8422fdb3', size: 104 },
    report: { ...GENERATOR, path: `${FOLDER}/ValidatorResults/Instancing_06.json`, sha256: '9ab37c4e68ff7f567a22a602f64a25019dced4859efff7f3e6a3c1821ae23e71', size: 1461 },
  },
  {
    name: 'Instancing_07',
    gltf: { ...GENERATOR, path: `${FOLDER}/Instancing_07.gltf`, sha256: 'e27b981f19ee5e84f014d1e28dfd6d5a9629a785613151570185fcbcc8c63880', size: 1908 },
    bin: { ...GENERATOR, path: `${FOLDER}/Instancing_07.bin`, sha256: '37c1f25c8a88e178c7c73cae6a95bfefe364fc41dd2502e8db6a107f8422fdb3', size: 104 },
    report: { ...GENERATOR, path: `${FOLDER}/ValidatorResults/Instancing_07.json`, sha256: '2d2c678f7e7df1acead69c9d545f8a7ed0941dcd3adda1c4009497708be1d08d', size: 1461 },
  },
] as const;
const DRAWN_NEAR = 1e-6;

let w: World | string;
beforeAll(async () => { w = await openWorld(); }, TIMEOUT);

function shapesFailures(g: Glb): string[] {
  return Object.entries(SHAPES_XFORMS).flatMap(([path, at]) => {
    const index = nodeAt(g, path);
    if (typeof index === 'string') return [index];
    const got = translationOf(inZUpFrame(worldMatrix(g, index)));
    const want = at.map((v) => v * SHAPES_ROOT_SCALE);
    return sameAt5(got, want) ? [] : [`${path} stands at ${show(got)} m in the file's Z-up axes, where upstream's root scale of ${SHAPES_ROOT_SCALE} puts it at ${show(want)}`];
  });
}

function nativeInstancingFailures(g: Glb): string[] {
  const meshes = (Array.isArray(g.json['meshes']) ? g.json['meshes'] : []) as Line[];
  const drawing = nodes(g).filter((n) => n['mesh'] !== undefined);
  const failures: string[] = [];
  if (meshes.length !== NATIVE_REAL_MESHES) failures.push(`the .glb holds ${meshes.length} meshes, where upstream expects ${NATIVE_REAL_MESHES} real mesh`);
  if (drawing.length !== NATIVE_INSTANCES) failures.push(`${drawing.length} nodes draw a mesh, where upstream expects ${NATIVE_INSTANCES} instances: ${show(drawing.map((n) => n['extras']?.['path']))}`);
  return failures;
}

interface Upstream { name: string; nodes: GeneratorNode[]; meshOf: number[]; drawn: ReturnType<typeof frontTriangles>[]; points: number[][]; indices: number[]; numErrors: number }
async function upstreamModel(m: (typeof MODELS)[number]): Promise<Upstream> {
  const json = JSON.parse((await upstreamFile(m.gltf)).toString('utf8')) as Line;
  const g: Glb = { json, bin: await upstreamFile(m.bin) };
  const report = JSON.parse((await upstreamFile(m.report)).toString('utf8')) as Line;
  const primitive = (json['meshes'] as Line[])[0]!['primitives'][0] as Line;
  const points = accessor(g, Number(primitive['attributes']['POSITION']));
  const indices = accessor(g, Number(primitive['indices'])).map((v) => v[0]!);
  const placedNodes = (json['nodes'] as Line[]).filter((n) => n['mesh'] !== undefined);
  return {
    name: m.name,
    nodes: placedNodes.map((n) => ({ translation: n['translation'] ?? [0, 0, 0], scale: n['scale'] ?? [1, 1, 1] })),
    meshOf: placedNodes.map((n) => Number(n['mesh'])),
    drawn: placedNodes.map((n) => frontTriangles(trsMatrix(n['translation'], n['rotation'], n['scale']), points, indices)),
    points,
    indices,
    numErrors: Number(report['issues']['numErrors']),
  };
}
function generatorFailures(g: Glb, u: Upstream): string[] {
  const failures: string[] = [];
  const meshOf: unknown[] = [];
  u.nodes.forEach((_, i) => {
    const index = nodeAt(g, generatorNodePath(i));
    if (typeof index === 'string') { failures.push(index); return; }
    meshOf.push(nodes(g)[index]!['mesh']);
    const differ = trianglesDiffer(nodeTriangles(g, index), u.drawn[i]!, DRAWN_NEAR);
    if (differ) failures.push(`${u.name} node ${i} (${generatorNodePath(i)}): ${differ}`);
  });
  const shared = (ids: readonly unknown[]): boolean[] => ids.map((id) => id === ids[0]);
  if (show(shared(meshOf)) !== show(shared(u.meshOf))) failures.push(`${u.name}'s nodes use meshes ${show(u.meshOf)} upstream, ours ${show(meshOf)}: the two ${GENERATOR_MESH} nodes don't share one mesh as upstream's do`);
  return failures;
}

it(`${AC[1]} the upstream 3D suite's unit-scale case: usd_shapes_test.usda, at 0.01 metres per unit with Z up, imports with every Xform at its file position × 0.01, the whole stage scaled by 0.01 as upstream expects of its root`, async () => {
  const bytes = await upstreamFile(SHAPES);
  const world = must(w, 'a hub with the import kind\'s scene tool');
  const { glb } = await importedStage(world, 'usd_shapes_test.usda', bytes);
  const failures = shapesFailures(glb);
  console.log(`${AC[1]} usd_shapes_test.usda: ${failures.length} of ${Object.keys(SHAPES_XFORMS).length} Xforms off upstream's scale`);
  expect(failures, 'every Xform of usd_shapes_test.usda stands at its file position × 0.01, in metres').toEqual([]);
}, TIMEOUT);

it(`${AC[1]} the upstream 3D suite's native-instancing case, re-expressed as a stage of 6 nested instances of one prototype mesh, imports as 1 real mesh drawn by 6 instance nodes; a planted copies-mesh-per-instance importer is rejected, naming the 6 nodes`, async () => {
  const world = must(w, 'a hub with the import kind\'s scene tool');
  const { glb } = await importedStage(world, 'nested-instancing.usda', nestedInstancingUsda());
  const failures = nativeInstancingFailures(glb);
  failures.push(...(await plantRejected('copies-mesh-per-instance', 'nested-instancing.usda', nestedInstancingUsda(), new RegExp(`\\b${NATIVE_INSTANCES}\\b`), nativeInstancingFailures)));
  expect(failures, 'one real mesh with 6 instances, and the planted importer rejected').toEqual([]);
}, TIMEOUT);

it(`${AC[1]} the upstream asset generator's Instancing_06 and Instancing_07, two nodes using one mesh at different translations and with a mirrored scale, imported from a stage of their own values: a .glb with upstream's validator error count whose two nodes share one mesh and draw upstream's triangles front-facing where upstream's do; a planted copies-mesh-per-instance importer is rejected, naming the 2 nodes`, async () => {
  const models = await Promise.all(MODELS.map(upstreamModel));
  const world = must(w, 'a hub with the import kind\'s scene tool');
  const failures: string[] = [];
  for (const u of models) {
    const stage = generatorInstancingUsda(u.points, u.indices, u.nodes);
    const { bytes, glb } = await importedStage(world, `${u.name}.usda`, stage);
    const errors = await validatorErrors(bytes);
    if (errors.length !== u.numErrors) failures.push(`${u.name}: the validator finds ${errors.length} errors in our .glb, upstream's report ${u.numErrors}: ${show(errors)}`);
    failures.push(...generatorFailures(glb, u));
    failures.push(...(await plantRejected('copies-mesh-per-instance', `${u.name}.usda`, stage, new RegExp(`\\b${u.nodes.length}\\b`), (planted) => generatorFailures(planted, u))));
  }
  expect(failures, 'Instancing_06 and Instancing_07 through our scene import').toEqual([]);
}, TIMEOUT);
