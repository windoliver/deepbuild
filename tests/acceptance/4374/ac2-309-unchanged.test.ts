import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO, TIMEOUT } from '../549/helpers.ts';
import { AC, BASE } from './helpers.ts';

const SUITE = 'tests/acceptance/309';

const git = (...args: string[]): string => {
  const r = spawnSync('git', args, { cwd: REPO, encoding: 'utf8' });
  expect(r.status, `git ${args.join(' ')}: ${r.stderr}`).toBe(0);
  return r.stdout.trim();
};

interface Report { numTotalTests: number; numPassedTests: number; testResults: { assertionResults: { title: string; status: string; failureMessages: string[] }[] }[] }

describe(`${AC[2]} every existing #309 relay@1 test passes unchanged`, () => {
  it(`${AC[2]} ${SUITE} is what it is at ${BASE}, with no file added`, () => {
    expect(git('diff', '--name-only', BASE, '--', SUITE), `${SUITE} differs from ${BASE}`).toBe('');
    expect(git('ls-files', '--others', '--exclude-standard', '--', SUITE), `${SUITE} holds untracked files`).toBe('');
  });

  it(`${AC[2]} every test in ${SUITE} runs and passes, none skipped`, () => {
    const dir = mkdtempSync(join(tmpdir(), 'ac4374-309-'));
    try {
      const out = join(dir, 'report.json');
      const r = spawnSync(process.execPath, ['node_modules/vitest/vitest.mjs', 'run', '--root', SUITE, '--no-file-parallelism', '--testTimeout=600000', '--reporter=json', `--outputFile=${out}`], {
        cwd: REPO, encoding: 'utf8', timeout: TIMEOUT, maxBuffer: 256 * 1024 * 1024,
        env: { ...process.env, NO_COLOR: '1', CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' },
      });
      const tail = `${r.stdout ?? ''}${r.stderr ?? ''}`.slice(-3000);
      let report: Report;
      try { report = JSON.parse(readFileSync(out, 'utf8')) as Report; } catch { throw Error(`vitest on ${SUITE} wrote no report (exit ${String(r.status)}):\n${tail}`); }
      const failed = report.testResults.flatMap((f) => f.assertionResults).filter((a) => a.status !== 'passed').map((a) => `${a.status}: ${a.title}: ${(a.failureMessages[0] ?? '').slice(0, 400)}`);
      expect(failed, `${SUITE}'s tests that did not pass:\n${failed.join('\n')}\n${tail}`).toEqual([]);
      expect(report.numTotalTests, `${SUITE} ran tests`).toBeGreaterThan(0);
      expect(report.numPassedTests, `${SUITE}: every test passed`).toBe(report.numTotalTests);
      expect(r.status, `vitest on ${SUITE} exits 0:\n${tail}`).toBe(0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, TIMEOUT);
});
