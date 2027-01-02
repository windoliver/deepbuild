import { describe, expect, it } from 'vitest';
import { SERVO, featureOf } from './cad.ts';
import { AC, TIMEOUT, failedNaming, hubOf, installStub, ok, proof, runJob, storedNone } from './helpers.ts';

const FACE = 4;

describe(`${AC[3]} A B-rep with one face the tool can't tessellate fails the job naming the body and the face, and no mesh asset is written`, () => {
  it(`${AC[3]} the servo whose case face ${featureOf(FACE)} the tool reports failed fails the job naming case and ${featureOf(FACE)}, with nothing in the evidence store`, async () => {
    const w = await hubOf('main');
    const stub = await installStub(w, { tool: 'face-fails@1.0.0', models: [SERVO], twist: { failedFace: ['case', FACE] } });
    const r = await runJob(w, 'face-fails@1.0.0', SERVO);
    proof('ac3-failed-face.json', r.outcome.value);
    ok(failedNaming(r, [/\bcase\b/, new RegExp(`\\b${featureOf(FACE)}\\b`)], 'the servo with a failed face'), 'the job fails naming the body and the face');
    expect(storedNone(w, stub.answers[SERVO.file]!.hashes, ['mesh', 'report', 'look']), 'no output of the failed job is stored').toEqual([]);
  }, TIMEOUT);

  it(`${AC[3]} the planted face-hidden@1.0.0, which leaves the face out of the mesh and reports every face tessellated, still fails naming case, with no mesh stored`, async () => {
    const w = await hubOf('main');
    const stub = await installStub(w, { tool: 'face-hidden@1.0.0', models: [SERVO], twist: { drop: ['case', [FACE]] } });
    const r = await runJob(w, 'face-hidden@1.0.0', SERVO);
    proof('ac3-planted.json', r.outcome.value);
    ok(failedNaming(r, [/\bcase\b/], 'the servo with a face left out and reported whole'), 'the job fails naming the body');
    expect(storedNone(w, stub.answers[SERVO.file]!.hashes, ['mesh']), 'the partial mesh is not stored').toEqual([]);
  }, TIMEOUT);
});
