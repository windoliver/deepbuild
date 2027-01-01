import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const CHECKOUT = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
export const SLOW = { timeout: 1_500_000 };
export const SUITE = 9588;
export const LIST = 'scripts/twins-without-files.json';
export const WHOLE_LIST = 'scripts/whole-file-twins.json';
export const folderOf = (twin) => `tests/acceptance/${SUITE}/twins/${twin}`;
export const GONE = folderOf('gone');
export const KEPT = folderOf('kept');
export const UNNAMED = folderOf('unnamed');
export const NO_FILES_LINE = `FAIL twins: ${GONE}: has no files`;
export const NO_FILES_FIX = "  Fix: Plant the wrong program as its wrong lines in the twin's lines.json, by the blind job of its suite (tests/acceptance/1832/README.md, The line form); the before lane reads a twin only from its folder.";
export const ADDED_LINE = `${NO_FILES_LINE}; scripts/twins-without-files.json at the merge base doesn't name it, and a twin is never added to the list`;
export const staleLine = (folder) => `FAIL twins: ${folder}: named in scripts/twins-without-files.json, but has files or no twins.json names it`;
export const STALE_FIX = '  Fix: Take each stale entry off scripts/twins-without-files.json: the list only shrinks.';
export const LEFT_ONE = '  twins without files: 1 left, each named in scripts/twins-without-files.json';

const ENV_OUT = ['NODE_TEST_CONTEXT', 'NODE_V8_COVERAGE', '__STRYKER_ACTIVE_MUTANT__', 'DEEP_THROTTLE', 'DEEP_PERF_LOCK', 'DEEP_PREFLIGHT', 'DEEP_OPEN_ISSUES',
  'CARGO_TARGET_DIR', 'DEEP_PROOF_ISSUES', 'DEEP_APPROVERS', 'DEEP_PROOF_VITEST_REPORT', 'DEEP_HUB_PLANT', 'DEEP_PROOF_EARLIER'];

export const criterionId = (issue, text) => `#${issue}.${createHash('sha256').update(text.trim().replace(/\s+/g, ' ')).digest('hex').slice(0, 8)}`;
export const json = (value) => `${JSON.stringify(value, null, 2)}\n`;

export function sandbox(t) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-6588-')));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const home = join(dir, 'home');
  mkdirSync(home);
  const env = { ...process.env, HOME: home, XDG_CACHE_HOME: join(home, '.cache'), PATH: [dirname(process.execPath), process.env.PATH].join(delimiter), npm_config_offline: 'true', npm_config_update_notifier: 'false' };
  for (const name of ENV_OUT) delete env[name];
  for (const name of Object.keys(env)) if (/^npm_(?!config_offline$|config_update_notifier$)/i.test(name)) delete env[name];
  return { dir, env };
}

function write(cwd, files) {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(cwd, path)), { recursive: true });
    writeFileSync(join(cwd, path), content);
  }
}

