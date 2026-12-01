import { after, test } from 'node:test';
import {
  Gltf, TEST_MS, asImported, bounds, f32Bits, f32Bytes, glbJson, holds, imported, indexBytes, judgeFails, judgePasses, nodesOf, none, refusedNamingProblems,
  tidy, trianglesOf, viewBytes,
} from './helpers.mjs';

const AC3 = 'AC3 #1994.858fa8cd';

after(tidy);

const COUNT = 100;
const BASE = Array.from({ length: COUNT }, (_, at) => [0.37 * at - 7.3, 3.1 * Math.sin(at), 1 / (at + 3)].map(Math.fround));
const SPARSE = new Map([[3, [101.25, -0.1, 0.3]], [50, [-202.5, 1 / 3, 2.7]], [99, [303.75, 5.55, -0.001]]].map(([at, row]) => [at, row.map(Math.fround)]));
const ZERO = [0, 0, 0];
const TRIANGLES = [3, 50, 99, ...Array.from({ length: 99 }, (_, at) => at)];
const POSITION = 2;

const rowsWith = (under, replaced = SPARSE) => under.map((row, at) => replaced.get(at) ?? row);

function sparseGlb({ view, at = [...SPARSE.keys()] }) {
  const file = new Gltf();
  const normal = file.floats(BASE.map(() => [0, 0, 1]));
  const indices = file.indices(TRIANGLES);
  const sparse = { count: at.length, indices: { bufferView: file.view(indexBytes(at)), componentType: 5123 }, values: { bufferView: file.view(f32Bytes([...SPARSE.values()].flat())) } };
  const under = view ? BASE : BASE.map(() => ZERO);
  const held = view ? { bufferView: file.view(f32Bytes(BASE.flat())) } : {};
  const position = file.accessor({ ...held, componentType: 5126, count: COUNT, type: 'VEC3', ...bounds(rowsWith(under)), sparse });
  return file.glb({ meshes: [{ primitives: [{ attributes: { POSITION: position, NORMAL: normal }, indices }] }], nodes: [{ mesh: 0 }], scenes: [{ nodes: [0] }] });
}

function saysItsCriterion(glb, view, at) {
  const { accessors, meshes } = glbJson(glb);
  const position = accessors[meshes[0].primitives[0].attributes.POSITION];
  holds(meshes[0].primitives[0].attributes.POSITION === POSITION && position.count === COUNT, 'the POSITION accessor is accessor 2 and holds 100 vertices');
  holds((position.bufferView !== undefined) === view, view ? 'the POSITION accessor has a buffer view' : 'the POSITION accessor has no buffer view');
  holds(position.sparse?.count === 3 && viewBytes(glb, position.sparse.indices.bufferView).equals(indexBytes(at)), `its sparse block replaces vertices ${at.join(', ')}`);
}

const same = (got, bits, wanted) => wanted.every((value, at) => bits?.[at] === f32Bits(value) || (value === 0 && got?.[at] === 0));

function vertexProblems(got, under, who) {
  const { nodes, problems } = nodesOf(got, who);
  if (!nodes) return problems;
  const primitives = nodes.filter((node) => node.index === 0).flatMap((node) => node.primitives);
  if (primitives.length !== 1) return [`${who} imports ${primitives.length} primitives for node 0, not its one`];
  const [{ positions, f32_bits: bits }] = primitives;
  if (positions.length !== COUNT) return [`${who} imports ${positions.length} vertices, not 100`];
  if (trianglesOf({ primitives }).length === 0) problems.push(`${who} imports no triangle`);
  const kept = under === BASE ? 'its buffer view\'s value, bit for bit in f32,' : 'zero';
  rowsWith(under).forEach((wanted, at) => {
    if (same(positions[at], bits[at], wanted)) return;
    const left = SPARSE.has(at) && same(positions[at], bits[at], under[at]) ? `, ${under === BASE ? 'its base value' : 'zero'}` : '';
    problems.push(`${who}: vertex ${at} is [${positions[at].join(', ')}]${left}, not ${SPARSE.has(at) ? 'its sparse value' : kept} [${wanted.join(', ')}]`);
  });
  return problems;
}

const planted = (rows) => asImported([[{ positions: rows, indices: TRIANGLES }]]);

test(`${AC3} a .glb whose POSITION accessor holds 100 vertices in a buffer view and a sparse block that replaces vertices 3, 50 and 99 imports those three at the sparse values and the other 97 unchanged, bit for bit in f32`, { timeout: TEST_MS }, () => {
  const glb = sparseGlb({ view: true });
  saysItsCriterion(glb, true, [3, 50, 99]);

  const who = 'the accessor in a buffer view with a sparse block';
  judgePasses(vertexProblems(planted(rowsWith(BASE)), BASE, who), 'an import that reads the sparse block over the buffer view');
  judgeFails(vertexProblems(planted(BASE), BASE, who), '], its base value, not its sparse value [', 'an import that ignores the sparse block');
  judgeFails(vertexProblems(planted(rowsWith(BASE).map((row, at) => (at === 7 ? row.map((value) => value * (1 + 2 ** -23)) : row))), BASE, who), 'vertex 7 is', 'an import that moves a vertex of the other 97 by one bit');
  judgeFails(vertexProblems({ imported: { nodes: [] } }, BASE, who), 'imports 0 primitives', 'a reader that answers nothing');

  none(vertexProblems(imported(glb, 'sparse-over-view'), BASE, who), who);
});

test(`${AC3} the same accessor with no buffer view imports 97 zeros and the three values`, { timeout: TEST_MS }, () => {
  const glb = sparseGlb({ view: false });
  saysItsCriterion(glb, false, [3, 50, 99]);

  const who = 'the accessor with no buffer view and a sparse block';
  const zeros = BASE.map(() => ZERO);
  judgePasses(vertexProblems(planted(rowsWith(zeros)), zeros, who), 'an import that reads the accessor as zeros under its sparse block');
  judgeFails(vertexProblems({ refused: '"params/sha256: an accessor with no buffer view"' }, zeros, who), 'is refused', 'an import that refuses an accessor with no buffer view');
  judgeFails(vertexProblems(planted(zeros), zeros, who), 'vertex 50 is [0, 0, 0], zero, not its sparse value', 'an import that reads zeros and ignores the sparse block');

  none(vertexProblems(imported(glb, 'sparse-no-view'), zeros, who), who);
});

test(`${AC3} a sparse index of 100 is refused, naming the accessor`, { timeout: TEST_MS }, () => {
  const glb = sparseGlb({ view: true, at: [3, 50, 100] });
  saysItsCriterion(glb, true, [3, 50, 100]);

  const who = 'the accessor whose sparse block names vertex 100 of its 100';
  const judged = (got) => refusedNamingProblems(got, 'accessor', POSITION, who);
  judgePasses(judged({ refused: '"params/sha256: a sparse index of 100 past its 100 rows, in accessor 2"' }), 'a refusal that names accessor 2');
  judgeFails(judged(planted(BASE)), 'is not refused', 'an import that admits the file');
  judgeFails(judged({ refused: '"params/sha256: a sparse index past its rows"' }), 'without naming accessor 2', 'a refusal that names no accessor');
  judgeFails(judged({ refused: '"params/sha256: a sparse index of 100, in accessor 1"' }), 'without naming accessor 2', 'a refusal that names another accessor');

  none(judged(imported(glb, 'sparse-index-100')), who);
});
