import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const SUITE = 'tests/acceptance/62-redraft-1894/scope.test.ts';
const made: string[] = [];
const children: ChildProcess[] = [];
afterAll(() => {
  for (const c of children.splice(0)) if (c.exitCode === null) c.kill();
  for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true });
});

interface Outcome { name: string; status: string; message: string }

function run62(): Promise<{ outcomes: Outcome[]; code: number | null; tail: string }> {
  const dir = mkdtempSync(join(tmpdir(), 'da3398-'));
  made.push(dir);
  const out = join(dir, 'report.json');
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) if (!/^(VITEST|TEST_|DEEP_|NODE_OPTIONS$)/.test(key)) env[key] = value;
  env.PATH = `${dirname(process.execPath)}:${process.env.PATH ?? '/usr/bin:/bin'}`;
  const child = spawn(process.execPath, [join(REPO, 'node_modules/vitest/vitest.mjs'), 'run', SUITE, '--reporter=json', `--outputFile=${out}`], { cwd: REPO, env, stdio: ['ignore', 'pipe', 'pipe'] });
  children.push(child);
  let tail = '';
  child.stdout.setEncoding('utf8').on('data', (d: string) => (tail = (tail + d).slice(-3000)));
  child.stderr.setEncoding('utf8').on('data', (d: string) => (tail = (tail + d).slice(-3000)));
  return new Promise((resolve) => {
    child.on('close', (code) => {
      const outcomes: Outcome[] = [];
      if (existsSync(out)) {
        const report = JSON.parse(readFileSync(out, 'utf8')) as { testResults: { assertionResults: { fullName: string; status: string; failureMessages?: string[] }[] }[] };
        for (const file of report.testResults) for (const t of file.assertionResults) outcomes.push({ name: t.fullName, status: t.status, message: (t.failureMessages ?? []).join('\n').split('\n')[0]!.slice(0, 400) });
      }
      resolve({ outcomes, code, tail });
    });
  });
}

describe('#3398.249fa1f6 on a hub with one person the learned layer keeps #62\'s scopes', () => {
  it('#3398.249fa1f6 #62\'s scope test, a claim learned at install from one repo\'s sessions applies only to that repo and a habit across repos everywhere, passes unchanged', async () => {
    const { outcomes, code, tail } = await run62();
    expect(outcomes.length, `${SUITE} ran no test (exit ${code}): ${tail}`).toBeGreaterThan(0);
    const install = outcomes.filter((o) => o.name.includes('AC6'));
    expect(install.map((o) => o.name), `${SUITE} holds #62's install-scope test`).not.toEqual([]);
    const failed = outcomes.filter((o) => o.status !== 'passed').map((o) => `${o.name}: ${o.status} ${o.message}`);
    expect(failed, `#62's scope test, run unchanged on a one-person record, did not pass`).toEqual([]);
  // deadline: #62's scope file runs in seconds; past three minutes the nested run has hung and the test fails instead
  }, 180_000);
});
