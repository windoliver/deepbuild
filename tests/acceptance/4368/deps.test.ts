import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { CARGO_ENV, REPO, lockedVersions } from './helpers.ts';

const PRODUCTION = ['deep-app', 'deep-show', 'deep-marks-render', 'deep-gpu-layer', 'deep-groups-render'];
const RETIRED = ['vello_gpu', 'vello_gpu_shaders'];

function normalTree(pkg: string): string[] {
  const run = spawnSync('cargo', ['tree', '--locked', '--prefix', 'none', '-p', pkg, '-e', 'normal,build'], { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: CARGO_ENV });
  expect(run.status, `cargo tree -p ${pkg} ran: ${run.stderr.slice(-2000)}`).toBe(0);
  return run.stdout.split('\n').filter((l) => l.trim() !== '');
}
const retiredIn = (lines: string[]): string[] => [...new Set(lines.map((l) => /^([A-Za-z0-9_-]+) v(\S+)/.exec(l.trim())).filter((m) => m && RETIRED.includes(m[1]!)).map((m) => `${m![1]} ${m![2]}`))];

describe('C4 vello_gpu is gone from production builds', () => {
  it('C4 the check names vello_gpu and vello_gpu_shaders in a tree that holds them', () => {
    expect(retiredIn(['deep-show v0.0.0 (/x)', 'vello_gpu v0.3.0', 'vello_gpu_shaders v0.3.0', 'vello_cpu v0.3.0'])).toEqual(['vello_gpu 0.3.0', 'vello_gpu_shaders 0.3.0']);
  });

  it('C4 no production package links vello_gpu or vello_gpu_shaders in its normal or build dependencies', () => {
    const found = PRODUCTION.flatMap((p) => retiredIn(normalTree(p)).map((r) => `${p} links ${r}`));
    expect(found).toEqual([]);
  }, 1_800_000);

  it('C4 Cargo.lock holds neither vello_gpu nor vello_gpu_shaders', () => {
    expect(RETIRED.flatMap((n) => lockedVersions(n).map((v) => `${n} ${v}`))).toEqual([]);
  });
});
