import { afterAll, beforeAll, describe, expect, it, type TestContext } from 'vitest';
import {
  CRITERION, LIMITS, LOOKS, Unsupported, buildDeepGpu, cleanUp, judge, measure, nextLook, p95, switchProblems, type Measured,
} from './helpers.ts';

beforeAll(() => { buildDeepGpu(); }, 600_000); // deadline: a release deep-gpu build waits for the machine's build slot
afterAll(() => { cleanUp(); });

async function measured(ctx: TestContext): Promise<Measured | null> {
  if (process.platform !== 'darwin') {
    ctx.skip(`INCONCLUSIVE: the art@1 looks are timed on the reference Mac's Metal device; this is ${process.platform}`);
    return null;
  }
  try {
    return await measure();
  } catch (e) {
    if (e instanceof Unsupported) { ctx.skip(e.message); return null; }
    throw e;
  }
}

const fixed = (xs: readonly number[]): string => `[${xs.map((x) => x.toFixed(3)).join(', ')}]`;

describe(`${CRITERION} art@1 budgets on the reference Mac`, () => {
  it(`${CRITERION} each art@1 look plays the 1080p test scene within the showpiece budget (10 ms GPU, 4 ms CPU a frame at p95) in 2D and 3D`, async (ctx) => {
    const m = await measured(ctx);
    if (!m) return;
    const gpu: number[] = [];
    const cpu: number[] = [];
    m.runs.forEach((run, r) => {
      const rows: string[] = [];
      let g = 0;
      let c = 0;
      for (const dim of ['2d', '3d'] as const) for (const look of LOOKS) {
        const t = run.frames[dim][look]!.plain;
        const [pg, pc] = [p95(t.gpu), p95(t.cpu)];
        g = Math.max(g, pg);
        c = Math.max(c, pc);
        rows.push(`${look} ${dim} ${pg.toFixed(2)}/${pc.toFixed(2)}`);
      }
      gpu.push(g);
      cpu.push(c);
      console.log(`${CRITERION} run ${r + 1} p95 GPU/CPU ms a frame: ${rows.join('; ')}`);
    });
    console.log(`${CRITERION} worst look per run: GPU ${fixed(gpu)} ms, CPU ${fixed(cpu)} ms`);
    await judge(ctx, 'the worst look\'s p95 GPU ms a frame', LIMITS.frameGpuMs, gpu, m);
    await judge(ctx, 'the worst look\'s p95 CPU ms a frame', LIMITS.frameCpuMs, cpu, m);
  }, 900_000); // deadline: the check run, the warm-up run and five measured runs of deep-gpu at 1080p

  it(`${CRITERION} a region's edge costs at most twice the frame while in view, in every art@1 look, in 2D and 3D`, async (ctx) => {
    const m = await measured(ctx);
    if (!m) return;
    const ratios = m.runs.map((run, r) => {
      const rows: string[] = [];
      let worst = 0;
      for (const dim of ['2d', '3d'] as const) for (const look of LOOKS) {
        const inner = nextLook(look);
        const edge = p95(run.frames[dim][look]!.edge.gpu);
        const frame = Math.max(p95(run.frames[dim][look]!.plain.gpu), p95(run.frames[dim][inner]!.plain.gpu));
        expect(frame, `run ${r + 1}: ${look} and ${inner} alone in ${dim} took GPU time`).toBeGreaterThan(0);
        worst = Math.max(worst, edge / frame);
        rows.push(`${look}|${inner} ${dim} ${edge.toFixed(2)}/${frame.toFixed(2)}`);
      }
      console.log(`${CRITERION} run ${r + 1} p95 GPU ms with the edge / the costlier look alone: ${rows.join('; ')}`);
      return worst;
    });
    console.log(`${CRITERION} worst edge over frame per run: ${fixed(ratios)}`);
    await judge(ctx, 'the worst region edge\'s p95 GPU over its frame\'s', LIMITS.edgeOverFrame, ratios, m);
  }, 900_000); // deadline: waits on the same measured runs as the test above when it runs alone

  it(`${CRITERION} switching between art@1 looks takes under 100 ms, from the request to the new look on screen`, async (ctx) => {
    const m = await measured(ctx);
    if (!m) return;
    const problems = m.runs.flatMap((run, r) => switchProblems(run, `run ${r + 1}`));
    expect(problems, 'each switch was timed until a frame in the new look was on screen').toEqual([]);
    const pairs = new Set(m.runs[0]!.switches.map((s) => `${s.from}>${s.to}`));
    expect(pairs.size, 'the walk switches between every ordered pair of art@1 looks').toBe(LOOKS.length * (LOOKS.length - 1));
    const worst = m.runs.map((run) => Math.max(...run.switches.map((s) => s.ms)));
    console.log(`${CRITERION} slowest switch per run: ${fixed(worst)} ms`);
    await judge(ctx, 'the slowest look switch in ms', LIMITS.switchMs, worst, m);
  }, 900_000); // deadline: waits on the same measured runs as the first test when it runs alone
});
