import { spawnSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const DIST = 'crates/deep-player/web/dist';
const SETS = ['figure', 'game2d', 'full'];
const MAIN = 'refs/remotes/origin/main';
const theirsOf = (set) => `refs/remotes/origin/player/${set}`;

const git = (args) => spawnSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 30 });
const say = (state, message) => console.log(`${state} player-merge: ${message}`);
const stop = (state, message) => {
  say(state, message);
  process.exit(state === 'FAIL' ? 1 : 2);
};
const must = (args) => {
  const run = git(args);
  if (run.status !== 0) stop('BLOCKED', `git ${args.join(' ')} failed: ${`${run.stderr ?? run.error?.message}`.trim()}`);
  return run.stdout.trim();
};
const rev = (ref) => git(['rev-parse', '-q', '--verify', `${ref}^{commit}`]).stdout.trim();
const contains = (tip, commit) => git(['merge-base', '--is-ancestor', commit, tip]).status === 0;
const changed = (from, to) => git(['diff', '--quiet', from, to, '--', DIST]).status !== 0;

const merging = rev('MERGE_HEAD');
if (!merging && must(['status', '--porcelain', '--untracked-files=no'])) stop('BLOCKED', 'the worktree has uncommitted changes; commit them or set them aside, then run this again');
must(['fetch', '-q', 'origin', `+refs/heads/main:${MAIN}`, '+refs/player/*:refs/remotes/origin/player/*']);

for (const set of SETS) {
  const ref = `refs/player/${set}`;
  const theirs = rev(theirsOf(set));
  const ours = rev(ref);
  if (!theirs || ours === theirs || (ours && contains(ours, theirs))) continue;
  const next = !ours || contains(theirs, ours) ? theirs : must(['commit-tree', `${theirs}^{tree}`, '-p', theirs, '-p', ours, '-m', `player(${set}): origin's tip joined with this clone's`]);
  must(['update-ref', ref, next, ours || '']);
}

if (merging && !contains(rev(MAIN), merging)) stop('BLOCKED', `the merge in progress is of ${merging}, which ${MAIN} doesn't hold; finish or abort it, then run this again`);
const head = merging ? 'HEAD' : must(['rev-parse', 'HEAD']);
const main = merging || rev(MAIN);
const base = must(['merge-base', head, main]);
const build = changed(base, head) && changed(base, main);
if (!merging) {
  const run = git(['merge', '--no-commit', MAIN]);
  if (run.status !== 0 && !rev('MERGE_HEAD')) stop('BLOCKED', `git merge ${MAIN} failed: ${`${run.stderr}${run.stdout}`.trim()}`);
}

const unmerged = must(['diff', '--name-only', '--diff-filter=U']).split('\n').filter(Boolean);
const dist = unmerged.filter((path) => path.startsWith(`${DIST}/`));
const others = unmerged.filter((path) => !path.startsWith(`${DIST}/`));
if (others.length) stop('FAIL', `conflicts outside ${DIST}, left for a person: ${others.join(', ')}. Resolve them and git add them, then run node scripts/player-merge.mjs again without committing`);
for (const path of dist) {
  if (must(['ls-files', '-u', '--', path]).split('\n').some((line) => line.split(/\s+/)[2] === '3')) must(['checkout', '--theirs', '--', path]);
  else rmSync(join(root, path), { force: true });
}

if (build) {
  const run = spawnSync(process.execPath, [join(root, 'scripts/player-wasm.mjs')], { cwd: root, stdio: 'inherit' });
  if (run.status !== 0) stop('BLOCKED', `node scripts/player-wasm.mjs exited ${run.status ?? run.signal} on the merged tree; the merge is left in progress`);
}
if (build || dist.length) must(['add', '-u', '--', DIST]);
if (rev('MERGE_HEAD')) must(['commit', '-q', '--no-edit']);
say('PASS', `${build ? 'merged and built' : 'merged'} ${MAIN} at ${main}; HEAD is ${rev('HEAD')}`);
const moved = SETS.map((set) => `refs/player/${set}`).filter((ref, at) => rev(ref) && rev(ref) !== rev(theirsOf(SETS[at])));
if (moved.length) console.log(`git push origin ${moved.join(' ')}`);
