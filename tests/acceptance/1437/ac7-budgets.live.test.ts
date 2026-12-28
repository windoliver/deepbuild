import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { AC, REPO, TIMEOUT, inconclusive, judge, live, load, quantile, referenceFixture, requireLive, useBuild, withoutLit, type Obj, type Plant } from './helpers.ts';

const bin = useBuild('app');
const FRAMES = 360;
const WARM = 60;
const table: Obj[] = [];

interface Frame { frame: number; cpu_ms: number; gpu_ms: number; pointer_light: boolean }

function framesOf(fx: Obj, plant?: Plant): { report: Obj; frames: Frame[] } {
  const { report, dir } = live(bin(), fx, ['--frames', String(FRAMES), '--pointer-sweep'], plant);
  rmSync(dir, { recursive: true, force: true });
  expect(report['mode'], 'the frames report').toBe('frames');
  if (report['scale'] !== 2) inconclusive(`the window drew at scale ${String(report['scale'])}; the reference window is 1512 × 982 pt at 2x`);
  const frames = report['frames'] as Frame[];
  expect(frames.length, 'every frame asked for is reported').toBe(FRAMES);
  expect(frames.every((f) => f.cpu_ms > 0 && f.gpu_ms > 0), 'every frame has UI-thread and GPU time').toBe(true);
  return { report, frames };
}
const p99 = (fx: Obj): number => quantile(framesOf(fx).frames.slice(WARM).map((f) => f.cpu_ms + f.gpu_ms), 0.99);

async function judged(name: string, limit: number, reading: () => number): Promise<void> {
  reading();
  const runs: number[] = [];
  const loads: { start: number; end: number }[] = [];
  for (let i = 0; i < 5; i++) {
    const start = load();
    runs.push(reading());
    loads.push({ start, end: load() });
  }
  const verdict = await judge(limit, runs, loads);
  table.push({ case: name, limit_ms: limit, runs_ms: runs.map((r) => Math.round(r * 1000) / 1000), status: verdict['status'], reason: verdict['reason'] ?? null });
  expect(verdict['status'], `${name}, five runs against ${limit} ms: ${JSON.stringify(verdict)}`).toBe('PASS');
}

afterAll(() => {
  if (table.length === 0) return;
  console.table(table);
  const dir = join(REPO, 'docs', 'evidence', '1437');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'frames.json'), `${JSON.stringify({ criterion: AC[7], cases: table }, null, 2)}\n`);
});

describe(`AC7 ${AC[7]} budgets on the reference Mac in a live run`, () => {
  it(`AC7 ${AC[7]} the lit window at the reference size, the pointer's lamp sweeping it, keeps its p99 frame time under 16.6 ms`, async () => {
    requireLive('the budget run');
    await judged('p99 frame time, lit', 16.6, () => p99(referenceFixture()));
  }, TIMEOUT);

  it(`AC7 ${AC[7]} lighting adds under 3 ms a frame: the lit window's p99 less the same window with no lit chrome`, async () => {
    requireLive('the budget run');
    const lit = referenceFixture();
    const unlit = withoutLit(lit);
    let turn = 0;
    await judged('lighting', 3, () => {
      const litFirst = turn++ % 2 === 0;
      const first = p99(litFirst ? lit : unlit);
      const second = p99(litFirst ? unlit : lit);
      return Math.max(0, litFirst ? first - second : second - first);
    });
  }, TIMEOUT);

  it(`AC7 ${AC[7]} under a planted GPU load (DEEP_CHROME_PLANT=gpu_load) the degrade ladder's first rung drops the pointer's light`, () => {
    requireLive('the ladder run');
    const { report, frames } = framesOf(referenceFixture(), 'gpu_load');
    const ladder = report['ladder'] as { frame: number; rung: string }[];
    expect(Array.isArray(ladder) && ladder.length > 0, `the ladder stepped down under the planted load: ${JSON.stringify(report['ladder'])}`).toBe(true);
    const first = ladder[0]!;
    expect(first.rung, 'the first rung the ladder takes').toBe('pointer_light');
    expect(frames[0]!.pointer_light, "the pointer's light was on before the ladder stepped").toBe(true);
    expect(frames.filter((f) => f.frame > first.frame).every((f) => !f.pointer_light), "the pointer's light stays off after its rung").toBe(true);
  }, TIMEOUT);
});
