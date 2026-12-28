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
  const text = `use std::time::{Duration, Instant};\npub fn held(rows: &[u8], end: Instant) {\n    for row in rows.iter().filter(|_| {\n        ${MARK}\n        std::thread::sleep(Duration::from_millis(50));\n        if Instant::now() > end { return false; }\n        true\n    }) {\n        let _ = row;\n    }\n}\n`;
  failsAt(waits(t, { 'crates/demo/tests/poll.rs': text }), 'crates/demo/tests/poll.rs', 5);
});

const loop = (body, header = 'true') =>
  `declare function sleep(ms: number): void;\ndeclare const end: number;\nexport function wait(seen: () => boolean): void {\n  while (${header}) {\n${body.map((line) => `    ${line}`).join('\n')}\n  }\n}\n`;
const BOUND = 'Date.now() < end';

test('a marked sleep in a function, an arrow with no braces or an unbounded loop inside a bounded loop is a fixed wait', (t) => {
  const called = loop(['const again = () => {', MARK, 'sleep(5);', '};', 'again();'], BOUND);
  const inner = loop(['while (!seen()) {', MARK, 'sleep(5);', '}'], BOUND);
  const bare = loop(['[1].forEach(() =>', MARK, 'sleep(5));']);
  const under = loop(['if (seen()) while (!seen()) {', MARK, 'sleep(5);', '}'], BOUND);
  const result = waits(t, { [FILE]: called, 'tests/acceptance/999/inner.ts': inner, 'tests/acceptance/999/bare.ts': bare.replace('true', BOUND), 'tests/acceptance/999/under.ts': under });
  failsAt(result, FILE, 7);
  failsAt(result, 'tests/acceptance/999/bare.ts', 7);
  failsAt(result, 'tests/acceptance/999/under.ts', 7);
  failsAt(result, 'tests/acceptance/999/inner.ts', 7);
});

test('a marked sleep is a fixed wait where the clock is compared by an inner loop or function, by a call, or not at all', (t) => {
  const inner = loop([`while (${BOUND}) {`, 'seen();', '}', MARK, 'sleep(5);']);
  const logged = loop(['console.log(Date.now() > 0);', MARK, 'sleep(5);']);
  const arrow = loop(['if (seen()) seen.call(() => Date.now());', MARK, 'sleep(5);']);
  const nested = loop(['const late = () => {', "if (Date.now() > end) throw new Error('late');", '};', MARK, 'sleep(5);']);
  const result = waits(t, { [FILE]: inner, 'tests/acceptance/999/logged.ts': logged, 'tests/acceptance/999/arrow.ts': arrow, 'tests/acceptance/999/nested.ts': nested });
  failsAt(result, FILE, 9);
  failsAt(result, 'tests/acceptance/999/nested.ts', 9);
  const header = loop([MARK, 'sleep(5);'], '[1].some((at) => { return Date.now() > at; })');
  const tried = loop(['try {', 'const late = () => {', "if (Date.now() > end) throw new Error('late');", '};', '} finally {', 'seen();', '}', MARK, 'sleep(5);']);
  const held = waits(t, { [FILE]: header, 'tests/acceptance/999/tried.ts': tried });
  failsAt(held, FILE, 6);
  failsAt(held, 'tests/acceptance/999/tried.ts', 13);
  failsAt(result, 'tests/acceptance/999/logged.ts', 7);
  failsAt(result, 'tests/acceptance/999/arrow.ts', 7);
});

test('marked sleeps pass after a throw that quotes a value, past a bracketed difference, and in the else, try and catch of the loop', (t) => {
  const quoted = loop(['if (Date.now() > end) throw new Error(`no ${String(end)} yet`);', MARK, 'sleep(5);'], '!seen()');
  const bracketed = loop(['if ((Date.now() - end) > 500) {', 'break;', '} else {', 'try {', MARK, 'sleep(5);', '} finally {', 'seen();', '}', '}']);
  const retried = loop(['try {', 'seen();', '} catch (error) {', 'if (end <= Date.now()) throw error;', MARK, 'sleep(5);', '}']);
  const either = loop(['if (!seen() || end > 0) {', MARK, 'sleep(5);', '}'], BOUND);
  passes(waits(t, { [FILE]: quoted, 'tests/acceptance/999/bracketed.ts': bracketed, 'tests/acceptance/999/retried.ts': retried, 'tests/acceptance/999/either.ts': either }));
});

test('the marked Atomics.wait passes in an arrow with braces and a function bound to sleep, once for each marker', (t) => {
  const made = '// deadline: sleep is the pause itself; each call of it is judged where it stands';
  const wait = 'Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);';
  const arrow = `export const sleep = (ms: number): void => {\n  ${made}\n  ${wait}\n};\n`;
  const bound = `export const sleep = function (ms: number): void {\n  ${made}\n  ${wait}\n};\n`;
  passes(waits(t, { [FILE]: arrow, 'tests/acceptance/999/bound.ts': bound }));
  failsAt(waits(t, { [FILE]: arrow.replace(`${wait}\n`, `${wait}\n  ${wait}\n`) }), FILE, 4);
});

test('a marked timer called through the name sleep is a fixed wait in a loop that compares a clock', (t) => {
  const text = `import { setTimeout as sleep } from 'node:timers/promises';\nexport async function wait(end: number): Promise<void> {\n  while (Date.now() < end) {\n    ${MARK}\n    await sleep(5);\n  }\n}\n`;
  failsAt(waits(t, { [FILE]: text }), FILE, 5);
});

test('a marked thread::sleep passes in a Rust loop whose if compares elapsed time, and in a thread the loop spawns it is a fixed wait', (t) => {
  const inside = `use std::time::{Duration, Instant};\npub fn wait_until(seen: impl Fn() -> bool, start: Instant) {\n    loop {\n        if seen() { break; }\n        if start.elapsed().as_millis() > 500 { panic!("late"); }\n        ${MARK}\n        std::thread::sleep(Duration::from_millis(50));\n    }\n}\n`;
  passes(waits(t, { 'crates/demo/tests/poll.rs': inside }));
  const spawned = `use std::time::{Duration, Instant};\npub fn spawn_each(end: Instant) {\n    while Instant::now() < end {\n        std::thread::spawn(move || {\n            ${MARK}\n            std::thread::sleep(Duration::from_millis(50));\n        });\n    }\n}\n`;
  failsAt(waits(t, { 'crates/demo/tests/poll.rs': spawned }), 'crates/demo/tests/poll.rs', 6);
});
