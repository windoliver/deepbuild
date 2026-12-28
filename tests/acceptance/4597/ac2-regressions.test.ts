import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AC, HERE, ROOT } from './helpers.ts';

const ID = AC[2];

interface Report { testResults: { name: string; assertionResults: { fullName: string; status: string }[] }[] }
interface BaseReport { passed: string[]; failed: string[] }

function evidenceSuitesNow(): { passed: string[]; failed: string[]; output: string } {
  const dir = mkdtempSync(join(tmpdir(), 'deepbuild-4597-'));
  try {
    const file = join(dir, 'report.json');
    const run = spawnSync(process.execPath, ['node_modules/vitest/vitest.mjs', 'run', 'packages/evidence', '--reporter=json', `--outputFile=${file}`], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, NO_COLOR: '1' }, timeout: 480_000 });
    const output = `${run.stdout}\n${run.stderr}`.slice(-4000);
    const report = JSON.parse(readFileSync(file, 'utf8')) as Report;
    const ids = (status: string) => report.testResults.flatMap((f) => f.assertionResults.filter((a) => a.status === status).map((a) => `${f.name.slice(ROOT.length)} > ${a.fullName}`));
    return { passed: ids('passed'), failed: ids('failed'), output };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

describe(`${ID} zero regressions across the packages/evidence suites`, () => {
  it(`${ID} every packages/evidence test that passed at the base still passes, and no test fails`, () => {
    const base = JSON.parse(readFileSync(join(HERE, 'fixtures/base-report.json'), 'utf8')) as BaseReport;
    const now = evidenceSuitesNow();
    expect(base.passed.length, 'tests the base report holds').toBeGreaterThan(0);
    expect(base.passed.filter((id) => !now.passed.includes(id)), `base passes that no longer pass\n${now.output}`).toEqual([]);
    expect(now.failed, now.output).toEqual([]);
  }, 600_000);
});
