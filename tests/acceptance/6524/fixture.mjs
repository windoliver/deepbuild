import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const PROOF = fileURLToPath(new URL('../../../scripts/proof.mjs', import.meta.url));
const ISSUE = 9524;
const IN_SUITE = `tests/acceptance/${ISSUE}`;
const tagOf = (criterion) => `#${ISSUE}.${createHash('sha256').update(criterion).digest('hex').slice(0, 8)}`;
const CRITERIA = {
  own: 'Its own text holds the tag',
  helper: 'A helper holds the tag',
  path: 'A file a call names by its path holds the tag',
  rust: 'A Rust test holds the tag',
};
const TAGS = Object.fromEntries(Object.entries(CRITERIA).map(([form, criterion]) => [form, tagOf(criterion)]));

export const OWN = { file: `${IN_SUITE}/own.test.mjs`, name: `${TAGS.own} its own text holds the tag and reads 42` };
export const HELPER = { file: `${IN_SUITE}/helper.test.mjs`, name: `${TAGS.helper} a name taken from a helper reads 42` };
export const BY_PATH = { file: `${IN_SUITE}/by-path.test.mjs`, name: `${TAGS.path} a file a call names by its path reads 42` };
export const RUST = { file: `${IN_SUITE}/criterion.rs` };
export const TAGGED_TEST_FILES = [OWN.file, HELPER.file, BY_PATH.file, RUST.file];
const UNTAGGED = 200;

export const provenOnTheMergeBase = ({ file, name }) => `PASS before: ${file} › ${name}: failed on the merge base at its assertion`;
export const rustStateLine = ({ file }) => `BLOCKED before: ${file}: cannot run on the change: no [[test]] target of a crate names it`;

const testFile = (head, title, extra = '') => `import assert from 'node:assert/strict';\nimport test from 'node:test';\nimport { answer } from '../../../src/answer.mjs';\n${head}\ntest(${title}, () => {\n${extra}  assert.equal(answer(), 42);\n});\n`;

function fixtureFiles({ answer, editedOwn = false }) {
  return {
    'src/answer.mjs': `export const answer = () => ${answer};\n`,
    'Cargo.toml': '[package]\nname = "fixture"\nversion = "0.1.0"\nedition = "2021"\n',
    'src/lib.rs': 'pub fn answer() -> u32 {\n    42\n}\n',
    [OWN.file]: testFile('', JSON.stringify(OWN.name), editedOwn ? '  assert.notEqual(answer(), 41);\n' : ''),
    [`${IN_SUITE}/tag-helper.mjs`]: `export const TAG = '${TAGS.helper}';\n`,
    [HELPER.file]: testFile("import { TAG } from './tag-helper.mjs';\n", '`${TAG} a name taken from a helper reads 42`'),
    [`${IN_SUITE}/tagged-by-path.mjs`]: `export const TAG = '${TAGS.path}';\n`,
    [BY_PATH.file]: testFile("const { TAG } = await import(new URL('./tagged-by-path.mjs', import.meta.url));\n", '`${TAG} a file a call names by its path reads 42`'),
    [RUST.file]: `#[test]\nfn criterion_${TAGS.rust.slice(-8)}_a_rust_test_reads_42() {\n    assert_eq!(40 + 2, 42);\n}\n`,
    ...Object.fromEntries(Array.from({ length: UNTAGGED }, (_, index) => [`tests/plain/untagged-${index + 1}.test.mjs`, `import test from 'node:test';\n\ntest('untagged file ${index + 1} runs', () => {});\n`])),
  };
}

export function write(cwd, files) {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(cwd, path)), { recursive: true });
    writeFileSync(join(cwd, path), content);
  }
}

export const gitIn = (cwd) => (...args) => execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { cwd, stdio: 'pipe', timeout: 300_000, maxBuffer: 1 << 28 });

