import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checks } from '../../../scripts/lanes.mjs';

export const root = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
export const SCRIPT = 'scripts/comment-ratchet.mjs';
export const CEILINGS = 'scripts/comment-ceilings.json';
export const ADR = 'docs/adr/0001-code-carries-no-comments.md';
export const SKILL = '.claude/skills/comment-pass/SKILL.md';
export const lint = checks.find(({ name }) => name === 'lint');

export const readHere = (path) => readFileSync(join(root, path), 'utf8');

const GIT = ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', '-c', 'core.hooksPath=/dev/null'];
export const git = (cwd, ...args) => execFileSync('git', [...GIT, ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 });

const runsScript = (command, script) => [process.execPath, 'node'].includes(command[0]) && command[1] === script;

export function guardCommand() {
  const command = lint?.commands.find((candidate) => runsScript(candidate, SCRIPT));
  assert.ok(command, `the lint lane runs no ${SCRIPT}`);
  return command;
}

export function guard(cwd) {
  const [program, ...args] = guardCommand();
  const result = spawnSync(program === 'node' ? process.execPath : program, args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const stdout = result.stdout ?? '';
  return { ...result, stdout, lines: stdout.split('\n') };
}

export const show = (result) => `exit ${result.status}${result.signal ? ` (${result.signal})` : ''}\nstdout:\n${result.stdout}\nstderr:\n${result.stderr ?? ''}${result.error ? `\nerror: ${result.error.message}` : ''}`;

export function assertPasses(result, why) {
  assert.equal(result.status, 0, `expected a pass ${why}\n${show(result)}`);
  assert.ok(result.lines.some((line) => line.startsWith('PASS ')), `no PASS line ${why}\n${show(result)}`);
  assert.ok(!result.lines.some((line) => /^(?:FAIL|INVALID|BLOCKED|INCONCLUSIVE)\b/.test(line)), `a line in another state ${why}\n${show(result)}`);
}

export function assertFailsNaming(result, path, why) {
  assert.ok(result.lines.some((line) => line.startsWith('FAIL ') && line.includes(path)), `no FAIL line naming ${path} ${why}\n${show(result)}`);
  assert.equal(result.status, 1, `expected exit 1 ${why}\n${show(result)}`);
}

export function put(cwd, path, content) {
  mkdirSync(dirname(join(cwd, path)), { recursive: true });
  writeFileSync(join(cwd, path), content);
}

const LISTED = 'packages/fixture/src/note.ts';

export function repo(t) {
  const cwd = realpathSync(mkdtempSync(join(realpathSync(tmpdir()), 'deep-comments-3456-')));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  git(cwd, 'init', '-q');
  mkdirSync(join(cwd, '.git', 'info'), { recursive: true });
  appendFileSync(join(cwd, '.git', 'info', 'exclude'), '\n/scripts/\n/node_modules\n');
  mkdirSync(join(cwd, 'scripts'));
  for (const name of readdirSync(join(root, 'scripts')))
    if (statSync(join(root, 'scripts', name)).isFile()) copyFileSync(join(root, 'scripts', name), join(cwd, 'scripts', name));
  symlinkSync(join(root, 'node_modules'), join(cwd, 'node_modules'), 'dir');
  put(cwd, LISTED, ['// the one listed comment', 'export const NOTE = 1;', ''].join('\n'));
  put(cwd, CEILINGS, `${JSON.stringify({ [LISTED]: 1 }, null, 2)}\n`);
  git(cwd, 'add', '-A');
  git(cwd, 'add', '-f', CEILINGS);
  git(cwd, 'commit', '-q', '-m', 'base');
  git(cwd, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
  return cwd;
}

const lines = (parts) => `${parts.filter((part) => part !== null).join('\n')}\n`;

export const PLANTED = {
  ts: {
    path: 'packages/fixture/src/slot.ts',
    text: (doc) => lines([
      'export interface Slot {',
      doc ? '  /** Its expected peak, in MB: the units of `mem` it takes beside its slot. */' : null,
      '  mb: number;',
      '}',
    ]),
  },
  rust: {
    path: 'crates/fixture/src/slot.rs',
    text: (doc) => lines([
      'pub struct Slot {',
      doc ? '    /// Its expected peak, in MB: the units of `mem` it takes beside its slot.' : null,
      '    pub mb: u32,',
      '}',
    ]),
  },
};

export function section(text, heading) {
  const all = text.split('\n');
  const start = all.findIndex((line) => heading.test(line));
  if (start === -1) return null;
  const level = all[start].match(/^#+/)[0].length;
  const end = all.findIndex((line, at) => at > start && /^#+\s/.test(line) && line.match(/^#+/)[0].length <= level);
  return all.slice(start + 1, end === -1 ? all.length : end).join('\n');
}

export const blocks = (text) => text.split(/\n\s*\n|\n(?=\s*(?:[-*]\s|\d+\.\s|\||#))/).map((block) => block.trim()).filter(Boolean);

export const NAME_MEANS = /name means|names? mean|what (?:a|its|the) name (?:means|stands for|holds)|meaning of (?:a|its|the) name/i;
export const GOES = /\b(?:go|goes|gone|delete[sd]?|deleting|remove[sd]?|removing|drop(?:s|ped)?|taken out|take it out)\b/i;
export const STAYS = /\bstays?\b|\bleave (?:it|them)\b|\bkeep (?:it|them)\b|\bfor now\b|\buntil #3456\b/i;
