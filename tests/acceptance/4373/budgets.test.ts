import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { environmentProblem } from '../69/timing.ts';
import { blocked, checkout, journey, journeyPath, openWorld, REPO, runOptions, type Journey, type World } from '../37/helpers.ts';
import { median, watchWhileRunning } from './helpers.ts';

const RUNS = 5;
const EXPORTS = join(REPO, 'target', 'acceptance-4373-base');
let exported: string | null = null;
let world: World;
beforeAll(async () => { world = await openWorld(); });
afterAll(async () => {
  await world?.close();
  if (exported) rmSync(exported, { recursive: true, force: true });
});

async function mergeBaseSurface(): Promise<Journey> {
  let sha: string;
  try {
    sha = execFileSync('git', ['-C', REPO, 'merge-base', 'HEAD', 'origin/main'], { encoding: 'utf8' }).trim();
  } catch (error) {
    return blocked(`no merge base with origin/main to compare with: ${(error as Error).message.split('\n')[0]}`);
  }
  const dir = join(EXPORTS, `${sha}-${process.pid}`);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  exported = dir;
  const tar = execFileSync('git', ['-C', REPO, 'archive', '--format=tar', sha, 'packages/checks-journey', 'tsconfig.json'], { maxBuffer: 256 * 1024 * 1024 });
  execFileSync('tar', ['-x', '-C', dir], { input: tar });
  return (await import(pathToFileURL(join(dir, 'packages/checks-journey/src/index.ts')).href)) as Journey;
}

async function timedRuns(surface: Journey, side: string): Promise<{ wallMs: number[]; peakDriverMb: number[] }> {
  const dir = checkout();
  const once = async () => watchWhileRunning(async () => {
    const started = performance.now();
    const run = await surface.runJourney(runOptions(world, dir, journeyPath('cart-total')));
    return { run, wallMs: performance.now() - started };
  });
  const warm = await once();
  if (warm.result.run.outcome !== 'passed') blocked(`the ${side}'s warm-up run didn't pass: ${JSON.stringify(warm.result.run.failures)}`);
  const wallMs: number[] = [];
  const peakDriverMb: number[] = [];
  for (let i = 0; i < RUNS; i++) {
    const { result, seen } = await once();
    expect(result.run.outcome, `the ${side}'s run ${i + 1} passes`).toBe('passed');
    wallMs.push(result.wallMs);
    peakDriverMb.push(seen.peakDriverMb);
  }
  return { wallMs, peakDriverMb };
}

it('#4373.1fe1dc3f on the reference Mac, a cart journey run takes at least 200 ms less at p50 than on the merge base\'s Playwright runner, and the driver beside Chromium peaks under 15 MB', async () => {
  const problem = environmentProblem();
  if (problem) blocked(`this budget counts only on the reference Mac in a fit state, and this machine can't give it: ${problem}`);
  const base = await timedRuns(await mergeBaseSurface(), 'merge base');
  const head = await timedRuns(await journey(), 'head');
  const saved = median(base.wallMs) - median(head.wallMs);
  const peak = Math.max(...head.peakDriverMb);
  console.log(`p50 run (ms): base ${median(base.wallMs).toFixed(0)} [${base.wallMs.map((x) => x.toFixed(0)).join(', ')}], head ${median(head.wallMs).toFixed(0)} [${head.wallMs.map((x) => x.toFixed(0)).join(', ')}], saved ${saved.toFixed(0)}; peak driver RSS (MB): base ${Math.max(...base.peakDriverMb).toFixed(1)}, head ${peak.toFixed(1)}`);
  expect(saved, 'ms saved at p50 per journey run').toBeGreaterThanOrEqual(200);
  expect(peak, 'peak RSS of the driver processes the run started besides Chromium and the stack, MB').toBeLessThan(15);
}, 1_200_000);
