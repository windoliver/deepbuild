import { describe, expect, it } from 'vitest';
import { BLOCK, INSIDE_OUT_TRIANGLE } from './cad.ts';
import { AC5, brief, hub, installStub, proof, reasonOf, runJob, statusOf, stored, TIMEOUT } from './helpers.ts';

const SHADING_CHECK = /^(tessellate|geometry)\.shading$/;
const FACE_ID = new RegExp(`(^|[^\\d:])0:${INSIDE_OUT_TRIANGLE}(?![\\d:])`);

describe('tessellate holds its output to geometry.shading against an input with no defect', () => {
  it(`${AC5} a stub tool whose block mesh has one face with its corner normals against its vector area fails on flipped_faces 0 → 1, naming that face 0:${INSIDE_OUT_TRIANGLE}, and keeps no mesh`, async () => {
    const w = await hub();
    const made = await installStub(w, 'inside-out@1.0.0', BLOCK, INSIDE_OUT_TRIANGLE);
    const run = await runJob(w, 'inside-out@1.0.0', BLOCK);
    proof('ac5-inside-out.json', run.outcome.value);
    expect(statusOf(run.outcome), `the job fails: ${brief(run)}`).toBe('failed');
    expect(String(run.outcome.value.check), `the failing check is the shading check: ${brief(run)}`).toMatch(SHADING_CHECK);
    const reason = reasonOf(run.outcome);
    expect(reason, 'the reason names flipped_faces').toContain('flipped_faces');
    expect(reason, 'the reason counts 0 flipped faces in the input and 1 in the output').toMatch(/\b0 → 1\b/);
    expect(reason, `the reason names the inside-out face as geometry.shading's face ID 0:${INSIDE_OUT_TRIANGLE}`).toMatch(FACE_ID);
    expect(run.outcome.value.outputs, 'the failed job names no outputs').toBeUndefined();
    expect(stored(w, made.hashes.mesh!), 'the inside-out mesh is not in the evidence store').toBe(false);
  }, TIMEOUT);

  it(`${AC5} the planted twin outward@1.0.0, the same block with every corner normal along its face's vector area, is done and keeps its mesh`, async () => {
    const w = await hub();
    const made = await installStub(w, 'outward@1.0.0', BLOCK, null);
    const run = await runJob(w, 'outward@1.0.0', BLOCK);
    proof('ac5-outward.json', run.outcome.value);
    expect(statusOf(run.outcome), `the clean job is done: ${brief(run)}`).toBe('done');
    expect(run.outcome.value.outputs?.mesh?.sha256, 'the done job names the clean mesh').toBe(made.hashes.mesh);
    expect(stored(w, made.hashes.mesh!), 'the clean mesh is in the evidence store').toBe(true);
  }, TIMEOUT);
});
