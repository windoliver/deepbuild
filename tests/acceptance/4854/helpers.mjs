import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const LINT = join(REPO, 'scripts', 'loads-lint.mjs');
export const KNOWN = join(REPO, 'scripts', 'known-failures.json');

export function loadsLint(root) {
  const args = root ? [LINT, '--root', root] : [LINT];
  const run = spawnSync(process.execPath, args, { cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 28, timeout: 300_000, killSignal: 'SIGKILL' });
  const output = `${run.stdout ?? ''}${run.stderr ?? ''}`;
  const lines = output.split('\n').filter((line) => line !== '');
  return { status: run.status, output, lines, findings: lines.filter((line) => line.startsWith('FAIL loads: ')) };
}

export function assertRan(assert, run) {
  assert.ok(run.status === 0 || run.status === 1, `loads-lint exits 0 or 1, not ${run.status}:\n${run.output}`);
  if (run.status === 0) assert.ok(run.lines.includes('PASS loads'), `a passing loads-lint prints PASS loads:\n${run.output}`);
  else assert.ok(run.findings.length > 0, `a failing loads-lint prints a FAIL loads line:\n${run.output}`);
}

export const findingsUnder = (run, folder) => run.findings.filter((line) => line.includes(folder));

const JUDGE = ['judge', 'Limit'].join('');

export const judgeCallsIn = (path) => readFileSync(path, 'utf8').split('\n').filter((line) => line.includes(`${JUDGE}({`));

const NEITHER = [
  `import { ${JUDGE} } from '../../../scripts/benchmark.mjs';`,
  '',
  'export function verdict(readings) {',
  `  return ${JUDGE}({ limit: 5, runs: readings.runs, fingerprint: readings.fingerprint });`,
  '}',
  '',
].join('\n');

export function assertPlanted(assert, t, folder) {
  const root = mkdtempSync(join(tmpdir(), 'deep-4854-loads-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const planted = `tests/acceptance/${folder}/planted-neither.mjs`;
  mkdirSync(dirname(join(root, planted)), { recursive: true });
  writeFileSync(join(root, planted), NEITHER);
  const run = loadsLint(root);
  assert.equal(run.status, 1, `a planted call with neither loads nor idle in ${folder} fails the lint:\n${run.output}`);
  assert.ok(run.findings.some((line) => line.startsWith(`FAIL loads: ${planted}:4:`)), `a finding names ${planted}:4:\n${run.output}`);
}
