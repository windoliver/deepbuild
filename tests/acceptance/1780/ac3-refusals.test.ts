import { beforeAll, describe, expect, it } from 'vitest';
import { OVERLAPPING, PLATE_PINS, TOOLS, brief, glbOf, keptNothing, openWorld, overlappingPair, plate, proof, runJob, writeInput, type JobRun, type World } from './helpers.ts';

const BASE = { uv: 'uv1', texel_density: 1024, padding: 4, resolution: 1024 };

async function refusedUntouched(w: World, ran: JobRun): Promise<void> {
  expect(ran.status, brief(ran)).toBe('refused');
  expect(ran.started, `process.starting events in the spawn log since the call: ${brief(ran)}`).toBe(0);
  expect(ran.inputSha.after, 'the input file\'s SHA-256 after the call').toBe(ran.inputSha.before);
  expect(await keptNothing(w, ran)).toEqual([]);
}

describe('AC3 #1780.6b596cd4 Two overlapping locked charts, a pin at (1.2, 0.5) and a lock on an input without uv1 are each refused naming the charts, the vertex or the field, with 0 processes in the spawn log and the input\'s hash unchanged', () => {
  let w: World;
  beforeAll(async () => { w = await openWorld(['unwrap']); }, 600_000);

  it('AC3 #1780.6b596cd4 two locked charts that overlap are refused naming each as the chart of the first face lock lists in it, with no process started', async () => {
    const path = writeInput(w, 'overlapping', glbOf(overlappingPair()));
    const ran = await runJob(w, 'unwrap', TOOLS.unwrap, { ...BASE, lock: [...OVERLAPPING.lock] }, path);
    proof('ac3-overlapping-locks.json', { reply: ran.outcome.value, started: ran.started, input: ran.inputSha });
    await refusedUntouched(w, ran);
    for (const f of OVERLAPPING.named) expect(ran.reason).toContain(`the chart of face ${f}`);
  }, 600_000);

  it('AC3 #1780.6b596cd4 a pin at (1.2, 0.5) is refused naming its vertex, with no process started', async () => {
    const path = writeInput(w, 'plate', glbOf(plate()));
    const outside = { vertex: PLATE_PINS[1]!.vertex, uv: [1.2, 0.5] };
    const ran = await runJob(w, 'unwrap', TOOLS.unwrap, { ...BASE, texel_density: 409.6, pins: [PLATE_PINS[0], outside] }, path);
    proof('ac3-pin-outside.json', { reply: ran.outcome.value, started: ran.started, input: ran.inputSha });
    await refusedUntouched(w, ran);
    expect(ran.reason).toMatch(new RegExp(`vertex ${outside.vertex}(?!\\d)`));
  }, 600_000);

  it('AC3 #1780.6b596cd4 a lock on an input with no uv1 is refused naming lock and uv1, with no process started', async () => {
    const path = writeInput(w, 'plate-no-uv1', glbOf(plate()));
    const ran = await runJob(w, 'unwrap', TOOLS.unwrap, { ...BASE, texel_density: 409.6, lock: [0] }, path);
    proof('ac3-lock-no-uv1.json', { reply: ran.outcome.value, started: ran.started, input: ran.inputSha });
    await refusedUntouched(w, ran);
    expect(ran.reason).toContain('lock');
    expect(ran.reason).toContain('uv1');
  }, 600_000);
});
