import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { DEFAULT_RING, FORCED_RING, REPO, answered, flockOps, run, shown, useBin, useOut } from '../252/helpers.ts';

const AC = '#4910.48aa5357';
const bin = useBin();
const out = useOut();
const CRITERION_TEST = '#252.3f867a9b on the recording machine the flock at step 1,800 passes its recording';
const CHILD_MS = 3_300_000;

interface Assertion { fullName: string; status: string; failureMessages: string[] }

it(`${AC} each operator of #252's flock checks on its own: accepted, at both ring budgets its suite uses`, () => {
  for (const budget of [DEFAULT_RING, FORCED_RING]) {
    const ops = flockOps(budget);
    const replies = run(bin(), out(), ops.map((operator) => ({ call: 'check_operator', operator })));
    const outcomes = ops.map((op, i) => {
      const r = answered(replies[i]!, `the check of ${String(op['id'])}`);
      return { id: String(op['id']), outcome: r['outcome'] ?? null, issues: r['issues'] ?? null };
    });
    expect(outcomes.map(({ id, outcome }) => `${id}: ${String(outcome)}`), `the flock at ring budget ${budget} checks: ${shown(outcomes)}`)
      .toEqual(ops.map((op) => `${String(op['id'])}: accepted`));
  }
}, 3_600_000);

it(`${AC} #252's machines.test.ts runs and passes: its flock at step 1,800 compares on its recording machine and reads same_machine`, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'deep-4910-'));
  try {
    const report = join(dir, 'report.json');
    const child = spawn(process.execPath, [join(REPO, 'node_modules/vitest/vitest.mjs'), 'run', '--root', 'tests/acceptance/252', '--no-file-parallelism',
      '--reporter=default', '--reporter=json', `--outputFile.json=${report}`, 'machines.test.ts'], { cwd: REPO, env: { ...process.env }, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
    let output = '';
    child.stdout!.on('data', (d: Buffer) => { output += d.toString(); });
    child.stderr!.on('data', (d: Buffer) => { output += d.toString(); });
    // deadline: the child run ends by itself; CHILD_MS only stops one that hangs, by its own process group
    const timer = setTimeout(() => { try { process.kill(-child.pid!, 'SIGKILL'); } catch { output += '\n(the child had already exited)'; } }, CHILD_MS);
    const status = await new Promise<number | null>((done) => child.once('close', done));
    clearTimeout(timer);
    const tail = output.slice(-6000);
    expect(existsSync(report), `the child run wrote its JSON report (exit ${status}): ${tail}`).toBe(true);
    const parsed = JSON.parse(readFileSync(report, 'utf8')) as { testResults: { name: string; assertionResults: Assertion[] }[] };
    const tests = parsed.testResults.filter((f) => f.name.endsWith('machines.test.ts')).flatMap((f) => f.assertionResults);
    const read = tests.map((t) => ({ name: t.fullName, status: t.status, failure: (t.failureMessages[0] ?? '').slice(0, 2500) }));
    const criterion = tests.filter((t) => t.fullName.includes(CRITERION_TEST));
    expect(criterion.map((t) => t.status), `machines.test.ts's criterion test ran once and passed: ${shown(read)}`).toEqual(['passed']);
    expect(read.filter((t) => t.status !== 'passed'), `every test of machines.test.ts passed (${tests.length} reported)`).toEqual([]);
    expect(status, `the child run of machines.test.ts exited 0: ${tail}`).toBe(0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 3_600_000);
