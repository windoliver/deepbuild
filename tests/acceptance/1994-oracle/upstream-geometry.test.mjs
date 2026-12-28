import { after, test } from 'node:test';
import {
  Gltf, TEST_MS, asImported, asTriangleList, f32Bytes, imported, indexBytes, judgeFails, judgePasses, nodesOf, none, quadGlb, quadProblems, tidy, trianglesOf,
} from './helpers.mjs';

const AC1 = 'AC1 #1994.effb7a4f';
const AC3 = 'AC3 #1994.858fa8cd';

after(tidy);

const UINT = 5125;
const QUAD = [[0.5, -0.5, 0], [-0.5, -0.5, 0], [-0.5, 0.5, 0], [0.5, 0.5, 0]];
const MATTE = { materials: [{ pbrMetallicRoughness: { metallicFactor: 0 } }] };
const PRIMITIVE_MODE = [
  { model: 'Mesh_PrimitiveMode_04', name: 'the triangle strip without indices', mode: 5, corners: [[0.5, -0.5, 0], [0.5, 0.5, 0], [-0.5, -0.5, 0], [-0.5, 0.5, 0]] },
  { model: 'Mesh_PrimitiveMode_05', name: 'the triangle fan without indices', mode: 6, corners: [[0.5, -0.5, 0], [0.5, 0.5, 0], [-0.5, 0.5, 0], [-0.5, -0.5, 0]] },
  { model: 'Mesh_PrimitiveMode_11', name: 'the triangle strip with indices 0, 3, 1, 2', mode: 5, corners: QUAD, indices: [0, 3, 1, 2], indexType: UINT },
  { model: 'Mesh_PrimitiveMode_12', name: 'the triangle fan with indices 0, 3, 2, 1', mode: 6, corners: QUAD, indices: [0, 3, 2, 1], indexType: UINT },
].map((form) => ({ ...form, node: 0 }));

test(`${AC1} glTF Asset Generator's Mesh_PrimitiveMode models 04, 05, 11 and 12, a quad as a triangle strip and a triangle fan with and without indices, each import with 2 triangles facing +Z over the quad's four corners`, { timeout: TEST_MS }, () => {
  const judged = (answer, form) => quadProblems(answer, [form], QUAD, `the import of ${form.model}`);
  for (const form of PRIMITIVE_MODE) {
    judgePasses(judged(asImported([[asTriangleList(form)]]), form), `an import that makes ${form.model} its two triangles, winding kept`);
    judgeFails(judged(asImported([[]]), form), 'imports with 0 triangles, not 2', `an import that skips ${form.model}`);
  }
  judgeFails(judged(asImported([[asTriangleList(PRIMITIVE_MODE[0], false)]]), PRIMITIVE_MODE[0]), 'is −Z, not within 1e-6 of +Z', 'an import that converts a strip without turning every second triangle');

  none(PRIMITIVE_MODE.flatMap((form) => judged(imported(quadGlb([form], MATTE), form.model), form)), 'the strip and fan models of Mesh_PrimitiveMode');
});

const SPARE = [[0.25, -0.5, 0], [-0.25, 0.5, 0]];
const QUAD_INDICES = [1, 0, 3, 1, 3, 2];

function sparseGlb(positionsOf, indicesOf) {
  const file = new Gltf();
  const meshes = ['A', 'B'].map((name) => ({ name, primitives: [{ attributes: { POSITION: positionsOf(file, name === 'B') }, indices: indicesOf(file, name === 'B') }] }));
  return file.glb({ meshes, nodes: [{ mesh: 0, translation: [-0.6, 0, 0] }, { mesh: 1, translation: [0.6, 0, 0] }], scenes: [{ nodes: [0, 1] }] });
}

const sparseBlock = (file, at, values) => ({ count: at.length, indices: { bufferView: file.view(indexBytes(at, UINT)), componentType: UINT }, values: { bufferView: file.view(values) } });

const ACCESSOR_SPARSE = [
  {
    model: 'Accessor_Sparse_02',
    glb: () => sparseGlb(
      (file, sparse) => (sparse ? file.accessor({ bufferView: file.view(f32Bytes(QUAD.flat())), componentType: 5126, count: 4, type: 'VEC3', min: [-0.5, -0.5, 0], max: [0.5, 0.5, 0], sparse: sparseBlock(file, [0, 2], f32Bytes(SPARE.flat())) }) : file.positions(QUAD)),
      (file) => file.indices(QUAD_INDICES, UINT),
    ),
    meshes: [{ positions: QUAD, indices: QUAD_INDICES }, { positions: [SPARE[0], QUAD[1], SPARE[1], QUAD[3]], indices: QUAD_INDICES }],
    ignored: { positions: QUAD, indices: QUAD_INDICES },
  },
  {
    model: 'Accessor_Sparse_03',
    glb: () => sparseGlb(
      (file) => file.positions([...QUAD, ...SPARE]),
      (file, sparse) => (sparse ? file.accessor({ bufferView: file.view(indexBytes(QUAD_INDICES, UINT)), componentType: UINT, count: 6, type: 'SCALAR', sparse: sparseBlock(file, [1, 5], indexBytes([4, 5], UINT)) }) : file.indices(QUAD_INDICES, UINT)),
    ),
    meshes: [{ positions: [...QUAD, ...SPARE], indices: QUAD_INDICES }, { positions: [...QUAD, ...SPARE], indices: [1, 4, 3, 1, 3, 5] }],
    ignored: { positions: [...QUAD, ...SPARE], indices: QUAD_INDICES },
  },
];

const cornersOf = (triangle) => {
  const keys = triangle.map((corner) => (Array.isArray(corner) ? corner.map((value) => String(value + 0)).join(' ') : 'no vertex'));
  const first = keys.indexOf([...keys].sort()[0]);
  return [...keys.slice(first), ...keys.slice(0, first)].join(' | ');
};
const trianglesKey = (primitives) => trianglesOf({ primitives }).map(cornersOf).sort().join('\n');

function meshProblems(got, { model, meshes }) {
  const who = `the import of ${model}`;
  const { nodes, problems } = nodesOf(got, who);
  if (!nodes) return problems;
  meshes.forEach((mesh, node) => {
    const found = nodes.filter((entry) => entry.index === node).flatMap((entry) => entry.primitives);
    if (trianglesKey(found) !== trianglesKey([mesh])) problems.push(`${who}: mesh ${'AB'[node]} (node ${node}) imports the triangles\n${trianglesKey(found) || 'none'}\nnot its two\n${trianglesKey([mesh])}`);
  });
  return problems;
}

test(`${AC3} glTF Asset Generator's Accessor_Sparse models 02 and 03, a quad whose POSITION and whose indices a sparse accessor replaces two values of, import mesh B at the replaced values and mesh A as its buffer view holds it`, { timeout: TEST_MS }, () => {
  for (const model of ACCESSOR_SPARSE) {
    judgePasses(meshProblems(asImported(model.meshes.map((mesh) => [mesh])), model), `an import that reads ${model.model}'s sparse block`);
    judgeFails(meshProblems(asImported([[model.meshes[0]], [model.ignored]]), model), 'mesh B (node 1) imports the triangles', `an import that ignores ${model.model}'s sparse block`);
    judgeFails(meshProblems({ imported: { nodes: [] } }, model), 'mesh A (node 0) imports the triangles\nnone', 'a reader that answers nothing');
  }

  none(ACCESSOR_SPARSE.flatMap((model) => meshProblems(imported(model.glb(), model.model), model)), 'the POSITION and indices models of Accessor_Sparse');
});
