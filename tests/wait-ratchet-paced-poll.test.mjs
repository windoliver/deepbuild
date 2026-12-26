import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const checkout = fileURLToPath(new URL('../', import.meta.url));
const FILE = 'tests/acceptance/999/helpers.ts';
const MARK = '// deadline: paces the poll below, which ends by its clock';

function waits(t, files) {
  const cwd = realpathSync(mkdtempSync(join(tmpdir(), 'paced-')));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  mkdirSync(join(cwd, 'scripts'));
  for (const name of readdirSync(join(checkout, 'scripts'))) if (statSync(join(checkout, 'scripts', name)).isFile()) copyFileSync(join(checkout, 'scripts', name), join(cwd, 'scripts', name));
  symlinkSync(join(checkout, 'node_modules'), join(cwd, 'node_modules'));
  writeFileSync(join(cwd, '.gitignore'), 'node_modules\nscripts/*.mjs\n');
  writeFileSync(join(cwd, 'scripts/wait-ceilings.json'), '{}\n');
  const git = (...args) => execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd, stdio: 'ignore' });
  git('init', '-q');
  git('add', '-A');
  git('commit', '-qm', 'base');
  git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(cwd, path)), { recursive: true });
    writeFileSync(join(cwd, path), text);
  }
  return spawnSync(process.execPath, ['scripts/wait-ratchet.mjs'], { cwd, encoding: 'utf8' });
}

const passes = (result) => {
  assert.equal(result.status, 0, result.stdout);
  assert.match(result.stdout, /^PASS waits:/m);
};
const failsAt = (result, path, line) => {
  assert.equal(result.status, 1, result.stdout);
  assert.match(result.stdout, new RegExp(`^FAIL waits: ${path.replaceAll('.', '\\.')}:${line}:`, 'm'));
};

const poll = (mark, bound = 'Date.now() < end') =>
  `declare function sleep(ms: number): void;\nexport function waitUntil(seen: () => boolean): void {\n  const end = Date.now() + 180_000;\n  while (!seen() && ${bound}) {\n${mark ? `    ${mark}\n` : ''}    sleep(2000);\n  }\n}\n`;

test('a marked sleep in the braces of a loop that reads a clock passes the wait ratchet', (t) => {
  passes(waits(t, { [FILE]: poll(MARK) }));
});

test('the same sleep with no marker is a fixed wait', (t) => {
  failsAt(waits(t, { [FILE]: poll('') }), FILE, 5);
});

test('a marked sleep in a loop that reads no clock is a fixed wait', (t) => {
  failsAt(waits(t, { [FILE]: poll(MARK, 'end > 0') }), FILE, 6);
});

test('a marked sleep in a loop that reads a clock and compares nothing with it is a fixed wait', (t) => {
  const text = `declare function sleep(ms: number): void;\nexport function forever(): void {\n  while (true) {\n    ${MARK}\n    sleep(2000);\n    console.log(Date.now());\n  }\n}\n`;
  failsAt(waits(t, { [FILE]: text }), FILE, 5);
});

test('marked sleeps pass in a for-of over a destructured row, a do-while and a for whose body checks elapsed time', (t) => {
  const rows = `declare function sleep(ms: number): void;\nexport function each(rows: { a: number }[], end: number): void {\n  for (const { a } of rows) {\n    if (Date.now() > end) break;\n    ${MARK}\n    sleep(a);\n  }\n}\n`;
  const twice = `declare function sleep(ms: number): void;\nexport function again(end: number): void {\n  do {\n    ${MARK}\n    sleep(5);\n  } while (Date.now() < end);\n}\n`;
  const since = `declare function sleep(ms: number): void;\nexport function since(start: number): void {\n  for (;;) {\n    if (Date.now() - start > 180_000) throw new Error('late');\n    ${MARK}\n    sleep(2000);\n  }\n}\n`;
  passes(waits(t, { [FILE]: rows, 'tests/acceptance/999/twice.ts': twice, 'tests/acceptance/999/since.ts': since }));
});

