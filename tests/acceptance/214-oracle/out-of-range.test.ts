// The six indices, the vertex count and the reported findings below are test data of the glTF Validator at commit
// 602c54043ba66856b2e68c40fdf2bced975cdb8a (test/base/data/mesh_data/index_buffer_oob.gltf, its .bin and its
// .report.json; test/base/data/accessor_data/invalid_elements_float.gltf.report.json).
// Copyright The Khronos Group Inc. Licensed under the Apache License, Version 2.0.
import { describe, expect, it } from 'vitest';
import {
  AC, CHECKED, ORACLE, PROBE, agentDoc, assembled, docId, evalCall, none, oracle, oracleItems, presentedFailures, quietRangeFailures, rangeIssueFailures, runShow,
  showCall, storedIn, strayRangeFailures, useBins, useOut, type JsonObject, type WantedIssue,
} from './helpers.ts';

const ID = AC[2];
const bin = useBins(['deep-show']);
const out = useOut();
const INDEX_BUFFER_OOB = { indices: [0, 1, 2, 1, 3, 5], vertices: 4, reported: { code: 'ACCESSOR_INDEX_OOB', element: 5, value: 5, greatest: 3 } } as const;
const INVALID_ELEMENTS_FLOAT = { code: 'ACCESSOR_INVALID_FLOAT', reported: ['-Infinity', 'NaN', 'Infinity'] } as const;
const FLOATS = INVALID_ELEMENTS_FLOAT.reported.map(Number);
const WANTED: WantedIssue[] = [
  { item: PROBE, chunk: 0, step: ORACLE.faultStep, value: INDEX_BUFFER_OOB.reported.value, index: INDEX_BUFFER_OOB.reported.element },
  ...FLOATS.map((_, k): WantedIssue => ({ item: PROBE, chunk: k + 1, step: ORACLE.faultStep, value: 'not finite' })),
];
const judged = (issues: JsonObject[]): string[] =>
  [...WANTED.flatMap((w) => rangeIssueFailures(issues, w, `step ${ORACLE.faultStep}`)), ...strayRangeFailures(issues, PROBE, [ORACLE.soundChunk], `step ${ORACLE.faultStep}`)];
const asOurs = (w: WantedIssue): JsonObject =>
  ({ code: 'mesh.out_of_range', item: w.item, chunk: w.chunk, index: w.index ?? 0, value: w.value === 'not finite' ? null : w.value, step: w.step });

describe(`${ID} the glTF Validator's out-of-bounds index and invalid float test files, run on a mesh from logic`, () => {
  it(`${ID} an index past the vertex count is named by its element and its value, as ACCESSOR_INDEX_OOB names it, and a -Infinity, a NaN and an Infinity each raise mesh.out_of_range for their chunk, as ACCESSOR_INVALID_FLOAT reports each, while a chunk in range raises nothing`, () => {
    const { indices, vertices, reported } = INDEX_BUFFER_OOB;
    expect([indices[reported.element], reported.greatest, indices.length, vertices], 'upstream\'s element 5 holds 5, past the greatest index its 4 vertices give, 3').toEqual([reported.value, vertices - 1, ORACLE.maxIndices, ORACLE.maxVertices]);
    expect(FLOATS.map(Number.isFinite), 'upstream\'s three floats are -Infinity, NaN and Infinity').toEqual([false, false, false]);
    expect(judged(WANTED.map(asOurs)), 'the judge passes the four issues upstream\'s reports stand for').toEqual([]);
    expect(judged(WANTED.slice(1).map(asOurs)).length, 'the judge fails a run that leaves the index out').toBeGreaterThan(0);
    expect(judged(WANTED.map(asOurs).map((i) => ({ ...i, index: 4 }))).length, 'the judge fails an index named by another element').toBeGreaterThan(0);
    expect(judged(WANTED.map(asOurs).map((i) => ({ ...i, value: 3 }))).length, 'the judge fails a value clamped into range').toBeGreaterThan(0);
    expect(judged([...WANTED.map(asOurs), { ...asOurs(WANTED[0]!), chunk: ORACLE.soundChunk }]).length, 'the judge fails an issue on the chunk in range').toBeGreaterThan(0);

    const program = assembled(oracle(indices, FLOATS));
    const dir = out();
    const doc = docId(61);
    const document = agentDoc('Validator files', [320, 80], oracleItems(program.sha), { prober: storedIn(dir, program) });
    const [shown, before, at] = runShow(bin('deep-show'), {
      evidence: dir, docs: [doc], calls: [showCall(doc, document), evalCall(doc, ORACLE.faultStep - 1), evalCall(doc, ORACLE.faultStep)],
    }, 'the validator\'s files on a mesh from logic');
    none(presentedFailures(shown!, 'the mesh of five chunks'), 'the mesh is presented');
    none(quietRangeFailures(before!['issues'], PROBE, `step ${ORACLE.faultStep - 1}`), 'no chunk is out of range before the files\' values are written');
    const issues = Array.isArray(at!['issues']) ? at!['issues'].filter((i): i is JsonObject => typeof i === 'object' && i !== null && !Array.isArray(i)) : [];
    none(judged(issues), 'mesh.out_of_range names chunk 0 with element 5 and value 5, chunks 1 to 3 each with a value that is not finite, and never chunk 4');
  }, CHECKED);
});
