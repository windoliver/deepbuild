import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const REPO = fileURLToPath(new URL('../../..', import.meta.url));
const LISTS: string = new URL('../../../scripts/known-lists.mjs', import.meta.url).href;
const { readKnown } = (await import(LISTS)) as { readKnown: (cwd: string) => unknown };

interface Report { numTotalTests: number; numPassedTests: number; testResults: { assertionResults: { fullName: string; status: string }[] }[] }

describe('#4116.da963e1b packages/leases/test/keys.test.ts passes whole and no known failure names #4116', () => {
  // deadline: a child vitest run of one package test file, generous for a loaded machine
  it('#4116.da963e1b packages/leases/test/keys.test.ts run with the repo vitest passes every test it holds, none failed or skipped', () => {
    const out = mkdtempSync(join(tmpdir(), 'a4116-'));
    try {
      const file = join(out, 'report.json');
      const run = spawnSync(process.execPath, ['node_modules/vitest/vitest.mjs', 'run', 'packages/leases/test/keys.test.ts', '--reporter=json', `--outputFile=${file}`], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 600_000, killSignal: 'SIGKILL' });
      const report = JSON.parse(readFileSync(file, 'utf8')) as Report;
      const results = report.testResults.flatMap((r) => r.assertionResults).map((a) => `${a.status} ${a.fullName}`);
      expect(results.filter((line) => !line.startsWith('passed ')), '#4116.da963e1b: tests of packages/leases/test/keys.test.ts that did not pass').toEqual([]);
      expect(report.numTotalTests, '#4116.da963e1b: tests run').toBeGreaterThan(0);
      expect(report.numPassedTests, '#4116.da963e1b: every test passed').toBe(report.numTotalTests);
      expect(run.status, `#4116.da963e1b: vitest exit status\n${run.stderr.slice(-2000)}`).toBe(0);
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  }, 660_000);

  it('#4116.da963e1b no entry under failures in the merged known lists names #4116', () => {
    const failures = (readKnown(REPO) as { failures?: Record<string, unknown> }).failures ?? {};
    const naming = Object.entries(failures).filter(([id, reason]) => /#4116(?!\d)/.test(id) || /#4116(?!\d)/.test(JSON.stringify(reason)));
    expect(naming.map(([id]) => id), '#4116.da963e1b: failures entries naming #4116').toEqual([]);
  });
});