test('a marked sleep in an object the loop header holds is a fixed wait', (t) => {
  const text = `declare function sleep(ms: number): void;\nexport function held(end: number): void {\n  ${MARK}\n  for (const c of [{ run() { sleep(500); }, late: Date.now() > end }]) {\n    c.run();\n  }\n}\n`;
  failsAt(waits(t, { [FILE]: text }), FILE, 4);
});

test('a marked sleep outside any loop is a fixed wait, though the file reads a clock', (t) => {
  const text = `declare function sleep(ms: number): void;\nexport function settle(): number {\n  ${MARK}\n  sleep(2000);\n  return Date.now();\n}\n`;
  failsAt(waits(t, { [FILE]: text }), FILE, 4);
});

test('a marked sleep after the loop that reads the clock has closed is a fixed wait', (t) => {
  const text = `declare function sleep(ms: number): void;\nexport function late(end: number): void {\n  while (Date.now() < end) {\n    void end;\n  }\n  ${MARK}\n  sleep(2000);\n}\n`;
  failsAt(waits(t, { [FILE]: text }), FILE, 7);
});

test('the marked Atomics.wait that sleep is made of passes, in braces or as an arrow', (t) => {
  const made = '// deadline: sleep is the pause itself; each call of it is judged where it stands';
  const braces = `export function sleep(ms: number): void {\n  ${made}\n  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);\n}\n`;
  const arrow = `${made}\nexport const sleep = (ms: number) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);\n`;
  passes(waits(t, { [FILE]: braces, 'tests/acceptance/999/arrow.ts': arrow }));
});

test('the Atomics.wait that sleep is made of is a fixed wait with no marker', (t) => {
  const text = `export function sleep(ms: number): void {\n  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);\n}\n`;
  failsAt(waits(t, { [FILE]: text }), FILE, 2);
});

test('a marked Atomics.wait is a fixed wait in a loop that compares a clock and after a sleep that is no function', (t) => {
  const looped = `export function hold(end: number): void {\n  while (Date.now() < end) {\n    ${MARK}\n    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5);\n  }\n}\n`;
  failsAt(waits(t, { [FILE]: looped }), FILE, 4);
  const number = `const sleep = 5\n${MARK}\nAtomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, sleep);\n`;
  failsAt(waits(t, { [FILE]: number }), FILE, 3);
});

test('a marked Atomics.wait in a function of another name is a fixed wait', (t) => {
  const text = `export function hold(ms: number): void {\n  ${MARK}\n  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);\n}\n`;
  failsAt(waits(t, { [FILE]: text }), FILE, 3);
});

test('one marker paces one sleep: a second sleep in the same loop is a fixed wait', (t) => {
  const text = poll(MARK).replace('    sleep(2000);\n', '    sleep(2000);\n    sleep(1);\n');
  failsAt(waits(t, { [FILE]: text }), FILE, 7);
});

test('a marked thread::sleep in a Rust loop that reads a clock passes, and outside it is a fixed wait', (t) => {
  const inside = `use std::time::{Duration, Instant};\npub fn wait_until(seen: impl Fn() -> bool, end: Instant) {\n    while !seen() && Instant::now() < end {\n        ${MARK}\n        std::thread::sleep(Duration::from_millis(50));\n    }\n}\n`;
  passes(waits(t, { 'crates/demo/tests/poll.rs': inside }));
  const outside = `use std::time::{Duration, Instant};\npub fn settle() -> Instant {\n    ${MARK}\n    std::thread::sleep(Duration::from_millis(50));\n    Instant::now()\n}\n`;
  failsAt(waits(t, { 'crates/demo/tests/poll.rs': outside }), 'crates/demo/tests/poll.rs', 4);
});

test('a marked thread::sleep in a closure a Rust loop header holds is a fixed wait', (t) => {
  const text = `use std::time::{Duration, Instant};\npub fn held(rows: &[u8], end: Instant) {\n    for row in rows.iter().filter(|_| {\n        ${MARK}\n        std::thread::sleep(Duration::from_millis(50));\n        Instant::now() < end\n    }) {\n        let _ = row;\n    }\n}\n`;
  failsAt(waits(t, { 'crates/demo/tests/poll.rs': text }), 'crates/demo/tests/poll.rs', 5);
});
