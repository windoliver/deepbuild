import { cpSync, lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { MINUTE, NODE, removeTempDirs, REPO, runToEnd, shown, tempDir, type Ran } from './helpers.ts';

afterEach(removeTempDirs);

const AC = '#2137.1da38802';
const API_SURFACE = join(REPO, 'scripts/api-surface.mjs');
const CRATE = 'deep-canvas-vector';
const CRATE_SOURCES = `crates/${CRATE}/src`;
const RUN_MS = 100 * MINUTE;

function scratchRepoOfThisCheckout(): string {
  const dir = tempDir('repo');
  const listed = runToEnd('git', ['ls-files', '-co', '--exclude-standard', '-z'], { cwd: REPO });
  if (listed.code !== 0) throw Error(`BLOCKED: git could not list this checkout's files: ${shown(listed)}`);
  for (const file of listed.stdout.split('\0').filter(Boolean)) {
    const kind = lstatSync(join(REPO, file), { throwIfNoEntry: false });
    if (!kind || (!kind.isFile() && !kind.isSymbolicLink())) continue;
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    cpSync(join(REPO, file), join(dir, file), { verbatimSymlinks: true });
  }
  const git = (...args: string[]): Ran => runToEnd('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { cwd: dir, timeoutMs: 10 * MINUTE });
  const committed = [git('init', '-q'), git('add', '-A'), git('commit', '-q', '--no-verify', '-m', 'baseline')];
  const failed = committed.find((r) => r.code !== 0);
  if (failed) throw Error(`BLOCKED: the scratch repo's baseline commit could not be made: ${shown(failed, dir)}`);
  return dir;
}

function rustFilesUnder(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? rustFilesUnder(join(dir, entry.name)) : entry.name.endsWith('.rs') ? [join(dir, entry.name)] : [])).sort();
}
function removePublicFunctionUncommitted(root: string): string {
  const src = join(root, CRATE_SOURCES);
  const files = rustFilesUnder(src);
  const texts = new Map(files.map((file) => [file, readFileSync(file, 'utf8')]));
  const reexported = [...texts.values()].flatMap((text) => [...text.matchAll(/^\s*pub use [^;]*;/gm)].map((m) => m[0])).join('\n');
  const candidates = [...texts].flatMap(([file, text]) => [...text.matchAll(/^pub fn (\w+)/gm)].map((m) => ({ file, name: m[1]!, inCrateRoot: file === join(src, 'lib.rs') })))
    .filter((c) => !new RegExp(`\\b${c.name}\\b`).test(reexported))
    .sort((a, b) => Number(b.inCrateRoot) - Number(a.inCrateRoot) || b.name.length - a.name.length || a.name.localeCompare(b.name));
  const chosen = candidates[0];
  if (!chosen) throw Error(`BLOCKED: ${CRATE_SOURCES} holds no public function at a file's top level to remove`);
  writeFileSync(chosen.file, texts.get(chosen.file)!.replace(new RegExp(`^pub fn ${chosen.name}\\b`, 'm'), `pub(crate) fn ${chosen.name}`));
  return chosen.name;
}

describe(`${AC} the interface lane compares every canvas module crate`, () => {
  it(`${AC} api-surface.mjs on a scratch repo with an uncommitted removal of a public function from ${CRATE} prints FAIL api naming the function, not PASS`, () => {
    const root = scratchRepoOfThisCheckout();
    const removed = removePublicFunctionUncommitted(root);
    const status = runToEnd('git', ['status', '--porcelain'], { cwd: root });
    const changed = status.stdout.trimEnd().split('\n').map((line) => line.slice(3));
    expect(changed.length === 1 && changed[0]!.startsWith(`${CRATE_SOURCES}/`), `the removal of ${removed} is the scratch repo's one uncommitted change: ${JSON.stringify(changed)}`).toBe(true);
    const r = runToEnd(NODE, [API_SURFACE, '--root', root], { cwd: root, timeoutMs: RUN_MS });
    const lines = r.stdout.split('\n');
    const blocked = lines.find((line) => line.startsWith('BLOCKED api'));
    if (blocked || r.code === 3 || r.code === null) throw Error(`BLOCKED: the interface lane could not complete on the scratch repo: ${blocked ?? shown(r, root)}`);
    expect(
      { failNamesTheFunction: lines.some((line) => line.startsWith('FAIL api') && new RegExp(`\\b${removed}\\b`).test(line)), pass: lines.some((line) => line.startsWith('PASS api')) },
      `api-surface.mjs --root <scratch repo> after ${CRATE}'s public function ${removed} was removed: ${shown(r, root)}`,
    ).toEqual({ failNamesTheFunction: true, pass: false });
  }, RUN_MS + 15 * MINUTE);
});
