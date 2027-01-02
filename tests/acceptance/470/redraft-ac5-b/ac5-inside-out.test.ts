import { describe, expect, it } from 'vitest';
import { FLIPPED } from './cad.ts';
import { AC5, TIMEOUT, hub, installStub, proof, tessellate } from './helpers.ts';

const CLEAN = 'occt@8.0.1';
const INSIDE_OUT = 'inside-out@1.0.0';
const FACE_ID = new RegExp(`(?<![\\w.:])0:${FLIPPED}(?![\\w.:])`);

describe(`${AC5} A stub tool whose output turns one face inside out fails the job on flipped_faces, naming the face`, () => {
  it(`${AC5} the planted twin: the same cube with every face's normals outward is done`, async () => {
    const w = await hub();
    await installStub(w, CLEAN);
    const reply = await tessellate(w, CLEAN);
    proof('clean.json', reply.value);
    expect(reply.value.status, `the clean cube's job is done: ${reply.text.slice(0, 1500)}`).toBe('done');
  }, TIMEOUT);

  it(`${AC5} a stub whose cube has triangle ${FLIPPED}'s normals against its winding fails on flipped_faces naming face 0:${FLIPPED}, with no outputs`, async () => {
    const w = await hub();
    await installStub(w, INSIDE_OUT, FLIPPED);
    const reply = await tessellate(w, INSIDE_OUT);
    proof('inside-out.json', reply.value);
    const reason = String(reply.value.reason ?? reply.text);
    expect(reply.value.status, `the inside-out cube's job fails: ${reply.text.slice(0, 1500)}`).toBe('failed');
    expect(reason, 'the failure names the defect flipped_faces').toContain('flipped_faces');
    expect(reason, `the failure names the flipped face by geometry.shading's ID 0:${FLIPPED}`).toMatch(FACE_ID);
    expect(reply.value.outputs, 'a failed job names no outputs').toBeUndefined();
  }, TIMEOUT);
});
