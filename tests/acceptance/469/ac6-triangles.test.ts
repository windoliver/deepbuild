import { describe, expect, it } from 'vitest';
import { SERVO } from './cad.ts';
import { AC, OCCT, TIMEOUT, failedOn, hubOf, installStub, ok, proof, runJob, stored } from './helpers.ts';

const PARAMS = { from: 'step', max_triangles: 120 };

describe(`${AC[6]} Past max_triangles the job fails naming the body, with a larger error as its fix`, () => {
  it(`${AC[6]} the servo of 144 triangles, its case 108 of them, fails tessellate.mesh at max_triangles 120, naming the case and a larger error, and keeps nothing`, async () => {
    const w = await hubOf('main');
    const stub = await installStub(w, { tool: OCCT, models: [SERVO] });
    const r = await runJob(w, OCCT, SERVO, PARAMS);
    proof('ac6-triangles.json', r.outcome.value);
    ok(failedOn(r, 'tessellate.mesh', /\bcase\b/, 'the servo at max_triangles 120'), 'the job fails tessellate.mesh naming the case');
    expect(String(r.outcome.value.reason), 'the fix is a larger error').toMatch(/\berror\b/i);
    expect(stored(w, stub.answers[SERVO.file]!.hashes.mesh!), 'the mesh isn\'t in the evidence store').toBeNull();
  }, TIMEOUT);

  it(`${AC[6]} the planted triangles-lie@1.0.0, whose report counts 12 triangles a body, still fails tessellate.mesh naming the case, since the check counts the mesh`, async () => {
    const w = await hubOf('main');
    await installStub(w, { tool: 'triangles-lie@1.0.0', models: [SERVO], twist: { reportTriangles: 12 } });
    const r = await runJob(w, 'triangles-lie@1.0.0', SERVO, PARAMS);
    proof('ac6-planted.json', r.outcome.value);
    ok(failedOn(r, 'tessellate.mesh', /\bcase\b/, 'the servo through triangles-lie@1.0.0 at max_triangles 120'), 'the job fails tessellate.mesh naming the case');
  }, TIMEOUT);
});
