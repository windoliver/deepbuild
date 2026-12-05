import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const checkout = fileURLToPath(new URL('../', import.meta.url));
const AC1 = '#1520.14eb37c8';
const AC2 = '#1520.2f9bf4f3';
const HELPERS = `export const AC1 = 'AC1 ${AC1}';\nexport const AC2 = 'AC2 ${AC2}';\n`;

function suite(t, files) {
  const cwd = realpathSync(mkdtempSync(join(tmpdir(), 'absence-')));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  mkdirSync(join(cwd, 'scripts'));
  for (const name of readdirSync(join(checkout, 'scripts'))) if (statSync(join(checkout, 'scripts', name)).isFile()) copyFileSync(join(checkout, 'scripts', name), join(cwd, 'scripts', name));
  symlinkSync(join(checkout, 'node_modules'), join(cwd, 'node_modules'));
  writeFileSync(join(cwd, '.gitignore'), 'node_modules\nscripts/*.mjs\n');
  writeFileSync(join(cwd, 'scripts/wait-ceilings.json'), '{}\n');
  writeFileSync(join(cwd, 'scripts/comment-ceilings.json'), '{}\n');
  const git = (...args) => execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd, stdio: 'ignore' });
  git('init', '-q');
  git('add', '-A');
  git('commit', '-qm', 'base');
  git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(cwd, path)), { recursive: true });
    writeFileSync(join(cwd, path), text);
  }
  return (script) => spawnSync(process.execPath, [`scripts/${script}.mjs`], { cwd, encoding: 'utf8' });
}

const waiting = (marker, title = '`${AC1} holds the assertion`') =>
  `import { test } from 'vitest';\nimport { AC1, AC2 } from './helpers';\ntest(${title}, async () => {\n${marker ? `  ${marker}\n` : ''}  await new Promise((done) => setTimeout(done, 30_000));\n});\n`;

test('an unmarked timer in #1520\'s suite is a fixed wait', (t) => {
  const run = suite(t, { 'tests/acceptance/1520/helpers.ts': HELPERS, 'tests/acceptance/1520/hold.test.ts': waiting('') });
  const result = run('wait-ratchet');
  assert.equal(result.status, 1, result.stdout);
  assert.match(result.stdout, /^FAIL waits: tests\/acceptance\/1520\/hold\.test\.ts:4:/m);
});

test('an absence marker naming AC1 in a file whose test is titled with AC1 passes the wait ratchet and the comment ratchet', (t) => {
  const run = suite(t, { 'tests/acceptance/1520/helpers.ts': HELPERS, 'tests/acceptance/1520/hold.test.ts': waiting(`// absence: ${AC1} nothing may hold the assertion for 30 s after the run`) });
  const waits = run('wait-ratchet');
  assert.equal(waits.status, 0, waits.stdout);
  assert.match(waits.stdout, /^PASS waits:/m);
  assert.doesNotMatch(run('comment-ratchet').stdout, /tests\/acceptance\/1520\/hold\.test\.ts/);
});

test('an absence marker naming AC2, outside the owner\'s five criteria, is no marker', (t) => {
  const run = suite(t, { 'tests/acceptance/1520/helpers.ts': HELPERS, 'tests/acceptance/1520/hold.test.ts': waiting(`// absence: ${AC2} nothing may hold the assertion`, '`${AC2} holds the assertion`') });
  const result = run('wait-ratchet');
  assert.equal(result.status, 1, result.stdout);
  assert.match(result.stdout, /^FAIL waits: tests\/acceptance\/1520\/hold\.test\.ts:5:/m);
});

test('the same absence marker in another issue\'s suite is no marker', (t) => {
  const run = suite(t, { 'tests/acceptance/999/helpers.ts': HELPERS, 'tests/acceptance/999/hold.test.ts': waiting(`// absence: ${AC1} nothing may hold the assertion`) });
  const result = run('wait-ratchet');
  assert.equal(result.status, 1, result.stdout);
  assert.match(result.stdout, /^FAIL waits: tests\/acceptance\/999\/hold\.test\.ts:5:/m);
  assert.match(run('comment-ratchet').stdout, /^FAIL comments: tests\/acceptance\/999\/hold\.test\.ts: 1 comment line/m);
});

test('an absence marker whose tag is only in a comment, with no test titled with it, is no marker', (t) => {
  const run = suite(t, { 'tests/acceptance/1520/hold.test.ts': `// absence: ${AC1} nothing may hold the assertion\nsetTimeout(() => undefined, 30_000);\n// ${AC1}\n` });
  const result = run('wait-ratchet');
  assert.equal(result.status, 1, result.stdout);
  assert.match(result.stdout, /^FAIL waits: tests\/acceptance\/1520\/hold\.test\.ts:2:/m);
});

test('an absence marker with no reason after its tag is no marker', (t) => {
  const run = suite(t, { 'tests/acceptance/1520/helpers.ts': HELPERS, 'tests/acceptance/1520/hold.test.ts': waiting(`// absence: ${AC1}`) });
  const result = run('wait-ratchet');
  assert.equal(result.status, 1, result.stdout);
  assert.match(result.stdout, /^FAIL waits: tests\/acceptance\/1520\/hold\.test\.ts:5:/m);
});
