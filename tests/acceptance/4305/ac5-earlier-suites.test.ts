import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CRITERIA, REPO, TIMEOUT, baseBin, inconclusive, mergeBase, physicsBakeOfPlay, physicsBin, playDrop, prebuild, prebuildBase, rawPhysics } from './helpers.ts';

prebuild();
prebuildBase();
const ID = CRITERIA[5];
const SUITES = ['2009', '1918', '1921'];

describe(`${ID} the earlier physics suites pass unchanged, and deep-physics answers a bake with no read as the merge base does`, () => {
  it(`${ID} a deep-physics bake of the drop with no read returns the merge base's reply byte for byte`, () => {
    const call = physicsBakeOfPlay(playDrop());
    const base = rawPhysics(baseBin('physics'), [call]);
    const here = rawPhysics(physicsBin(), [call]);
    expect(base.length, 'the merge base answers the bake').toBeGreaterThan(0);
    if (here === base) return;
    let at = 0;
    while (at < here.length && here.charCodeAt(at) === base.charCodeAt(at)) at += 1;
    expect.fail(`the reply differs from the merge base's (${here.length} and ${base.length} bytes) first at ${at}: here ${here.slice(Math.max(0, at - 80), at + 80)}, the merge base ${base.slice(Math.max(0, at - 80), at + 80)}`);
  }, 2 * TIMEOUT);

  it.each(SUITES)(`${ID} #%s's acceptance suite is unchanged from the merge base and passes`, (suite) => {
    const folder = `tests/acceptance/${suite}`;
    const diff = spawnSync('git', ['diff', '--stat', mergeBase(), '--', folder], { cwd: REPO, encoding: 'utf8' });
    expect(diff.status, `git diff: ${diff.stderr}`).toBe(0);
    expect(diff.stdout, `${folder} is unchanged from the merge base`).toBe('');
    const out = join(mkdtempSync(join(tmpdir(), 'deep-4305-suite-')), 'results.json');
    const run = spawnSync('npx', ['vitest', 'run', '--root', folder, '--no-file-parallelism', '--reporter=json', `--outputFile=${out}`], {
      cwd: REPO, encoding: 'utf8', env: { ...process.env, NO_COLOR: '1' }, maxBuffer: 256 * 1024 * 1024, timeout: 3 * TIMEOUT, killSignal: 'SIGKILL',
    });
    expect(existsSync(out), `${folder} ran to its report: ${(run.stderr ?? '').slice(-1500)}`).toBe(true);
    const report = JSON.parse(readFileSync(out, 'utf8')) as { numTotalTests: number; testResults: { name: string; assertionResults: { fullName: string; status: string; failureMessages: string[] }[] }[] };
    rmSync(join(out, '..'), { recursive: true, force: true });
    const failed = report.testResults.flatMap((f) => f.assertionResults.filter((t) => t.status === 'failed').map((t) => ({ name: t.fullName, why: t.failureMessages.join(' ') })));
    const real = failed.filter((t) => !t.why.includes('INCONCLUSIVE'));
    expect(report.numTotalTests, `${folder} runs its tests`).toBeGreaterThan(0);
    expect(real.map((t) => `${t.name}: ${t.why.slice(0, 400)}`), `${folder} passes`).toEqual([]);
    if (failed.length) inconclusive(`${folder}: ${failed.length} test(s) INCONCLUSIVE: ${failed.map((t) => t.name).join('; ')}`);
  }, 4 * TIMEOUT);
});
