import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

const LINT = new URL('./loads-lint.mjs', import.meta.url).pathname;
const SUITE = 'tests/acceptance/9609/made-up.test.ts';

const suite = (idle) => [
  "import { spawnSync } from 'node:child_process';",
  "const SHOWN = { state: 'shown' };",
  "const judged = (report: object) => spawnSync(process.execPath, ['benchmarks/canvas.mjs', 'judge'], { input: JSON.stringify({ current: report, base: null }) });",
  "judged({ task: 'replica-cold-start', fingerprint: {},",
  `  runs: Array.from({ length: 5 }, () => ({ ms: 150, window: { ...SHOWN }, loadStart: 1, loadEnd: 1${idle ? ', idle: 4000' : ''} })) });`,
  '',
].join('\n');

function lint(t, { idle, unread }) {
  const root = mkdtempSync(join(tmpdir(), 'loads-lint-idle-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'tests', 'acceptance', '9609'), { recursive: true });
  writeFileSync(join(root, SUITE), suite(idle));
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