export function startRepository(cwd, files) {
  const git = gitIn(cwd);
  write(cwd, files);
  git('init', '-q', '-b', 'main');
  git('add', '-A', '-f', '.');
  git('commit', '-qm', 'Base');
  git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  return git;
}

const LEFT_OUT = ['NODE_TEST_CONTEXT', 'NODE_V8_COVERAGE', '__STRYKER_ACTIVE_MUTANT__', 'CARGO_TARGET_DIR'];

function cleanEnvironment(home) {
  const kept = Object.entries(process.env).filter(([name]) => !LEFT_OUT.includes(name) && !/^(?:DEEP_|npm_)/i.test(name));
  const cargoHome = process.env.CARGO_HOME ?? join(homedir(), '.cargo');
  const rustupHome = process.env.RUSTUP_HOME ?? join(homedir(), '.rustup');
  return { ...Object.fromEntries(kept), HOME: home, XDG_CACHE_HOME: join(home, '.cache'), CARGO_HOME: cargoHome, RUSTUP_HOME: rustupHome, PATH: [dirname(process.execPath), join(cargoHome, 'bin'), process.env.PATH].join(delimiter), npm_config_offline: 'true', npm_config_update_notifier: 'false' };
}

const quoted = (text) => text.replace(/^/gm, '| ');

export function scratchBox(t, prefix) {
  const box = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
  t.after(() => rmSync(box, { recursive: true, force: true, maxRetries: 5 }));
  const [home, repo, issues] = ['home', 'repo', 'issues'].map((name) => join(box, name));
  for (const folder of [home, repo, issues]) mkdirSync(folder);
  return { home, repo, issues };
}

export function runBeforeLane({ home, repo, issues }, timeout) {
  const run = spawnSync(process.execPath, [PROOF, 'before'], { cwd: repo, env: { ...cleanEnvironment(home), DEEP_PROOF_ISSUES: issues }, encoding: 'utf8', timeout, maxBuffer: 1 << 28 });
  return { lines: run.stdout.split('\n'), shown: `exit ${run.status} ${run.signal ?? ''} ${run.error?.message ?? ''}\nstdout:\n${quoted(run.stdout)}\nstderr:\n${quoted(run.stderr)}` };
}

export function beforeLaneOnTheFixture(t, { namesTheIssue }) {
  const box = scratchBox(t, 'deep-6524-');
  write(box.issues, { [`${ISSUE}.md`]: `### Acceptance criteria\n${Object.values(CRITERIA).map((criterion) => `- [ ] ${criterion}`).join('\n')}\n` });
  const git = startRepository(box.repo, namesTheIssue ? Object.fromEntries(Object.entries(fixtureFiles({ answer: 41 })).filter(([path]) => !path.startsWith('tests/'))) : fixtureFiles({ answer: 41 }));
  git('checkout', '-q', '-b', 'change');
  write(box.repo, namesTheIssue ? fixtureFiles({ answer: 42 }) : { 'src/answer.mjs': 'export const answer = () => 42;\n', [OWN.file]: fixtureFiles({ answer: 42, editedOwn: true })[OWN.file] });
  git('add', '-A', '-f', '.');
  git('commit', '-qm', namesTheIssue ? `Answer 42\n\nPart of #${ISSUE}` : 'Answer 42');
  return runBeforeLane(box, 480_000);
}

export function listedAndReadInFull(lines) {
  const found = lines.filter((line) => /^(?:[A-Z]+ )?before: /.test(line) && /\blisted\b/.test(line) && /\bread\b/.test(line) && /\bin full\b/.test(line));
  if (found.length !== 1) return null;
  const numbers = [...found[0].matchAll(/\d(?:[\d,]*\d)?/g)].map(([number]) => Number(number.replaceAll(',', '')));
  if (numbers.length !== 2) return null;
  const [first, second] = numbers;
  return found[0].search(/\blisted\b/) < found[0].search(/\bread\b/) ? { listed: first, read: second } : { listed: second, read: first };
}
