import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, renameSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIST = 'crates/deep-player/web/dist';
const SETS = `${DIST}/sets.json`;
const fetchOf = (set) => `git fetch origin refs/player/${set}:refs/player/${set}`;
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const plainGit = () => Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^GIT_(DIR|WORK_TREE|INDEX_FILE|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES|COMMON_DIR)$/.test(name)));
const git = (root, args, input) => spawnSync('git', args, { cwd: root, env: plainGit(), input, maxBuffer: 1 << 30 });

function gitHolds(root, bytes) {
  const named = git(root, ['hash-object', '--stdin'], bytes);
  return named.status === 0 && git(root, ['cat-file', '-e', named.stdout.toString().trim()]).status === 0;
}

function lay(root, set, { path, sha256: named, commit }) {
  const file = join(root, path);
  if (existsSync(file)) {
    const found = readFileSync(file);
    const hash = sha256(found);
    if (hash === named) return ['PASS', `${set}: ${path} holds sha256 ${named}`];
    if (!gitHolds(root, found)) return ['FAIL', `${set}: ${path} holds sha256 ${hash}, and sets.json names ${named}`];
  }
  if (!/^[0-9a-f]{40}$/.test(commit ?? '')) return ['FAIL', `${set}: sets.json names no commit that holds its bytes`];
  const read = git(root, ['cat-file', 'blob', `${commit}:${path}`]);
  if (read.status !== 0) return ['BLOCKED', `${set}: the bytes sets.json names (sha256 ${named}, commit ${commit}) aren't in this repository; fetch them with ${fetchOf(set)}`];
  const hash = sha256(read.stdout);
  if (hash !== named) return ['FAIL', `${set}: commit ${commit} holds ${path} with sha256 ${hash}, and sets.json names ${named}`];
  const fresh = `${file}.laying-${process.pid}`;
  writeFileSync(fresh, read.stdout);
  const when = Number(git(root, ['show', '-s', '--format=%ct', commit]).stdout.toString().trim());
  utimesSync(fresh, when, when);
  renameSync(fresh, file);
  return ['PASS', `${set}: laid ${path} from commit ${commit}, sha256 ${named}`];
}

export function laySets(root) {
  let record;
  try {
    record = JSON.parse(readFileSync(join(root, SETS), 'utf8'));
  } catch (error) {
    return [['BLOCKED', `${SETS} can't be read (${error.code ?? error.message})`]];
  }
  return Object.entries(record.sets ?? {}).flatMap(([set, { wasm, glue }]) => [lay(root, set, wasm ?? {}), lay(root, set, glue ?? {})]);
}

function trackedPlayers(root) {
  const listed = git(root, ['ls-files', '-z', '--', DIST]);
  if (listed.status !== 0) return [['BLOCKED', `git can't list ${DIST} (${listed.stderr.toString().trim()})`]];
  return listed.stdout.toString().split('\0').filter((path) => /\/(player_bg\.wasm|player\.js)$/.test(path)).map((path) => {
    const bytes = existsSync(join(root, path)) ? readFileSync(join(root, path)) : Buffer.alloc(0);
    return ['FAIL', `${path} is in the tree, ${bytes.length} bytes, sha256 ${sha256(bytes)}; a set's built files live on refs/player/<set>, named by sets.json`];
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const at = process.argv.indexOf('--root');
  const root = at >= 0 ? process.argv[at + 1] : fileURLToPath(new URL('../', import.meta.url));
  const findings = [...laySets(root), ...trackedPlayers(root)];
  for (const [state, message] of findings) console.log(`${state} player-sets: ${message}`);
  const states = new Set(findings.map(([state]) => state));
  process.exit(states.has('FAIL') ? 1 : states.has('BLOCKED') ? 2 : 0);
}
