import { describe, expect, it } from 'vitest';
import { HOLE_WALLS, PLATE, PLATE_AND_SHEET, SIDE_PLUS_X } from './cad.ts';
import { AC, TIMEOUT, failedNaming, hubOf, installStub, ok, proof, runJob, statusOf, storedNone } from './helpers.ts';

const EDGE = /\bedge\b|#e\d+|\be\d+\b/i;

describe(`${AC[11]} A stub tool that drops one hole's wall, or leaves a 0.5 mm gap on a seam, fails the job, naming the body and an edge, since a solid body must give a closed mesh, while the clean output passes; a sheet body's boundary edges aren't counted`, () => {
  it(`${AC[11]} hole-open@1.0.0 drops the plate's hole wall; the job fails naming plate and an edge, with no mesh stored`, async () => {
    const w = await hubOf('main');
    const stub = await installStub(w, { tool: 'hole-open@1.0.0', models: [PLATE], twist: { drop: ['plate', HOLE_WALLS] } });
    const r = await runJob(w, 'hole-open@1.0.0', PLATE);
    proof('ac11-hole.json', r.outcome.value);
    ok(failedNaming(r, [/\bplate\b/, EDGE], 'the plate without its hole wall'), 'the job fails naming the body and an edge');
    expect(storedNone(w, stub.answers[PLATE.file]!.hashes, ['mesh'])).toEqual([]);
  }, TIMEOUT);

  it(`${AC[11]} seam-gap@1.0.0 lowers the top edge of the plate's +x side 0.5 mm within its own plane; the job fails naming plate and an edge`, async () => {
    const w = await hubOf('main');
    const stub = await installStub(w, { tool: 'seam-gap@1.0.0', models: [PLATE], twist: { gap: ['plate', SIDE_PLUS_X, 5, [0, 0, -0.5]] } });
    const r = await runJob(w, 'seam-gap@1.0.0', PLATE);
    proof('ac11-gap.json', r.outcome.value);
    ok(failedNaming(r, [/\bplate\b/, EDGE], 'the plate with a 0.5 mm gap on a seam'), 'the job fails naming the body and an edge');
    expect(storedNone(w, stub.answers[PLATE.file]!.hashes, ['mesh'])).toEqual([]);
  }, TIMEOUT);

  it(`${AC[11]} the clean plate, alone and beside an open sheet body, is done: the sheet's boundary edges aren't counted`, async () => {
    const w = await hubOf('main');
    await installStub(w, { tool: 'closed@1.0.0', models: [PLATE, PLATE_AND_SHEET] });
    for (const m of [PLATE, PLATE_AND_SHEET]) {
      const r = await runJob(w, 'closed@1.0.0', m);
      proof(`ac11-clean-${m.file}.json`, r.outcome.value);
      expect(statusOf(r.outcome), `${m.file}: ${r.outcome.text.slice(0, 1200)}`).toBe('done');
    }
  }, TIMEOUT);
});
