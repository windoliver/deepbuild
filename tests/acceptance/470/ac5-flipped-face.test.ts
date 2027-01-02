import { describe, expect, it } from 'vitest';
import { SERVO, featureOf } from './cad.ts';
import { AC, TIMEOUT, failedNaming, hubOf, installStub, ok, proof, runJob, storedNone } from './helpers.ts';

const BOTTOM = 0;

describe(`${AC[5]} A stub tool whose output turns one face inside out fails the job on flipped_faces, naming the face, since a tessellate job's input has no mesh and so no defect`, () => {
  it(`${AC[5]} inside-out@1.0.0 turns the case's bottom face ${featureOf(BOTTOM)} inside out, which keeps the mesh closed and its volume; the job fails geometry.shading on flipped_faces naming case and ${featureOf(BOTTOM)}`, async () => {
    const w = await hubOf('main');
    const stub = await installStub(w, { tool: 'inside-out@1.0.0', models: [SERVO], twist: { flip: ['case', BOTTOM] } });
    const r = await runJob(w, 'inside-out@1.0.0', SERVO);
    proof('ac5-flipped.json', r.outcome.value);
    ok(failedNaming(r, [/flipped_faces/, /\bcase\b/, new RegExp(`\\b${featureOf(BOTTOM)}\\b`)], 'the servo with an inside-out face', /geometry\.shading/), 'the job fails geometry.shading on flipped_faces naming the face');
    expect(storedNone(w, stub.answers[SERVO.file]!.hashes, ['mesh'])).toEqual([]);
  }, TIMEOUT);
});
