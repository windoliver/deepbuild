import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { rustTests } from '../scripts/proof-change.mjs';

const CHECKOUT = realpathSync(fileURLToPath(new URL('../', import.meta.url)));
const ISSUE = 91455;
const hexOf = (text) => createHash('sha256').update(text.trim().replace(/\s+/g, ' ')).digest('hex').slice(0, 8);
const TWO = hexOf('The value is two');
const READY = hexOf('The value is ready');
const FILE = `tests/acceptance/${ISSUE}/value.rs`;
const TWO_TEST = `criterion_${TWO}_the_value_is_two`;
const READY_TEST = `criterion_${READY}_the_value_is_ready`;

const RUST_TEST = `const BRACES: &str = "}\\n#[test]\\nfn criterion_${TWO}_inside_a_string() {";
const QUOTE: char = '"';

#[test]
fn ${TWO_TEST}() {
    assert_eq!(unit::value(), 2, "{BRACES}{QUOTE}");
}

#[test]
fn ${READY_TEST}() {
    let ready = unit::ready().expect("the value is ready");
    assert_eq!(ready, 2);
}
`;

const manifest = (tests) => `[package]\nname = "unit"\nversion = "0.0.0"\nedition = "2021"\n${tests}`;
const library = (value, ready) => `pub fn value() -> u32 {\n    ${value}\n}\n\npub fn ready() -> Option<u32> {\n    ${ready}\n}\n`;
const twin = (find, wrong) => JSON.stringify({ 'crates/unit/src/lib.rs': [{ find: [find], wrong: [wrong] }] });

function write(cwd, files) {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(cwd, path)), { recursive: true });
    writeFileSync(join(cwd, path), content);
  }
}

function scene(t) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-rust-tests-')));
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
  write(cwd, {
    '.gitignore': 'target/\n',
    'Cargo.toml': '[workspace]\nmembers = ["crates/unit"]\nresolver = "2"\n',
    'crates/unit/Cargo.toml': manifest(''),
    'crates/unit/src/lib.rs': library('1', 'None'),
  });
  execFileSync('cargo', ['generate-lockfile', '--offline'], { cwd, stdio: 'pipe' });
  git('add', '-A');
  git('commit', '-qm', 'base');
  git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  git('checkout', '-q', '-b', 'change');
  write(cwd, {
    'crates/unit/Cargo.toml': manifest(`\n[[test]]\nname = "acceptance_${ISSUE}_value"\npath = "../../${FILE}"\n`),
    'crates/unit/src/lib.rs': library('2', 'Some(2)'),
    [FILE]: RUST_TEST,
    [`tests/acceptance/${ISSUE}/twins.json`]: JSON.stringify({ [`#${ISSUE}.${TWO}`]: ['value-one'], [`#${ISSUE}.${READY}`]: ['never-ready'] }),
    [`tests/acceptance/${ISSUE}/twins/value-one/lines.json`]: twin('    2', '    1'),
    [`tests/acceptance/${ISSUE}/twins/never-ready/lines.json`]: twin('    Some(2)', '    None'),
  });
  git('add', '-A');
  git('commit', '-qm', `Make the value two and ready\n\nCloses #${ISSUE}`);
  const issues = join(dir, 'issues');
  write(issues, { [`${ISSUE}.md`]: 'Planted.\n\n### Acceptance criteria\n- [ ] The value is two\n- [ ] The value is ready\n\n### Proof\nNone.\n' });
  const env = { ...process.env, HOME: home, XDG_CACHE_HOME: join(home, '.cache'), CARGO_HOME: process.env.CARGO_HOME ?? join(process.env.HOME, '.cargo'), RUSTUP_HOME: process.env.RUSTUP_HOME ?? join(process.env.HOME, '.rustup'), DEEP_PROOF_ISSUES: issues, DEEP_APPROVERS: join(dir, 'no-approvers') };
  for (const name of ['DEEP_THROTTLE', 'DEEP_PERF_LOCK', 'NODE_TEST_CONTEXT', 'DEEP_PREFLIGHT', 'DEEP_OPEN_ISSUES', 'CARGO_TARGET_DIR', 'DEEP_BIN_DIR', 'RUSTC_WRAPPER']) delete env[name];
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

test('the trace reads a Rust acceptance file: its test that fails on its twin at an assert is proven, and its test that fails there at an expect leaves its criterion open, so Closes is refused naming only that criterion', async (t) => {
  const box = scene(t);
  const proof = await run(box, [process.execPath, join(CHECKOUT, 'scripts/proof.mjs'), 'trace']);
  const all = `exit ${proof.status}${proof.signal ? ` (${proof.signal})` : ''}\nstdout:\n${proof.stdout}\nstderr:\n${proof.stderr}`;
  const lines = proof.stdout.split('\n');
  assert.ok(lines.includes(`PASS before: ${FILE} › ${TWO_TEST}: failed on value-one at its assertion`), `the Rust test of the value is not proven on its twin\n${all}`);
  assert.deepEqual(lines.filter((line) => line.startsWith('PASS before: ') && line.includes(READY_TEST)), [], `a Rust test that fails on its twin before its assert reads proven\n${all}`);
  assert.deepEqual(lines.filter((line) => line.includes('inside_a_string')), [], `a test named inside a string literal is read as a test\n${all}`);
  assert.ok(lines.includes(`FAIL trace: Closes #${ISSUE} refused: this change is Part of #${ISSUE}; open: #${ISSUE}.${READY}`), `the trace does not leave only the unproven criterion open\n${all}`);
});

test('a Rust source\'s tests are its #[test] functions outside string, character and comment text, each from its first attribute to its closing brace', () => {
  const source = ['// #[test] fn commented() {}', 'const TEXT: &str = r#"#[test] fn raw() { "quoted" }"#;', '#[test]', '#[ignore = "slow {"]', 'fn kept<\'a>(text: &\'a str) {', '    let open = \'{\';', '    assert!("}".len() == 1);', '}', '', 'fn helper() {}', '', 'mod inner {', '    #[test]', '    fn nested() {}', '}', ''].join('\n');
  assert.deepEqual(rustTests(source).map(({ name, start, end, skipped }) => ({ name, start, end, skipped })), [{ name: 'kept', start: 3, end: 8, skipped: true }, { name: 'nested', start: 13, end: 14, skipped: false }]);
});
