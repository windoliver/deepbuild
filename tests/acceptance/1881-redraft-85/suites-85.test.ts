import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ID = '#1881.4dc14ece';
const ROOT = resolve(import.meta.dirname, '../../..');
const SUITE = 'tests/acceptance/85';
const BUDGETS = `${SUITE}/budgets.test.ts`;
const MEASUREMENT = 'on the reference Mac, a task closes within';
const BUILT = ['packages/cli/dist/main.js', 'packages/asks/dist', 'packages/record/dist', 'packages/adapters/dist'];
const CHILD_TIMEOUT = 18 * 60_000;

interface Assertion { title: string; fullName: string; status: string; failureMessages: string[] }
interface FileResult { name: string; status: string; message: string; assertionResults: Assertion[] }

function suiteFiles(): string[] {
  return readdirSync(join(ROOT, SUITE), { recursive: true, encoding: 'utf8' })
    .map((path) => `${SUITE}/${path.split('\\').join('/')}`)
    .filter((path) => path.endsWith('.test.ts') && !path.includes('/node_modules/'))
    .sort();
}

async function retiredByRedraft(): Promise<string[]> {
  const { redrafted } = (await import(join(ROOT, 'scripts/lanes.mjs'))) as { redrafted: Record<string, string> };
  return Object.keys(redrafted).filter((path) => path.startsWith(`${SUITE}/`));
}

function runVitest(files: string[], report: string): { status: number | null; signal: string | null; error: string | undefined; output: string } {
  const env: NodeJS.ProcessEnv = { ...process.env, NO_COLOR: '1' };
  delete env['FORCE_COLOR'];
  const args = [join(ROOT, 'node_modules', 'vitest', 'vitest.mjs'), 'run', '--no-file-parallelism', '--testTimeout=240000',
    `--testNamePattern=^(?!.*${MEASUREMENT})`, '--reporter=default', '--reporter=json', `--outputFile=${report}`, ...files];
  const r = spawnSync(process.execPath, args, { cwd: ROOT, env, encoding: 'utf8', timeout: CHILD_TIMEOUT, killSignal: 'SIGKILL', maxBuffer: 256 * 1024 * 1024 });
  const output = `${r.stdout ?? ''}\n${r.stderr ?? ''}`.replace(/\u001b\[[0-9;?]*[A-Za-z]/g, '');
  return { status: r.status, signal: r.signal, error: r.error?.message, output };
}

describe(`${ID} #85's suites pass`, () => {
  it(`${ID} every test file under tests/acceptance/85, run through the repo's vitest as the tree holds it, passes, with only criterion 12's reference-Mac measurement left to #85's own lane`, async () => {
    const missing = BUILT.filter((path) => !existsSync(join(ROOT, path)));
    if (missing.length) expect.fail(`BLOCKED: #85's suites drive the built packages, missing here: ${missing.join(', ')}; run npm run build --workspaces first`);
    const retired = await retiredByRedraft();
    const files = suiteFiles().filter((path) => !retired.includes(path));
    expect(files, `${SUITE} holds its test files, the budgets file among them`).toContain(BUDGETS);

    const scratch = mkdtempSync(join(tmpdir(), 'suites-85-'));
    try {
      const report = join(scratch, 'report.json');
      const run = runVitest(files, report);
      console.log(`PROOF ${ID} ${files.length} files of ${SUITE} (left to their redrafts: ${retired.join(', ') || 'none'}): exit ${run.status}${run.signal ? ` (${run.signal})` : ''}\n${run.output.slice(-8000)}`);
      const tail = run.output.slice(-4000);

      expect(run.error, `#85's suites ran to their end, not killed at ${CHILD_TIMEOUT / 60_000} minutes:\n${tail}`).toBeUndefined();
      expect(existsSync(report), `vitest wrote its JSON report:\n${tail}`).toBe(true);
      const results = (JSON.parse(readFileSync(report, 'utf8')) as { testResults: FileResult[] }).testResults;
      const reported = results.map((f) => relative(ROOT, f.name).split('\\').join('/')).sort();
      expect(reported, `vitest ran every file of ${SUITE}:\n${tail}`).toEqual(files);

      const tests = results.flatMap((f) => f.assertionResults.map((t) => ({ file: relative(ROOT, f.name).split('\\').join('/'), ...t })));
      const failures = tests.filter((t) => t.status === 'failed').map((t) => `${t.file} › ${t.title}: ${t.failureMessages.join('\n').slice(0, 1500)}`);
      expect(failures, `no test of #85's suites fails`).toEqual([]);
      const brokenFiles = results.filter((f) => f.status !== 'passed').map((f) => `${relative(ROOT, f.name)}: ${f.status} ${f.message.slice(0, 1500)}`);
      expect(brokenFiles, `every file of #85's suites passes`).toEqual([]);
      const notRun = tests.filter((t) => t.status !== 'passed').map((t) => ({ file: t.file, status: t.status, measurement: t.title.includes(MEASUREMENT) }));
      expect(notRun, `the one test not run is criterion 12's reference-Mac measurement, held by #85's own lane`).toEqual([{ file: BUDGETS, status: 'skipped', measurement: true }]);
      expect(tests.filter((t) => t.status === 'passed').length, `#85's suites ran tests`).toBeGreaterThan(0);
      expect(run.status, `vitest exits 0 on #85's suites:\n${tail}`).toBe(0);
    } finally {
      rmSync(scratch, { recursive: true, force: true });
    }
  }, CHILD_TIMEOUT + 60_000);
});
