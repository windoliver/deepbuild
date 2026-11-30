import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const ROOT = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
export const LIST = '.deepbuild/approvers';
export const MERGE = 'merge\n';
export const FIRST = 'tests/first.test.mjs';
export const SECOND = 'tests/second.test.mjs';
export const STAND_IN = 'stand-in.mjs';
const tag = (words) => `#93850.${createHash('sha256').update(words).digest('hex').slice(0, 8)}`;
const source = (words) => `import { test } from 'node:test';\nimport assert from 'node:assert/strict';\ntest('${tag(words)} ${words}', () => { assert.equal(2 + 2, 4); });\n`;
const SOURCES = { [FIRST]: source('the first receipt is checked'), [SECOND]: source('the second receipt is checked') };

export function put(file, text) { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, text); }
export function world(t) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'd3850-')));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const home = join(dir, 'home');
  mkdirSync(home);
  return { dir, home };
}
export function env(home) {
  return { PATH: `${dirname(process.execPath)}:${process.env.PATH ?? '/usr/bin:/bin'}`, HOME: home,
    TMPDIR: home, XDG_CONFIG_HOME: join(home, '.config'), XDG_CACHE_HOME: join(home, '.cache'),
    GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C', NO_COLOR: '1' };
}
export function run(w, command, args, options = {}) {
  // deadline: a guard or git child that hangs fails its test here, where it would otherwise hold the suite
  const result = spawnSync(command, args, { cwd: w.repo ?? w.dir, env: env(w.home), encoding: 'utf8', timeout: 60_000, maxBuffer: 8 * 1024 * 1024, ...options });
  assert.ok(!result.error, `BLOCKED: cannot run ${command}: ${result.error?.code ?? ''}`);
  assert.equal(result.signal, null, `BLOCKED: ${command} ended by ${result.signal}`);
  return { ...result, out: (result.stdout ?? '') + (result.stderr ?? '') };
}
export function git(w, ...args) {
  const r = run(w, 'git', ['-c', 'core.hooksPath=/dev/null', '-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
    '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', ...args]);
  assert.equal(r.status, 0, `BLOCKED: fixture git ${args[0]} failed: ${r.out}`);
  return r.stdout.trim();
}
export function repository(t, list) {
  const w = world(t);
  w.repo = join(w.dir, 'repo');
  mkdirSync(w.repo);
  git(w, 'init', '-q', '-b', 'main');
  put(join(w.repo, LIST), list);
  for (const [path, text] of Object.entries(SOURCES)) put(join(w.repo, path), text);
  put(join(w.repo, 'scripts/proof-guard.mjs'), 'export const lanes = "on main";\n');
  w.base = commit(w, 'base');
  git(w, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
  git(w, 'checkout', '-q', '-b', 'session/3850');
  return w;
}
export function commit(w, message) {
  git(w, 'add', '-A');
  git(w, 'commit', '-q', '-m', message);
  return git(w, 'rev-parse', 'HEAD');
}
export function skip(w, path) { put(join(w.repo, path), SOURCES[path].replace('test(', 'test.skip(')); }
export function relist(w, list) { put(join(w.repo, LIST), list); }
export function link(w, path) {
  put(join(w.repo, STAND_IN), SOURCES[path]);
  rmSync(join(w.repo, path));
  symlinkSync(join('..', STAND_IN), join(w.repo, path));
  const sha = commit(w, `Replace ${path} by a symbolic link`);
  assert.match(git(w, 'ls-tree', sha, '--', path), /^120000 /, `BLOCKED: fixture git did not record ${path} as a symbolic link`);
  return sha;
}
export function note(w, name = 'note.txt') { put(join(w.repo, name), `Unguarded work in ${name}.\n`); }

export function guard(t, w, label) {
  const r = run(w, process.execPath, [join(ROOT, 'scripts/proof.mjs'), 'guard']);
  t.diagnostic(`${label}: exit ${r.status}\n${r.out}`);
  return r;
}
export const lines = (r, state) => r.stdout.split('\n').filter((line) => line.startsWith(`${state} guard:`));
export function refuses(r, label, name) {
  assert.equal(r.status, 1, `${label}: the guard must exit 1\n${r.out}`);
  assert.ok(lines(r, 'FAIL').some((line) => line.includes(name)), `${label}: a FAIL guard line must name ${name}\n${r.out}`);
}
export function fails(r, label, ...names) {
  assert.equal(r.status, 1, `${label}: the guard must exit 1\n${r.out}`);
  assert.ok(lines(r, 'FAIL').length, `${label}: expected FAIL guard lines, not a crash or BLOCKED\n${r.out}`);
  for (const name of names) {
    assert.ok(lines(r, 'FAIL').some((line) => line.includes(name)), `${label}: a FAIL guard line must name ${name}\n${r.out}`);
    assert.ok(!lines(r, 'PASS').some((line) => line.includes(name)), `${label}: no PASS guard line may let ${name} through\n${r.out}`);
  }
}
export function reviewed(r, label, name, sha) {
  assert.equal(r.status, 0, `${label}: the guard must exit 0\n${r.out}`);
  assert.doesNotMatch(r.stdout, /^(?:FAIL|BLOCKED|INVALID|INCONCLUSIVE) guard:/m, `${label}\n${r.out}`);
  const named = lines(r, 'PASS').filter((line) => line.includes(name));
  assert.ok(named.length, `${label}: a PASS guard line must name ${name}\n${r.out}`);
  const ending = named.map((line) => /for review at merge \((?:commit )?([0-9a-f]{7,40})\)$/.exec(line)).find(Boolean);
  assert.ok(ending, `${label}: the PASS guard line naming ${name} must end "for review at merge" and the commit in parentheses\n${r.out}`);
  assert.ok(sha.startsWith(ending[1]), `${label}: the commit in parentheses must be the edit's own, ${sha}, not ${ending[1]}\n${r.out}`);
}
const ASK = `const [, module, base, head, ...items] = process.argv;
const { approvedItems } = await import(module);
const approved = approvedItems(process.cwd(), base, head);
console.log(JSON.stringify(items.map((item) => approved.includes(item))));
`;
export function approvedAnswers(t, w, label, head, items) {
  const r = run(w, process.execPath, ['--input-type=module', '-e', ASK, pathToFileURL(join(ROOT, 'scripts/benchmark.mjs')).href, w.base, head, ...items]);
  t.diagnostic(`${label}: exit ${r.status}\n${r.out}`);
  assert.equal(r.status, 0, `BLOCKED: cannot ask approvedItems of scripts/benchmark.mjs: ${r.out}`);
  return JSON.parse(r.stdout.trim().split('\n').at(-1));
}
