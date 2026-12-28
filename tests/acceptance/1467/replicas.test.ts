import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, test } from 'vitest';
import { folder, ID, mergeBase, MIN, REPO, tidy } from './helpers.ts';

afterAll(tidy);

const SUITE_366 = 'tests/acceptance/366';
const FILE_366 = 'ac6-rank.test.ts';

interface Report { testResults?: { assertionResults?: { fullName?: string; title?: string; status?: string; failureMessages?: string[] }[]; message?: string }[] }

const childEnv = (): NodeJS.ProcessEnv => Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('VITEST') && !key.startsWith('TINYPOOL') && key !== 'NODE_OPTIONS'));

describe(`AC4 ${ID.exact} #366's two-replica test still gives one order`, () => {
  test(`AC4 ${ID.exact} ${SUITE_366}/${FILE_366}, unchanged from the merge base, runs and both its tests pass`, () => {
    const base = mergeBase();
    const diff = spawnSync('git', ['diff', '--name-only', base, '--', SUITE_366], { cwd: REPO, encoding: 'utf8' });
    expect(diff.status, diff.stderr).toBe(0);
    expect(diff.stdout.trim(), `#366's suite is the merge base ${base.slice(0, 9)}'s`).toBe('');
    const out = join(folder(), 'report.json');
    const ran = spawnSync(process.execPath, ['node_modules/vitest/vitest.mjs', 'run', '--root', SUITE_366, '--no-file-parallelism', FILE_366, '--reporter=json', `--outputFile=${out}`], {
      cwd: REPO, env: childEnv(), encoding: 'utf8', maxBuffer: 1 << 28, timeout: 80 * MIN, killSignal: 'SIGKILL',
    });
    expect(ran.error?.message ?? ran.signal ?? null, `vitest on ${FILE_366} finished`).toBeNull();
    expect(existsSync(out), `vitest on ${FILE_366} wrote its report:\n${String(ran.stderr).slice(-3000)}`).toBe(true);
    const report = JSON.parse(readFileSync(out, 'utf8')) as Report;
    const results = (report.testResults ?? []).flatMap((file) => file.assertionResults ?? []);
    const told = results.map((r) => `${r.status}: ${r.title}${r.failureMessages?.length ? `\n    ${r.failureMessages.join('\n    ').slice(0, 1500)}` : ''}`).join('\n');
    console.log(`#366 ${FILE_366}:\n${told}`);
    expect(results.length, `${FILE_366} ran its two tests: ${(report.testResults ?? []).map((f) => f.message).join(' ')}`).toBe(2);
    expect(results.filter((r) => r.status !== 'passed').map((r) => r.title), told).toEqual([]);
  }, 90 * MIN);
});
