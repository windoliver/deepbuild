import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const CHECKOUT = realpathSync(fileURLToPath(new URL('../', import.meta.url)));
const ISSUE = 91454;
const criterionId = (text) => `#${ISSUE}.${createHash('sha256').update(text.trim().replace(/\s+/g, ' ')).digest('hex').slice(0, 8)}`;
const LOST = criterionId('A vitest file whose run is killed');
const VALUE = criterionId('The value is two');
const LOST_FILE = `tests/acceptance/${ISSUE}/lost.test.ts`;
const VALUE_FILE = `tests/acceptance/${ISSUE}/value.test.ts`;
const SLOW = criterionId('A test in an alone folder that takes longer than vitest\'s default 5 s');
const SLOW_FILE = `tests/acceptance/${ISSUE}/slow.test.ts`;

const LOST_TEST = `import { execFileSync } from 'node:child_process';
import { it } from 'vitest';

function vitestMain() {
  for (let pid = process.ppid, hops = 0; pid > 1 && hops < 10; hops++) {
    const line = execFileSync('/bin/ps', ['-o', 'ppid=,command=', '-p', String(pid)], { encoding: 'utf8' }).trim();
    const [, ppid, command] = line.match(/^(\\d+)\\s+(.*)$/s) ?? [];
    if (/vitest\\.mjs run/.test(command ?? '')) return pid;
    pid = Number(ppid);
  }
  throw new Error('no vitest run above this file');
}

it('${LOST} a vitest file whose run is killed', () => {
  process.kill(vitestMain(), 'SIGKILL');
});
`;

const VALUE_TEST = `import { expect, it } from 'vitest';
import { value } from '../../../src/value.mjs';

it('${VALUE} the value is two', () => {
  expect(value()).toBe(2);
});
`;

const SLOW_TEST = `import { expect, it } from 'vitest';
import { value } from '../../../src/value.mjs';

it('${SLOW} a test in an alone folder that takes longer than vitest\\'s default 5 s', async () => {
  await new Promise((resolve) => setTimeout(resolve, 6000));
  expect(value()).toBe(2);
});
`;

const ALONE_LANES = `export const alone = ['tests/acceptance/${ISSUE}/'];
export const timed = [];
export const byHand = [];
`;

function write(cwd, files) {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(cwd, path)), { recursive: true });
    writeFileSync(join(cwd, path), content);
  }
}

function scene(t, { lanes = {}, change = { [LOST_FILE]: LOST_TEST, [VALUE_FILE]: VALUE_TEST } } = {}) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-vitest-each-')));
  const home = join(dir, 'home');
  mkdirSync(home);
  const children = [];
  t.after(() => {
    for (const child of children) if (child.exitCode === null && child.signalCode === null) try { process.kill(-child.pid, 'SIGKILL'); } catch {}
    rmSync(dir, { recursive: true, force: true });
  });
  const cwd = join(dir, 'scene');
  mkdirSync(cwd);
  const git = (...args) => execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { cwd, stdio: 'pipe' });
  git('init', '-q', '-b', 'main');
  write(cwd, { 'src/value.mjs': 'export const value = () => 1;\n', ...lanes });
  symlinkSync(join(CHECKOUT, 'node_modules'), join(cwd, 'node_modules'));
  git('add', '-A');
  git('commit', '-qm', 'base');
  git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  git('checkout', '-q', '-b', 'change');
  write(cwd, { 'src/value.mjs': 'export const value = () => 2;\n', ...change });
  git('add', '-A');
  git('commit', '-qm', `Make the value two\n\nPart of #${ISSUE}`);
  const issues = join(dir, 'issues');
  write(issues, { [`${ISSUE}.md`]: `Planted.\n\n### Acceptance criteria\n- [ ] A vitest file whose run is killed\n- [ ] The value is two\n- [ ] A test in an alone folder that takes longer than vitest's default 5 s\n\n### Proof\nNone.\n` });
  const env = { ...process.env, HOME: home, XDG_CACHE_HOME: join(home, '.cache'), DEEP_PROOF_ISSUES: issues, DEEP_APPROVERS: join(dir, 'no-approvers') };
  for (const name of ['DEEP_THROTTLE', 'DEEP_PERF_LOCK', 'NODE_TEST_CONTEXT', 'DEEP_PREFLIGHT', 'DEEP_OPEN_ISSUES', 'CARGO_TARGET_DIR', 'DEEP_BIN_DIR']) delete env[name];
  return { cwd, env, children };
}

function run({ cwd, env, children }, argv) {
  const child = spawn(argv[0], argv.slice(1), { cwd, env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
  children.push(child);
  let stdout = '', stderr = '';
  child.stdout.on('data', (chunk) => { stdout += chunk; });
  child.stderr.on('data', (chunk) => { stderr += chunk; });
  return new Promise((resolve) => child.on('close', (status, signal) => resolve({ status, signal, stdout, stderr })));
}

test('in the before lane, a vitest file whose run is killed is the only file BLOCKED on the change; its vitest neighbour that passes on the change and fails on the base is proven', async (t) => {
  const box = scene(t);
  const proof = await run(box, [process.execPath, join(CHECKOUT, 'scripts/proof.mjs'), 'before']);
  const all = `exit ${proof.status}${proof.signal ? ` (${proof.signal})` : ''}\nstdout:\n${proof.stdout}\nstderr:\n${proof.stderr}`;
  const lines = proof.stdout.split('\n');
  assert.ok(lines.some((line) => /^BLOCKED before: /.test(line) && line.includes(LOST_FILE)), `the killed file does not read BLOCKED\n${all}`);
  assert.deepEqual(lines.filter((line) => /^BLOCKED /.test(line) && (line.includes(VALUE_FILE) || line.includes(VALUE))), [], `the passing vitest file's tagged test reads BLOCKED\n${all}`);
  assert.ok(lines.some((line) => line.startsWith('PASS before: ') && line.includes(VALUE_FILE) && line.includes(VALUE)), `the passing vitest file's tagged test ${VALUE} is not proven by the before lane\n${all}`);
});

test('in the before lane, a vitest test in an alone folder that passes after 6 s on the change and fails on the base at its assertion is proven, not stopped at vitest\'s 5 s default', async (t) => {
  const box = scene(t, { lanes: { 'scripts/lanes.mjs': ALONE_LANES }, change: { [SLOW_FILE]: SLOW_TEST } });
  const proof = await run(box, [process.execPath, join(CHECKOUT, 'scripts/proof.mjs'), 'before']);
  const all = `exit ${proof.status}${proof.signal ? ` (${proof.signal})` : ''}\nstdout:\n${proof.stdout}\nstderr:\n${proof.stderr}`;
  assert.ok(proof.stdout.split('\n').some((line) => line.startsWith('PASS before: ') && line.includes(SLOW_FILE) && line.includes(SLOW)), `the alone folder's 6 s test ${SLOW} is not proven by the before lane\n${all}`);
});
