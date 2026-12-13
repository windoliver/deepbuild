import { spawnSync } from 'node:child_process';
import { constants, copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readlinkSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const MAC = 'aarch64-apple-darwin';
export const CHECK = 'scripts/crate-copies.mjs';
export const LIST = 'scripts/crate-copies.json';

export function plainEnv() {
  const env = {};
  for (const [key, value] of Object.entries(process.env)) if (!key.startsWith('GIT_')) env[key] = value;
  return env;
}

export function run(command, args, cwd, extra = {}) {
  return spawnSync(command, args, { cwd, env: plainEnv(), encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, ...extra });
}

export function git(cwd, ...args) {
  const r = run('git', ['-c', 'user.name=acceptance', '-c', 'user.email=acceptance@example.invalid', '-c', 'commit.gpgsign=false', ...args], cwd);
  assert.equal(r.status, 0, `INCONCLUSIVE: git ${args.join(' ')} failed in ${cwd}: ${r.stderr}`);
  return r.stdout;
}

export function metadata(dir, { locked = true } = {}) {
  const args = ['metadata', '--offline', '--format-version', '1', '--filter-platform', MAC];
  if (locked) args.push('--locked');
  const r = run('cargo', args, dir, { timeout: 300_000 }); // deadline: cargo metadata reads manifests only; a stuck package-cache lock must not hang the file
  assert.ok(!r.error && r.status === 0, `INCONCLUSIVE: cargo ${args.join(' ')} failed in ${dir}: ${r.error?.message ?? r.stderr.split('\n').filter((l) => /^error/.test(l)).join(' ')}`);
  return JSON.parse(r.stdout);
}

export function built(meta) {
  const byId = new Map(meta.packages.map((p) => [p.id, p]));
  const nodes = new Map(meta.resolve.nodes.map((n) => [n.id, n]));
  const seen = new Set();
  const stack = [...meta.workspace_members];
  while (stack.length) {
    const id = stack.pop();
    if (seen.has(id)) continue;
    seen.add(id);
    for (const dep of nodes.get(id)?.deps ?? []) if (dep.dep_kinds.some((k) => k.kind === null || k.kind === 'build')) stack.push(dep.pkg);
  }
  return [...seen].map((id) => byId.get(id));
}

export function fromOutside(meta) {
  const members = new Set(meta.workspace_members);
  return built(meta).filter((p) => !members.has(p.id));
}

export function ours(meta) {
  const members = new Set(meta.workspace_members);
  const vendor = `${join(meta.workspace_root, 'vendor')}${sep}`;
  return (p) => members.has(p.id) || p.manifest_path.startsWith(vendor);
}

export function exportCommit(commit, prefix) {
  const known = run('git', ['cat-file', '-e', `${commit}^{commit}`], REPO);
  assert.equal(known.status, 0, `INCONCLUSIVE: commit ${commit} is not in this clone`);
  const dir = mkdtempSync(join(tmpdir(), prefix));
  const tar = run('sh', ['-c', `git archive ${commit} Cargo.toml Cargo.lock .cargo crates vendor rust-toolchain.toml | tar -x -C "$1"`, 'sh', dir], REPO);
  assert.equal(tar.status, 0, `INCONCLUSIVE: git archive ${commit} failed: ${tar.stderr}`);
  return dir;
}

export function copyCheckout(prefix) {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  const listed = run('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], REPO);
  assert.equal(listed.status, 0, `INCONCLUSIVE: git ls-files failed: ${listed.stderr}`);
  for (const file of listed.stdout.split('\0').filter(Boolean)) {
    const from = join(REPO, file);
    const stat = lstatSync(from, { throwIfNoEntry: false });
    if (!stat) continue;
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    if (stat.isSymbolicLink()) symlinkSync(readlinkSync(from), join(dir, file));
    else if (stat.isFile()) copyFileSync(from, join(dir, file), constants.COPYFILE_FICLONE);
  }
  git(dir, 'init', '-q');
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '--no-verify', '-m', 'the checkout as the test found it');
  return dir;
}

export function remove(dir) {
  if (dir && existsSync(dir)) rmSync(dir, { recursive: true, force: true });
}

export function runCheck(cwd) {
  const r = run(process.execPath, [join(cwd, CHECK)], cwd, { timeout: 900_000 }); // deadline: the check reads cargo metadata per platform and builds nothing
  assert.ok(!r.error, `INCONCLUSIVE: ${CHECK} could not run: ${r.error?.message}`);
  const findings = [];
  for (const line of r.stdout.split('\n')) {
    if (/^(?:PASS|FAIL|BLOCKED|INVALID|INCONCLUSIVE) crate-copies\b/.test(line)) findings.push(line);
    else if (findings.length && /^\s/.test(line)) findings[findings.length - 1] += `\n${line}`;
  }
  return { status: r.status, stdout: r.stdout, stderr: r.stderr, findings, fails: findings.filter((f) => f.startsWith('FAIL ')) };
}

export function names(text, word) {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?<![\\w-])${escaped}(?![\\w-])`).test(text);
}
