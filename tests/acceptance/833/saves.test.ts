import { expect, it } from 'vitest';
import { DAY, HOUR, START, TIMEOUT, arrayAt, idlePiece, inOneProcess, show, tempDir, type Obj } from './helpers.ts';

const SAVED = 120;
const BACK = 180;
const STEPS = 240;
const clock = { start: START, jumps: [{ at: SAVED, by: 3 * DAY }, { at: BACK, by: -HOUR }] };
const piece = idlePiece({ saves: { slots: 1, request: 'save' } });

async function savedThenLoaded(loader: string[] = []): Promise<{ saved: Obj; steps: Obj[] }> {
  const saves_dir = tempDir('saves');
  const saved = await inOneProcess({ call: 'bake', piece, track: [], steps: SAVED, saves_dir, clock });
  expect(saved['ok'], `the idle piece plays to its save on the clock script: ${show(saved)}`).toBe(true);
  expect(saved['saves'].map((s: Obj) => s['step']), 'its one save is at the jump\'s step').toEqual([SAVED]);
  const loaded = await inOneProcess({ call: 'open_save', piece, saves_dir, slot: 1, track: saved['track'], steps: STEPS, clock }, loader);
  expect(loaded['ok'], `the save loads in another process${loader.length ? ` run with ${loader.join(' ')}` : ''}: ${show(loaded)}`).toBe(true);
  return { saved, steps: loaded['steps'] };
}

function misreadBackwards(steps: Obj[]): string[] {
  const wrong: string[] = [];
  for (let k = SAVED; k < STEPS; k++) {
    const seconds = START + k / 60 + 3 * DAY - (k >= BACK ? HOUR : 0);
    const now = arrayAt(steps, k, 'now');
    const back = arrayAt(steps, k, 'back');
    const minutes = k >= BACK ? 60 : 0;
    if (!(now > seconds - 1 && now <= seconds + 0.001)) wrong.push(`step ${k}: the piece reads ${now}, and the clock script gives ${seconds}`);
    if (back !== minutes) wrong.push(`step ${k}: the piece counts ${back} minutes back, and the clock went back ${minutes}`);
  }
  return wrong;
}

it('#833.11314f38 a save and a load across a clock jump of 3 days gives the piece\'s own time-away count of 72 hours, and a jump backwards of 1 hour is read as 60 minutes back', async () => {
  const { saved, steps } = await savedThenLoaded();
  expect(arrayAt(saved['steps'], SAVED - 1, 'away'), 'the piece counts no time away before its save').toBe(0);
  expect(steps.map((s) => [s['step'], arrayAt(steps, s['step'], 'away')]), 'it counts 72 hours from the first step after the load').toEqual(Array.from({ length: STEPS - SAVED }, (_, i) => [SAVED + i, 72]));
  expect(misreadBackwards(steps), 'every step reads the clock script, backwards at step 180').toEqual([]);
}, TIMEOUT);

it('#833.11314f38 wrong program: a planted source that drops the backwards reading fails the same judgement, naming step 180', async () => {
  const { steps } = await savedThenLoaded(['--planted', 'clock_drops_backwards']);
  expect(misreadBackwards(steps)[0], 'the first step misread is the backwards jump\'s').toMatch(/^step 180: /);
}, TIMEOUT);
