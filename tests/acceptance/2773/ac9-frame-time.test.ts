import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { fingerprint, idleMark, idleSince, judgeMachine } from '../../../scripts/benchmark.mjs';
import { checkerWall } from './fixtures.ts';
import { AC, REPO, TIMEOUT, blocked, finalCall, fmt, inconclusive, judgeReading, leasedBuild, runTraced, useDir, useGpu, type Drawn } from './helpers.ts';

const gpu = useGpu({ release: true });
const dir = useDir();
const FRAMES = 9;
const PAIRS = 5;
const AT_MOST = 1.1;
const WHAT = 'the checker wall\'s 1,024 × 1,024 final at 64 samples, seconds a frame over the merge base\'s';

function mergeBaseGpu(): string {
  const found = spawnSync('git', ['merge-base', 'HEAD', 'origin/main'], { cwd: REPO, encoding: 'utf8' });
  const sha = (found.stdout ?? '').trim();
  if (!/^[0-9a-f]{40}$/.test(sha)) blocked(`git merge-base HEAD origin/main found no commit to compare with: ${(found.stderr ?? '').trim()}`);
  const tree = join(REPO, 'target', 'acceptance-2773-base', sha);
  if (!existsSync(tree)) {
    const part = `${tree}.part`;
    rmSync(part, { recursive: true, force: true });
    mkdirSync(part, { recursive: true });
    execFileSync('git', ['archive', '--format=tar', '-o', `${part}.tar`, sha], { cwd: REPO });
    execFileSync('tar', ['-xf', `${part}.tar`, '-C', part]);
    rmSync(`${part}.tar`);
    renameSync(part, tree);
  }
  const error = leasedBuild(tree, join(tree, 'target'), true);
  if (error.startsWith('INCONCLUSIVE:')) expect.fail(error);
  if (error !== '') blocked(`the merge base ${sha.slice(0, 12)} doesn't build: ${error}`);
  return join(tree, 'target', 'release', 'deep-gpu');
}
function secondsAFrame(bin: string, out: string, wall: Drawn): number {
  const [one, many] = [1, FRAMES].map((frames) => {
    const start = process.hrtime.bigint();
    runTraced(bin, out, [{ ...finalCall(wall, { samples: 64 }, { frames }), targets: ['final'] }]);
    return Number(process.hrtime.bigint() - start) / 1e9;
  });
  return (many! - one!) / (FRAMES - 1);
}

describe(`${AC[9]} the time a final's frame takes beside the merge base's`, () => {
  it(`${AC[9]} the checker wall's final at 64 samples takes at most 10% longer a frame, the middle of five pairs, on the reference Mac`, () => {
    const machine = judgeMachine(fingerprint());
    const [mine, base] = [gpu(), mergeBaseGpu()];
    const out = dir(); const wall = checkerWall(out, 8);
    const [loadBefore, mark] = [loadavg()[0]!, idleMark()];
    const ratios = Array.from({ length: PAIRS }, () => { const then = secondsAFrame(base, out, wall); return secondsAFrame(mine, out, wall) / then; });
    const idleCores = idleSince(mark);
    const judged = judgeReading({ what: WHAT, value: [...ratios].sort((a, b) => a - b)[(PAIRS - 1) / 2]!, limit: AT_MOST, machine, idleCores });
    const told = `${judged.said}; pairs ${ratios.map(fmt).join(', ')}; 1-minute load ${loadBefore.toFixed(1)} to ${loadavg()[0]!.toFixed(1)}`;
    console.log(`${AC[9]}: ${judged.status} ${told}`);
    if (judged.status === 'INCONCLUSIVE') inconclusive(told);
    expect(judged.status, told).toBe('PASS');
  }, 4 * TIMEOUT);

  it(`${AC[9]} a frame 11% longer than the merge base's reads FAIL on a quiet reference Mac and INCONCLUSIVE on a loaded one`, () => {
    const longer = { what: WHAT, value: 1.11, limit: AT_MOST, machine: { status: 'PASS' } };
    expect([8000, 400].map((idleCores) => judgeReading({ ...longer, idleCores }).status)).toEqual(['FAIL', 'INCONCLUSIVE']);
  });
});
