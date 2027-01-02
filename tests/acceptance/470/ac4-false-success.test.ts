import { describe, expect, it } from 'vitest';
import { SERVO } from './cad.ts';
import { AC, TIMEOUT, failedNaming, hubOf, installStub, ok, proof, runJob, statusOf, storedNone } from './helpers.ts';

const VOLUME = /volume/i;

describe(`${AC[4]} A stub tool that exits 0 and reports success with one body's payload missing, or with a zero-volume body, fails the job on the volume check and never passes on its exit code`, () => {
  it(`${AC[4]} payload-missing@1.0.0 exits 0 with success and no mesh for horn; the job fails the volume check naming horn and stores nothing`, async () => {
    const w = await hubOf('main');
    const stub = await installStub(w, { tool: 'payload-missing@1.0.0', models: [SERVO], twist: { missing: 'horn' } });
    const r = await runJob(w, 'payload-missing@1.0.0', SERVO);
    proof('ac4-missing.json', r.outcome.value);
    ok(failedNaming(r, [/\bhorn\b/, VOLUME], 'the servo without the horn payload'), 'the job fails the volume check naming horn');
    expect(storedNone(w, stub.answers[SERVO.file]!.hashes, ['mesh', 'report', 'look'])).toEqual([]);
  }, TIMEOUT);

  it(`${AC[4]} zero-volume@1.0.0 exits 0 with success and the cap flattened to no volume; the job fails the volume check naming cap and stores nothing`, async () => {
    const w = await hubOf('main');
    const stub = await installStub(w, { tool: 'zero-volume@1.0.0', models: [SERVO], twist: { flatten: 'cap' } });
    const r = await runJob(w, 'zero-volume@1.0.0', SERVO);
    proof('ac4-zero.json', r.outcome.value);
    ok(failedNaming(r, [/\bcap\b/, VOLUME], 'the servo with a zero-volume cap'), 'the job fails the volume check naming cap');
    expect(storedNone(w, stub.answers[SERVO.file]!.hashes, ['mesh', 'report', 'look'])).toEqual([]);
  }, TIMEOUT);

  it(`${AC[4]} the same stub with the whole servo is done, so both failures come from the output and not from the stub's exit`, async () => {
    const w = await hubOf('main');
    await installStub(w, { tool: 'clean@1.0.0', models: [SERVO] });
    const r = await runJob(w, 'clean@1.0.0', SERVO);
    proof('ac4-clean.json', r.outcome.value);
    expect(statusOf(r.outcome), r.outcome.text.slice(0, 1200)).toBe('done');
  }, TIMEOUT);
});
