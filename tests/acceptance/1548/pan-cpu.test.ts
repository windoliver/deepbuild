import { availableParallelism, loadavg } from 'node:os';
import { describe, expect, it } from 'vitest';
import {
  AC, BOARD_SIZE, VIEW, benchBoard, fixed, inconclusive, liveCall, liveFrames, liveRows, num, pan, requireMetal, runGpu, useDeepGpu, useDir, writePayload,
} from './helpers.ts';

const ID = AC[2];
const bin = useDeepGpu();
const dir = useDir();
const FRAMES = 91;
const WARM = 30;
const BOARDS = [1_000, 10_000] as const;

const median = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;

function medianPanCpuMs(out: string, items: number): number {
  const events = Array.from({ length: FRAMES - 1 }, (_, i) => pan(i + 2, [2, 1]));
  const call = liveCall([{ session: VIEW, doc: writePayload(out, `board-${items}.json`, benchBoard(items)), size: BOARD_SIZE }], FRAMES, events);
  const [reply] = runGpu(bin(), out, [call]);
  const what = `the ${items}-mark board`;
  const rows = liveRows(reply!, FRAMES, what);
  const frames = liveFrames(reply!, FRAMES, what);
  const cpu: number[] = [];
  for (let k = WARM + 1; k <= FRAMES; k++) {
    expect(rows.get(k)!['drawn'], `${what}: pan frame ${k} is drawn`).toBe(true);
    cpu.push(num(frames.get(k)!['cpu_ms'], `${what}: frame ${k}: cpu_ms`));
  }
  const m = median(cpu);
  expect(m, `${what}: a pan frame's median CPU time is a reading above 0 ms`).toBeGreaterThan(0);
  return m;
}

describe(`${ID} a pan's CPU per frame doesn't grow with the board`, () => {
  it(`${ID} CPU per pan frame at 1,000 and at 10,000 marks differs by under 25%`, () => {
    requireMetal();
    const out = dir();
    const [small, large] = BOARDS.map((items) => medianPanCpuMs(out, items)) as [number, number];
    const differs = Math.abs(large - small) / small;
    const load = loadavg()[0]!;
    const cores = availableParallelism();
    console.log(`${ID}: median CPU per pan frame, frames ${WARM + 1} to ${FRAMES}: ${fixed(small, 3)} ms at 1,000 marks, ${fixed(large, 3)} ms at 10,000; they differ by ${fixed(differs * 100, 1)}%; one reading at load ${fixed(load)} on ${cores} cores`);
    if (differs < 0.25) return;
    if (load > cores) inconclusive(`CPU per pan frame differs by ${fixed(differs * 100, 1)}% (${fixed(small, 3)} ms against ${fixed(large, 3)} ms) on a machine loaded to ${fixed(load)} on ${cores} cores`);
    expect.fail(`CPU per pan frame at 10,000 marks is ${fixed(large, 3)} ms against ${fixed(small, 3)} ms at 1,000: they differ by ${fixed(differs * 100, 1)}%, not under 25%`);
  });
});
