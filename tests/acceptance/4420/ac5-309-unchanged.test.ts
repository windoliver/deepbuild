import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { TIMEOUT } from '../549/helpers.ts';
import { REPO } from '../309/helpers.ts';
import { AC } from './helpers.ts';

const SUITE = 'tests/acceptance/309';

const git = (...args: string[]): string => {
  const r = spawnSync('git', args, { cwd: REPO, encoding: 'utf8' });
  expect(r.status, `git ${args.join(' ')}: ${r.stderr}`).toBe(0);
  return r.stdout.trim();
};

describe(`${AC[5]} the #309 relay@1 conformance suite passes unchanged`, () => {
  it(`${AC[5]} ${SUITE} is byte-for-byte what it is at the merge base with origin/main, with no file added`, () => {
    const base = git('merge-base', 'HEAD', 'origin/main');
    expect(git('diff', '--name-only', base, '--', SUITE), `${SUITE} differs from ${base}`).toBe('');
    expect(git('ls-files', '--others', '--exclude-standard', '--', SUITE), `${SUITE} holds untracked files`).toBe('');
  });

  it(`${AC[5]} every test in ${SUITE} runs and passes, none skipped, its own planted relays failing inside it`, () => {
    const dir = mkdtempSync(join(tmpdir(), 'ac4420-309-'));
    try {
      const report = join(dir, 'report.json');
      const r = spawnSync(process.execPath, ['node_modules/vitest/vitest.mjs', 'run', '--root', SUITE, '--no-file-parallelism', '--reporter=json', `--outputFile=${report}`], {
        cwd: REPO, encoding: 'utf8', timeout: TIMEOUT, maxBuffer: 256 * 1024 * 1024,
        env: { ...process.env, NO_COLOR: '1', CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' },
      });
      const tail = `${r.stdout ?? ''}${r.stderr ?? ''}`.slice(-3000);
      const json = JSON.parse(readFileSync(report, 'utf8')) as { numTotalTests: number; numPassedTests: number; numFailedTests: number; numPendingTests: number; numTodoTests: number; testResults: { assertionResults: { title: string; status: string; failureMessages: string[] }[] }[] };
      const failed = json.testResults.flatMap((f) => f.assertionResults).filter((a) => a.status !== 'passed').map((a) => `${a.status}: ${a.title}: ${(a.failureMessages[0] ?? '').slice(0, 400)}`);
      expect(failed, `${SUITE}'s tests that did not pass:\n${failed.join('\n')}\n${tail}`).toEqual([]);
      expect(json.numTotalTests, `${SUITE} ran tests`).toBeGreaterThan(0);
      expect(json.numPassedTests, `${SUITE}: every test passed`).toBe(json.numTotalTests);
      expect(r.status, `vitest on ${SUITE} exits 0:\n${tail}`).toBe(0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, TIMEOUT);
});
