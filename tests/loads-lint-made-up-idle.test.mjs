import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

const LINT = new URL('../scripts/loads-lint.mjs', import.meta.url).pathname;
const SUITE = 'tests/acceptance/9609/made-up.test.ts';

const assigned = (idle) => [
  "import { spawnSync } from 'node:child_process';",
  "const judged = (report: object) => spawnSync(process.execPath, ['benchmarks/canvas.mjs', 'judge'], { input: JSON.stringify({ current: report, base: null }) });",
  "const madeUpRun = (ms: number) => ({ ms, pipelines: [], loadStart: 1, loadEnd: 1" + (idle ? ", idle: 4000" : "") + " });",
  "const twin: Record<string, unknown> = { task: 'replica-cold-start', fingerprint: {} };",
  "twin['runs'] = Array.from({ length: 5 }, (_, i) => madeUpRun(150 + i));",
  'judged(twin);',
  '',
].join('\n');

const imported = () => [
  "import { spawnSync } from 'node:child_process';",
  "import { patchRun } from './helpers.ts';",
  "const judged = (report: object) => spawnSync(process.execPath, ['benchmarks/canvas.mjs', 'judge'], { input: JSON.stringify({ current: report, base: null }) });",
  "const report: Record<string, unknown> = { task: 'canvas-patch-settled', fingerprint: {} };",
  "report['runs'] = Array.from({ length: 5 }, (_, i) => patchRun(i + 1, () => 9, () => ({ 'core.transform': 1 })));",
  'judged(report);',
  '',
].join('\n');

const suite = (idle) => [
  "import { spawnSync } from 'node:child_process';",
  "const SHOWN = { state: 'shown' };",
  "const judged = (report: object) => spawnSync(process.execPath, ['benchmarks/canvas.mjs', 'judge'], { input: JSON.stringify({ current: report, base: null }) });",
  "judged({ task: 'replica-cold-start', fingerprint: {},",
  `  runs: Array.from({ length: 5 }, () => ({ ms: 150, window: { ...SHOWN }, loadStart: 1, loadEnd: 1${idle ? ', idle: 4000' : ''} })) });`,
  '',
].join('\n');

function lint(t, { idle, unread, write = suite }) {
  const root = mkdtempSync(join(tmpdir(), 'loads-lint-idle-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'tests', 'acceptance', '9609'), { recursive: true });
  writeFileSync(join(root, SUITE), write(idle));
  if (unread) {
    mkdirSync(join(root, 'scripts'));
    writeFileSync(join(root, 'scripts', 'idle-unread.json'), JSON.stringify(unread));
  }
  const r = spawnSync(process.execPath, [LINT, '--root', root], { encoding: 'utf8' });
  return { status: r.status, fails: r.stdout.split('\n').filter((line) => line.startsWith('FAIL')), output: r.stdout + r.stderr };
}

test('the loads lint fails a made-up reading handed to canvas.mjs judge whose runs give the loads but no idle, naming its file and line', (t) => {
  const { status, fails, output } = lint(t, { idle: false });
  assert.deepEqual(fails.map((line) => /^FAIL loads: (.+?:\d+):/.exec(line)?.[1]), [`${SUITE}:5`], output);
  assert.match(fails[0], /idle/, output);
  assert.equal(status, 1, output);
});

test('the loads lint passes the same reading when its runs give idle', (t) => {
  const { status, output } = lint(t, { idle: true });
  assert.equal(status, 0, output);
  assert.match(output, /^PASS loads$/m);
});

test("the loads lint passes a made-up reading with no idle that scripts/idle-unread.json still allows, and asks to lower the count once it gives idle", (t) => {
  const allowed = lint(t, { idle: false, unread: { [SUITE]: 1 } });
  assert.equal(allowed.status, 0, allowed.output);
  const given = lint(t, { idle: true, unread: { [SUITE]: 1 } });
  assert.equal(given.status, 1, given.output);
  assert.match(given.output, /lower its count from 1 to none/, given.output);
});

test("the loads lint fails a made-up reading whose runs are assigned after it is made and give the loads but no idle, naming the assignment's line", (t) => {
  const bare = lint(t, { idle: false, write: assigned });
  assert.deepEqual(bare.fails.map((line) => /^FAIL loads: (.+?:\d+):/.exec(line)?.[1]), [`${SUITE}:5`], bare.output);
  assert.match(bare.fails[0], /idle/, bare.output);
  assert.equal(bare.status, 1, bare.output);
  const given = lint(t, { idle: true, write: assigned });
  assert.equal(given.status, 0, given.output);
});

test('the loads lint leaves a reading whose assigned runs come from a helper the suite imports, which it cannot read', (t) => {
  const { status, output } = lint(t, { idle: false, write: imported });
  assert.equal(status, 0, output);
});
