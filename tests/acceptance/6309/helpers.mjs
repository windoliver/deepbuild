import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, symlinkSync } from 'node:fs';
import { basename, isAbsolute, join, relative } from 'node:path';
import { ISSUE, PROOF, criterionId, git, named, repo, root, write } from '../569/helpers.mjs';

export const KEY = 'DEEP_PROOF_REPORTS';
const dir = `tests/acceptance/${ISSUE}`;
const STATES = ['PASS', 'FAIL', 'BLOCKED', 'INVALID', 'INCONCLUSIVE'];

const SUM = 'The sum of two numbers is their total';
const DISCOUNT = 'A discount takes a tenth off';
const nodeTest = (imports, name, body) => `import assert from 'node:assert/strict';\nimport { it } from 'node:test';\n${imports}\n\nit('${name}', () => {\n  ${body}\n});\n`;

export function nodeFixScene(t) {
  const name = `${criterionId(ISSUE, SUM)} adds two numbers`;
  const path = `${dir}/add.test.mjs`;
  const scene = repo(t, {
    base: { 'src/cart.mjs': 'export const add = (a, b) => a - b;\n' },
    issues: { [ISSUE]: [SUM] },
    commits: [{ files: { 'src/cart.mjs': 'export const add = (a, b) => a + b;\n', [path]: nodeTest("import { add } from '../../../src/cart.mjs';", name, 'assert.equal(add(2, 3), 5);') }, message: `Fix add\n\nCloses #${ISSUE}` }],
  });
  return { scene, key: named(path, name) };
}

export function nodeTwinScene(t) {
  const tag = criterionId(ISSUE, DISCOUNT);
  const name = `${tag} takes a tenth off`;
  const path = `${dir}/discount.test.mjs`;
  const scene = repo(t, {
    base: { 'src/cart.mjs': 'export const add = (a, b) => a + b;\n' },
    issues: { [ISSUE]: [DISCOUNT] },
    commits: [{
      files: {
        'src/discount.mjs': 'export const discount = (price) => price - price / 10;\n',
        [path]: nodeTest("import { discount } from '../../../src/discount.mjs';", name, 'assert.equal(discount(100), 90);'),
        [`${dir}/twins.json`]: `${JSON.stringify({ [tag]: ['no-discount'] }, null, 2)}\n`,
        [`${dir}/twins/no-discount/src/discount.mjs`]: 'export const discount = (price) => price;\n',
      },
      message: `Add discount\n\nCloses #${ISSUE}`,
    }],
  });
  return { scene, key: named(path, name), twin: 'no-discount' };
}

export function vitestFixScene(t) {
  const name = `${criterionId(ISSUE, SUM)} sums`;
  const path = `${dir}/a.test.ts`;
  const scene = repo(t, {
    issues: { [ISSUE]: [SUM] },
    base: {
      'lib/impl.ts': 'export const f = () => 4;\n',
      'vitest.config.ts': "export default { test: { include: ['tests/**/*.test.ts'] } };\n",
      [path]: `import { it, expect } from 'vitest';\nimport { f } from '../../../lib/impl.ts';\n\nit('${name}', () => {\n  expect(f()).toBe(3);\n});\n`,
    },
  });
  mkdirSync(join(scene.cwd, 'node_modules'));
  symlinkSync(join(root, 'node_modules/vitest'), join(scene.cwd, 'node_modules/vitest'));
  git(scene.cwd, 'add', '-A');
  git(scene.cwd, 'commit', '-q', '-m', 'vitest');
  git(scene.cwd, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
  write(scene.cwd, { 'lib/impl.ts': 'export const f = () => 3;\n' });
  git(scene.cwd, 'add', '-A');
  git(scene.cwd, 'commit', '-q', '-m', `Fix f\n\nCloses #${ISSUE}`);
  return { scene, key: named(path, name) };
}

const parsedReport = (line) => (line.startsWith('REPORT ') ? JSON.parse(line.slice('REPORT '.length)) : null);

export const reportLines = (lines) => lines.map(parsedReport).filter(Boolean);

export const stateRows = (result) => result.lines.filter((line) => STATES.some((state) => line.startsWith(`${state} `)));

export const beforeRowOf = (result, key) => result.lines.find((line) => STATES.some((state) => line.startsWith(`${state} before: ${key}`)));

const filesUnder = (folder) => readdirSync(folder, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? filesUnder(join(folder, entry.name)) : [join(folder, entry.name)]));

export function assertKeptAsReported(folder, reports, context) {
  for (const report of reports) {
    assert.equal(typeof report.file, 'string', context);
    assert.ok(!isAbsolute(report.file) && !relative(folder, join(folder, report.file)).startsWith('..'), `${report.file} is no path under the folder\n${context}`);
    const kept = readFileSync(join(folder, report.file));
    assert.equal(createHash('sha256').update(kept).digest('hex'), report.sha256, `${report.file}\n${context}`);
    assert.equal(kept.length, report.bytes, `${report.file}\n${context}`);
  }
  assert.equal(new Set(reports.map(({ file }) => file)).size, reports.length, `two REPORT lines name one file\n${context}`);
}

export function assertFolderHoldsOnly(folder, reports, context) {
  assert.deepEqual(filesUnder(folder).map((path) => relative(folder, path)).sort(), reports.map(({ file }) => file).sort(), context);
}

export function assertReported(reports, side, names, context) {
  assert.deepEqual(reports.filter((report) => report.side === side).map(({ file }) => basename(file)).sort(), [...names].sort(), `${side}\n${context}`);
}

export function proofEndedBySigtermOnceReported(scene, folder, side, name) {
  const env = { ...process.env, ...scene.env, [KEY]: folder };
  delete env.NODE_TEST_CONTEXT;
  const child = spawn(process.execPath, [PROOF, 'before'], { cwd: scene.cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let stdout = '', stderr = '', signalled = false;
  child.stderr.setEncoding('utf8').on('data', (text) => { stderr += text; });
  child.stdout.setEncoding('utf8').on('data', (text) => {
    stdout += text;
    const whole = stdout.slice(0, stdout.lastIndexOf('\n') + 1).split('\n');
    if (!signalled && reportLines(whole).some((report) => report.side === side && basename(String(report.file)) === name)) signalled = child.kill('SIGTERM');
  });
  return new Promise((resolve, reject) => {
    child.on('error', reject);
    child.on('close', (status, signal) => resolve({ status, signal, signalled, stdout, stderr, lines: stdout.slice(0, stdout.lastIndexOf('\n') + 1).split('\n') }));
  });
}
