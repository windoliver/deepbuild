import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { takeGpuLease } from '../2516/helpers.ts';
import { REPO } from '../213/helpers.ts';
import { sceneDoc } from '../../../benchmarks/effects-scene.mjs';
import { fingerprint, idleMark, idleSince, judgeLimit } from '../../../scripts/benchmark.mjs';
import { CRITERIA, FULL_SCREEN, TIMEOUT, machineJudged, onReferenceMac } from './helpers.ts';

const ID = CRITERIA[6];
const RUNS = 5;
const FRAMES = 90;
const LOOK = join(REPO, 'tests', 'acceptance', '379', 'fixtures', 'look.json');
const BUILD = ['cargo', 'build', '--locked', '--release', '-p', 'deep-gpu-layer', '--bin', 'deep-gpu'];

const inconclusive = (why: string): never => expect.fail(`INCONCLUSIVE: ${why}; this is not a pass`);

function git(args: string[], cwd = REPO): string {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8' });
  expect(r.status, `git ${args.join(' ')}: ${r.stderr}`).toBe(0);
  return r.stdout.trim();
}

function releaseDeepGpu(tree: string, target: string): string {
  const r = spawnSync(join(tree, 'scripts', 'lease'), BUILD, { cwd: tree, env: { ...process.env, CARGO_TARGET_DIR: target, CARGO_INCREMENTAL: '0' }, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  expect(r.status, `scripts/lease ${BUILD.join(' ')} in ${tree}: ${(r.stderr ?? '').slice(-3000)}`).toBe(0);
  return join(target, 'release', 'deep-gpu');
}

function frameGpuP95(bin: string, dir: string): number {
  const doc = join(dir, 'frame.json');
  writeFileSync(doc, JSON.stringify(sceneDoc({ title: 'A row of boxes, no read made', budgetClass: 'showpiece', size: FULL_SCREEN, boxes: 48 })));
  const call = { call: 'live', look: JSON.parse(readFileSync(LOOK, 'utf8')), sessions: [{ session: 's-0', writer: 'agent:bench-0', doc }], frames: FRAMES, fps: 60, report: ['passes'] };
  const r = spawnSync(bin, ['run'], { input: `${JSON.stringify({ out: dir, calls: [call] })}\n`, encoding: 'utf8', maxBuffer: 1 << 30 });
  expect(r.status, `deep-gpu run: ${(r.stderr ?? '').slice(-2000)}`).toBe(0);
  const reply = JSON.parse(r.stdout.trim().split('\n').at(-1)!).replies[0] as { frames: { passes: { start_ns: number; end_ns: number }[] }[] };
  const spans = reply.frames.slice(1).map((f) => (Math.max(...f.passes.map((p) => p.end_ns)) - Math.min(...f.passes.map((p) => p.start_ns))) / 1e6).sort((a, b) => a - b);
  return spans[Math.max(0, Math.ceil(spans.length * 0.95) - 1)]!;
}

describe(`${ID} with no read made, a frame's time is within the perf lane's margin of the merge base`, () => {
  it(`${ID} the frame's GPU p95 over five runs is no more than the merge base's five runs, judged by the perf lane`, () => {
    if (!onReferenceMac()) inconclusive(`a frame's time is judged only on the reference Mac: ${machineJudged().reason}`);
    const base = git(['merge-base', 'HEAD', 'origin/main']);
    const dir = mkdtempSync(join(tmpdir(), 'deep-5876-timing-'));
    const baseTree = join(dir, 'base');
    git(['worktree', 'add', '--detach', baseTree, base]);
    const lease = takeGpuLease();
    try {
      const head = releaseDeepGpu(REPO, join(dir, 'head-target'));
      const main = releaseDeepGpu(baseTree, join(dir, 'base-target'));
      if (!lease.ok) inconclusive(lease.reason);
      frameGpuP95(head, dir);
      frameGpuP95(main, dir);
      const runs: number[] = [];
      const mains: number[] = [];
      const idle: number[] = [];
      for (let k = 0; k < RUNS; k++) {
        const mark = idleMark();
        runs.push(frameGpuP95(head, dir));
        mains.push(frameGpuP95(main, dir));
        idle.push(idleSince(mark));
      }
      const verdict = judgeLimit({ runs, main: mains, fingerprint: fingerprint(), idle });
      if (verdict.status === 'INCONCLUSIVE') inconclusive(`${verdict.reason}; head ${runs.join(', ')} ms, merge base ${mains.join(', ')} ms`);
      expect(verdict.status, `head ${runs.join(', ')} ms against the merge base's ${mains.join(', ')} ms: ${verdict.reason ?? ''}`).toBe('PASS');
    } finally {
      if (lease.ok) lease.release();
      git(['worktree', 'remove', '--force', baseTree]);
      rmSync(dir, { recursive: true, force: true });
    }
  }, TIMEOUT);
});
