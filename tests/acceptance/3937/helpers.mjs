import { execFileSync, spawnSync } from 'node:child_process';
import { constants, copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ID = '#3937.0430567a';
export const root = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));

const GIT = ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null'];
export const git = (cwd, ...args) => execFileSync('git', [...GIT, ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 256 * 1024 * 1024 });
export const listed = (cwd) => git(cwd, 'ls-files', '-z', '--cached', '--others', '--exclude-standard').split('\0').filter(Boolean);

export function copyTree() {
  const copy = realpathSync(mkdtempSync(join(tmpdir(), 'blind-3937-')));
  for (const path of listed(root)) {
    const from = join(root, path);
    let stat;
    try {
      stat = lstatSync(from);
    } catch {
      continue;
    }
    if (path === 'node_modules' || stat.isDirectory()) continue;
    const to = join(copy, path);
    mkdirSync(dirname(to), { recursive: true });
    if (stat.isSymbolicLink()) symlinkSync(readlinkSync(from), to);
    else copyFileSync(from, to, constants.COPYFILE_FICLONE);
  }
  git(copy, 'init', '-q', '-b', 'main');
  writeFileSync(join(copy, '.git/info/exclude'), 'node_modules\n');
  if (existsSync(join(root, 'node_modules'))) symlinkSync(realpathSync(join(root, 'node_modules')), join(copy, 'node_modules'));
  git(copy, 'add', '-A');
  git(copy, 'commit', '-q', '--no-verify', '-m', 'base');
  git(copy, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
  return copy;
}

export const remove = (copy) => rmSync(copy, { recursive: true, force: true });

export function settle(copy, message) {
  git(copy, 'add', '-A');
  if (git(copy, 'status', '--porcelain').trim()) git(copy, 'commit', '-q', '--no-verify', '-m', message);
  git(copy, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
}

export function reset(copy) {
  git(copy, 'reset', '-q', '--hard', 'HEAD');
  git(copy, 'clean', '-q', '-fd');
}

export const changed = (copy) => git(copy, 'status', '--porcelain', '-uall', '-z').split('\0').filter(Boolean).map((line) => line.slice(3));

export function node(copy, script, ...args) {
  const result = spawnSync(process.execPath, [script, ...args], { cwd: copy, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  return { ...result, stdout: result.stdout ?? '', stderr: result.stderr ?? '' };
}

export const show = (result) => `exit ${result.status}\nstdout (last 40 lines):\n${result.stdout.split('\n').slice(-40).join('\n')}\nstderr:\n${result.stderr.split('\n').slice(-20).join('\n')}`;

export const read = (copy, path) => readFileSync(join(copy, path), 'utf8');
export const write = (copy, path, text) => writeFileSync(join(copy, path), text);

export const unitOf = (path) => {
  const parts = path.split('/');
  return ['packages', 'crates', 'extensions', 'apps', 'spikes'].includes(parts[0]) && parts.length > 2 ? `${parts[0]}/${parts[1]}` : parts[0];
};

export function block(output, path) {
  const lines = output.split('\n');
  const at = lines.findIndex((line) => /^(?:FAIL|INVALID|BLOCKED)\b/.test(line) && line.includes(path));
  if (at === -1) return null;
  const rest = [];
  for (let next = at + 1; next < lines.length && !/^(?:FAIL|INVALID|BLOCKED|PASS|INCONCLUSIVE)\b/.test(lines[next]); next++) rest.push(lines[next]);
  return [lines[at], ...rest].join('\n');
}

export const namedList = (text) => text.match(/(?<![\w./-])((?:[\w.@-]+\/)*[\w.@-]+\.jsonc?)(?![\w/-])/)?.[1] ?? null;

export function entry(value, path, listPath) {
  const near = posix.dirname(listPath);
  const keys = new Set([path, near !== '.' && path.startsWith(`${near}/`) ? path.slice(near.length + 1) : null].filter(Boolean));
  const found = [];
  const walk = (node) => {
    if (!node || typeof node !== 'object') return;
    for (const [key, child] of Object.entries(node)) {
      if (keys.has(key) && Number.isInteger(child)) found.push({ holder: node, key, value: child });
      else walk(child);
    }
  };
  walk(value);
  return found;
}

export function jsonFiles(copy, keep = () => true) {
  const out = [];
  for (const path of listed(copy)) {
    if (!/\.jsonc?$/.test(path) || !keep(path)) continue;
    let text;
    try {
      text = read(copy, path);
    } catch {
      continue;
    }
    out.push({ path, text });
  }
  return out;
}
