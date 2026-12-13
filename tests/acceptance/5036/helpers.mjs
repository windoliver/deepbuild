import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { dump, launch, stop, tree, write } from '../1115/helpers.mjs';
import { sandbox } from '../2820/helpers.mjs';
import { compare as counted, listed, READ_MS, RECORD_MS, rowsOf, show, theRecord } from '../3065/helpers.mjs';

export { show };
export const TEST = { timeout: RECORD_MS + 6 * READ_MS };
export const CRATES = ['deep-hook', 'deep-show', 'deep-tally', 'deep-wire'];
export const LIB = (crate) => `crates/${crate}/src/lib.rs`;

export const T = {
  hook: 'tests/fixture-5036-hook.test.mjs',
  open: 'tests/fixture-5036-open.test.mjs',
  both: 'tests/fixture-5036-both.test.mjs',
};

const manifest = (name, deps = []) => `[package]\nname = "${name}"\nversion = "0.1.0"\nedition = "2021"\npublish = false\n${deps.length ? `\n[dependencies]\n${deps.map((dep) => `${dep} = { path = "../${dep}" }\n`).join('')}` : ''}`;

function workspace(box) {
  const files = {
    'Cargo.toml': `[workspace]\nresolver = "2"\nmembers = [${CRATES.map((name) => `"crates/${name}"`).join(', ')}]\n`,
    'crates/deep-wire/Cargo.toml': manifest('deep-wire'),
    [LIB('deep-wire')]: 'pub fn wires() -> u32 {\n    2\n}\n',
    'crates/deep-hook/Cargo.toml': manifest('deep-hook', ['deep-wire']),
    [LIB('deep-hook')]: 'pub fn hooks() -> u32 {\n    deep_wire::wires() + 1\n}\n',
    'crates/deep-hook/src/main.rs': 'fn main() {\n    println!("deep-hook {}", deep_hook::hooks());\n}\n',
    'crates/deep-show/Cargo.toml': manifest('deep-show'),
    [LIB('deep-show')]: 'pub fn layers() -> u32 {\n    3\n}\n',
    'crates/deep-show/src/main.rs': 'fn main() {\n    println!("deep-show {}", deep_show::layers());\n}\n',
    'crates/deep-tally/Cargo.toml': manifest('deep-tally'),
    [LIB('deep-tally')]: 'pub fn tally() -> u32 {\n    4\n}\n',
  };
  const scratch = join(box.dir, 'lock');
  mkdirSync(scratch, { recursive: true });
  write(scratch, files);
  const result = spawnSync('cargo', ['generate-lockfile', '--offline'], { cwd: scratch, env: box.env, encoding: 'utf8' });
  assert.equal(result.status, 0, `cargo can't run in the sandbox, so the fixture has no workspace: ${result.error?.message ?? result.stderr}`);
  return { ...files, 'Cargo.lock': readFileSync(join(scratch, 'Cargo.lock'), 'utf8') };
}

const fixtureTest = (title, commands) => `import assert from 'node:assert/strict';
import test from 'node:test';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

let root = dirname(fileURLToPath(import.meta.url));
while (!existsSync(join(root, 'Cargo.toml')) && dirname(root) !== root) root = dirname(root);
const WORKSPACE = ${JSON.stringify(CRATES)};

test(${JSON.stringify(title)}, () => {
  assert.equal(WORKSPACE.length, ${CRATES.length});
${commands.map((args) => `  {
    const result = spawnSync('cargo', ${JSON.stringify(args)}, { cwd: root, encoding: 'utf8' });
    assert.equal(result.status, 0, result.error?.message ?? result.stderr);
  }
`).join('')}});
`;

function files(box) {
  return {
    '.gitignore': 'node_modules\n/target\n',
    ...workspace(box),
    [T.hook]: fixtureTest('starts cargo build -p deep-hook', [['build', '-p', 'deep-hook', '--locked', '--offline']]),
    [T.open]: fixtureTest('starts cargo test with no package selection', [['test', '--locked', '--offline']]),
    [T.both]: fixtureTest('starts cargo build -p deep-hook, then cargo build -p deep-show', [['build', '-p', 'deep-hook', '--locked', '--offline'], ['build', '-p', 'deep-show', '--locked', '--offline']]),
  };
}

async function run(box, fx, argv, ms) {
  const child = launch(box, argv, { cwd: fx.cwd, env: fx.env });
  let timer;
  const result = await Promise.race([child.done, new Promise((done) => { timer = setTimeout(() => done(null), ms); })]); // deadline: turns a hung recording into a failure
  clearTimeout(timer);
  if (!result) stop(child);
  return result;
}

const cleanups = [];
export function cleanup() {
  for (const fn of cleanups.splice(0).reverse()) fn();
}

let made = null;
export function recorded() {
  made ??= (async () => {
    const box = sandbox({ after: (fn) => cleanups.push(fn) });
    const { cwd } = tree(box, files(box));
    const tmp = join(box.dir, 'tmp');
    mkdirSync(tmp, { recursive: true });
    const fx = { cwd, env: { TMPDIR: tmp } };
    const record = await run(box, fx, [process.execPath, 'scripts/reach.mjs', 'record', ...Object.values(T)], RECORD_MS);
    return { box, fx, record };
  })();
  return made;
}

export function crateRow(shared, file) {
  const { json, path } = theRecord(shared);
  const rows = rowsOf(shared.fx, json, file);
  assert.equal(rows.length, 1, `${file} ran whole and passed, and ${path} has ${rows.length} rows for it:\n${show(json)}\nnode scripts/reach.mjs record:\n${shared.record ? dump(shared.record) : 'it did not end in its time and was stopped'}`);
  const [row] = rows;
  assert.ok(Array.isArray(row.crates) && row.crates.every((name) => typeof name === 'string'), `the row of ${file}, which started cargo, has no list of crates named crates: ${show(row)}`);
  return { row, crates: [...new Set(row.crates)].sort() };
}

export async function reached(shared, path, files) {
  const selection = await listed(shared, [path]);
  for (const file of files) assert.ok(selection.tests.includes(file), `the fixture is not what this test needs: affected.mjs --list ${path} doesn't select ${file}\n${selection.stdout}`);
  const counts = await counted(shared, [path]);
  const not = new Set([...counts.said.matchAll(/^NOT REACHED (\S+)\s*$/gm)].map(([, file]) => file));
  return { reaches: (file) => !not.has(file), said: counts.said };
}
