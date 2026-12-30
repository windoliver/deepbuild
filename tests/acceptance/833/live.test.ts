import { expect, it } from 'vitest';
import { STEP_FLICKS, TIMEOUT, arrayAt, clockEntries, deepLogic, idlePiece, inOneProcess, readingAt, show, type Obj } from './helpers.ts';

const KOLKATA = { TZ: 'Asia/Kolkata' };
const KOLKATA_MINUTES = 330;
const PAUSE = 60;
const STEPS = 120;

const sleep = (ms: number): unknown => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); // deadline: paces the poll below, which the wall clock bounds
const stepsRead = (steps: Obj[]): Obj[] => steps.map((s) => ({ step: s['step'], hash: s['items']['idle']['hash'], arrays: s['arrays'] }));

it('#833.f86b3738 played live, the wall clock\'s seconds and the viewer\'s UTC offset land on the input track, and a replay of that track reads the same values at the same steps, by full-state hash', async () => {
  const live = deepLogic([], KOLKATA);
  const before = Date.now() / 1000;
  const opened = await live.call({ call: 'open', piece: idlePiece() });
  expect(opened['ok'], `a live session opens on the idle piece: ${show(opened)}`).toBe(true);
  const session = opened['session'];
  const first = await live.call({ call: 'step', session, to: PAUSE - 1 });
  const resumes = Date.now() + 1_200;
  while (Date.now() < resumes) {
    sleep(20); // deadline: paces the poll until the wall clock the session records has moved 1.2 s
  }
  const second = await live.call({ call: 'step', session, to: STEPS - 1 });
  const after = Date.now() / 1000 + 0.001;
  await live.quit();
  expect([first['ok'], second['ok']], `the session steps: ${show(first)} ${show(second)}`).toEqual([true, true]);

  const track: Obj[] = second['track'];
  const readings = clockEntries(track);
  expect(readings.map((e) => e['t'] / STEP_FLICKS), 'the clock is recorded at each first step not yet run, the session\'s and the one after its pause').toEqual(expect.arrayContaining([0, PAUSE]));
  for (const { value } of readings) {
    expect(value, 'a reading is the seconds and the offset').toEqual([expect.any(Number), KOLKATA_MINUTES]);
    expect(value[0], 'the seconds are the wall clock\'s, whole or not').toBeGreaterThan(before - 1);
    expect(value[0]).toBeLessThanOrEqual(after);
  }
  expect(readingAt(track, PAUSE)!['value'][0] - readingAt(track, 0)!['value'][0], 'the 1.2 s pause passes on the clock').toBeGreaterThanOrEqual(1);

  const steps: Obj[] = [...first['steps'], ...second['steps']];
  const read = Array.from({ length: STEPS }, (_, k) => [arrayAt(steps, k, 'now'), arrayAt(steps, k, 'offset')]);
  expect(read, 'each step reads the last value recorded at or before it').toEqual(read.map((_, k) => readingAt(track, k)!['value']));

  const replay = await inOneProcess({ call: 'bake', piece: idlePiece(), track, steps: STEPS });
  expect(replay['ok'], `the track replays: ${show(replay)}`).toBe(true);
  expect(stepsRead(replay['steps']), 'the replay reads the same values at the same steps').toEqual(stepsRead(steps));
  const fullState = (k: number): unknown => replay['checkpoints']['idle'].find((c: Obj) => c['step'] === k)?.['deep_hash'];
  expect([fullState(PAUSE), fullState(STEPS)], 'the replay\'s full-state hashes are the live session\'s').toEqual([first['deep_hash']['idle'], second['deep_hash']['idle']]);
  expect(fullState(STEPS)).toMatch(/^[0-9a-f]{16}$/);
}, TIMEOUT);