const GIT = ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null'];
export const git = (cwd, ...args) => execFileSync('git', [...GIT, ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

export function repository(box, { name = 'repo', base, change, message = `Part of #${SUITE}: a scratch change` }) {
  const cwd = join(box.dir, name);
  mkdirSync(cwd, { recursive: true });
  write(cwd, base);
  git(cwd, 'init', '-q', '-b', 'main');
  git(cwd, 'add', '-A');
  git(cwd, 'commit', '-qm', 'base');
  git(cwd, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
  if (change) {
    git(cwd, 'checkout', '-q', '-b', 'change');
    write(cwd, change);
    git(cwd, 'add', '-A');
    git(cwd, 'commit', '-qm', message);
  }
  return cwd;
}

export function run(argv, { cwd, env, timeout = 1_200_000 }) {
  const result = spawnSync(argv[0], argv.slice(1), { cwd, env, encoding: 'utf8', timeout, maxBuffer: 256 * 1024 * 1024 });
  return { status: result.status, signal: result.signal, error: result.error?.message, stdout: result.stdout ?? '', stderr: result.stderr ?? '' };
}

const tail = (text, size = 8_000) => (text.length > size ? `…${text.slice(-size)}` : text).replace(/^/gm, '| ');
export const show = (result) => `exit ${result.status}${result.signal ? ` (${result.signal})` : ''}${result.error ? ` (${result.error})` : ''}\nstdout:\n${tail(result.stdout)}\nstderr:\n${tail(result.stderr, 3_000)}`;
export const linesOf = (result) => result.stdout.split('\n').filter((line) => line !== '');

export const lint = (box, args = []) => run([process.execPath, join(CHECKOUT, 'scripts/twins-lint.mjs'), ...args], { cwd: CHECKOUT, env: box.env, timeout: 600_000 });

export const LINES = json({ 'src/a.mjs': [{ find: ['export const a = 1;'], wrong: ['export const a = 2;'] }] });

export function lintFixture(box, { baseList = [], headList = baseList, named = ['gone', 'kept'] } = {}) {
  const base = {
    '.gitignore': 'node_modules\n',
    'src/a.mjs': 'export const a = 1;\n',
    [WHOLE_LIST]: json([]),
    [LIST]: json(baseList),
    [`tests/acceptance/${SUITE}/twins.json`]: json({ [criterionId(SUITE, 'A planted criterion of the scratch suite')]: named }),
    [`${KEPT}/lines.json`]: LINES,
  };
  const change = JSON.stringify(headList) === JSON.stringify(baseList) ? null : { [LIST]: json(headList) };
  return repository(box, { base, change });
}

export const lintAt = (box, cwd, args = []) => lint(box, ['--root', cwd, ...args]);

export function assertExit(result, status) {
  assert.ok(result.signal === null && typeof result.status === 'number', `the lint did not run to its end\n${show(result)}`);
  assert.equal(result.status, status, `the lint exited ${result.status}, not ${status}\n${show(result)}`);
}

export function assertPrintsOnce(result, line) {
  assert.equal(linesOf(result).filter((each) => each === line).length, 1, `the lint does not print, once, the line\n${line}\n${show(result)}`);
}

export const failLines = (result) => linesOf(result).filter((line) => line.startsWith('FAIL twins: '));
export const naming = (result, folder) => linesOf(result).filter((line) => line.includes(`${folder}:`) || line.endsWith(folder));

export function mergeBaseLint(box) {
  const at = git(CHECKOUT, 'merge-base', 'HEAD', 'origin/main').trim();
  assert.match(at, /^[0-9a-f]{40}$/, 'this checkout has no merge base with origin/main');
  const folder = join(box.dir, 'merge-base');
  mkdirSync(folder, { recursive: true });
  const archive = execFileSync('git', ['-C', CHECKOUT, 'archive', '--format=tar', at, '--', 'scripts', 'package.json'], { maxBuffer: 512 * 1024 * 1024 });
  execFileSync('tar', ['-x', '-C', folder], { input: archive });
  if (existsSync(join(CHECKOUT, 'node_modules'))) symlinkSync(join(CHECKOUT, 'node_modules'), join(folder, 'node_modules'));
  return (args = []) => run([process.execPath, join(folder, 'scripts/twins-lint.mjs'), '--root', CHECKOUT, ...args], { cwd: CHECKOUT, env: box.env, timeout: 600_000 });
}

const issueBody = (criteria) => `Planted for the #6588 acceptance tests.\n\n### Acceptance criteria\n${criteria.map((text) => `- [ ] ${text}`).join('\n')}\n\n### Proof\nOutput pasted.\n`;

export function beforeLane(box, cwd, criteria) {
  const folder = join(box.dir, 'issues');
  write(folder, { [`${SUITE}.md`]: issueBody(criteria) });
  return run([process.execPath, join(CHECKOUT, 'scripts/proof.mjs'), 'before'], { cwd, env: { ...box.env, DEEP_PROOF_ISSUES: folder } });
}

const STATE = /^(?:PASS|FAIL|BLOCKED|INVALID|INCONCLUSIVE) /;
export const named = (path, name) => `${path} › ${name}`;
export const laneLinesFor = (result, key) => result.stdout.split('\n').filter((line) => STATE.test(line) && line.includes(` before: ${key}: `));
