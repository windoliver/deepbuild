import { describe, expect, it } from 'vitest';
import { AC, SEED_259, SWEEP_TIMEOUT, checkFailures, named, procedural, runJob, sweep } from './helpers.ts';

describe(`${AC[1]} every item the job draws loops without a snap`, () => {
  it(`${AC[1]} over seeds 1 to 50, every item of 32, 48 and 64 px at 4, 8, 16 and 32 frames that sprite.procedural doesn't refuse passes its own sprite.frames with its loop`, async () => {
    const t = await procedural();
    const { failures, kept } = await sweep(t);
    expect(failures, `every unrefused item passes sprite.frames: ${failures.length} failures`).toEqual([]);
    expect(kept, 'the job keeps some of the 600 items it is asked for').toBeGreaterThan(0);
  }, SWEEP_TIMEOUT);

  it(`${AC[1]} sprite.procedural on {kind: item, cell: 64, palette: dawn16, frames: 16, seed: 259} keeps its sprite: it isn't refused and every output check it names passes`, async () => {
    const t = await procedural();
    const ran = await runJob(t, SEED_259);
    expect([ran.broke, ran.refused], `the job runs ${named(SEED_259)} and doesn't refuse it`).toEqual([null, null]);
    expect(Object.keys(ran.outputs), 'the job writes its sprite').toContain('sprite');
    const checks = (t.kind['output_checks'] ?? []) as string[];
    expect(checks, 'sprite.procedural names sprite.frames as its own output check').toContain('sprite.frames');
    const failures = (await Promise.all(checks.map((c) => checkFailures(t, c, SEED_259, ran.outputs)))).flat();
    expect(failures, `every output check passes ${named(SEED_259)}`).toEqual([]);
  }, SWEEP_TIMEOUT);
});
