import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { constants, copyFileSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, readlinkSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const CRITERIA = {
  lint: '#4076.3c4ce569',
  build: '#4076.987a34d5',
  hash: '#4076.c0b11656',
  history: '#4076.5e2b3ef3',
  shaders: '#4076.dff9ce12',
  design: '#4076.5e5e46c7',
};

export const CHECKOUT = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
export const WORK = join(realpathSync(tmpdir()), 'deep-4076');
export const DIST = 'crates/deep-player/web/dist';
export const SETS_FILE = `${DIST}/sets.json`;
export const SETS = ['figure', 'game2d', 'full'];
export const HOUR = 3_600_000;
export const wasmPath = (set) => `${DIST}/${set}/player_bg.wasm`;
const LAID = /^crates\/deep-player\/web\/dist\/[^/]+\/player_bg\.wasm$/;

export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

export function envFor(target) {
  return {
    ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_'))),
    PATH: `/opt/homebrew/opt/rustup/bin:${process.env.PATH ?? ''}`,
    CARGO_TARGET_DIR: join(WORK, target),
  };
}
export const ENV = envFor('target');

export function git(cwd, args, options = {}) {
  const run = spawnSync('git', args, { cwd, env: ENV, maxBuffer: 2 ** 30, ...options });
  if (run.error) throw Error(`BLOCKED: git ${args.join(' ')} could not run: ${run.error.message}`);
  if (run.status !== 0) throw Error(`git ${args.join(' ')} in ${cwd} exited ${run.status}: ${String(run.stderr ?? '').trim().split('\n').slice(-3).join(' ')}`);
  return options.encoding === null ? run.stdout : String(run.stdout ?? '');
}
export const gitText = (cwd, args, options = {}) => git(cwd, args, { encoding: 'utf8', ...options });
export const gitStatus = (cwd, args) => spawnSync('git', args, { cwd, env: ENV, stdio: 'ignore' }).status;

export const readSets = (root) => JSON.parse(readFileSync(join(root, SETS_FILE), 'utf8'));
export const HEX40 = /^[0-9a-f]{40}$/;

export function assertCommitsNamed(root) {
  const sets = readSets(root).sets;
  for (const set of SETS) assert.match(String(sets[set]?.wasm?.commit), HEX40, `${SETS_FILE} names, beside the ${set} set's SHA-256, the commit that holds its bytes`);
}

function sameFile(from, to) {
  if (!existsSync(to)) return false;
  const a = lstatSync(from), b = lstatSync(to);
  if (a.isSymbolicLink() || b.isSymbolicLink()) return a.isSymbolicLink() && b.isSymbolicLink() && readlinkSync(from) === readlinkSync(to);
  if (!b.isFile() || a.size !== b.size || (a.mode & 0o111) !== (b.mode & 0o111)) return false;
  return readFileSync(from).equals(readFileSync(to));
}

function walk(root, at, out) {
  for (const entry of readdirSync(join(root, at), { withFileTypes: true })) {
    const path = at ? `${at}/${entry.name}` : entry.name;
    if (path === '.git') continue;
    if (entry.isDirectory()) walk(root, path, out);
    else out.push(path);
  }
  return out;
}

const planted = new Map();

export function plantTree(name) {
  if (planted.has(name)) return planted.get(name);
  const root = join(WORK, 'trees', name);
  mkdirSync(root, { recursive: true });
  const listed = gitText(CHECKOUT, ['ls-files', '-z']).split('\0').filter((path) => path && !LAID.test(path) && existsSync(join(CHECKOUT, path)));
  const wanted = new Set(listed);
  for (const path of listed) {
    const from = join(CHECKOUT, path), to = join(root, path);
    if (sameFile(from, to)) continue;
    rmSync(to, { force: true, recursive: true });
    mkdirSync(dirname(to), { recursive: true });
    if (lstatSync(from).isSymbolicLink()) symlinkSync(readlinkSync(from), to);
    else copyFileSync(from, to, constants.COPYFILE_FICLONE);
  }
  for (const path of walk(root, '', [])) if (!wanted.has(path)) rmSync(join(root, path), { force: true });
  rmSync(join(root, '.git'), { recursive: true, force: true });
  git(root, ['init', '-q', '--template=', root]);
  const common = resolve(CHECKOUT, gitText(CHECKOUT, ['rev-parse', '--git-common-dir']).trim());
  writeFileSync(join(root, '.git', 'objects', 'info', 'alternates'), `${join(common, 'objects')}\n`);
  const refs = gitText(CHECKOUT, ['for-each-ref', '--format=create %(refname) %(objectname)']);
  git(root, ['update-ref', '--stdin'], { input: refs });
  git(root, ['update-ref', '--no-deref', 'HEAD', gitText(CHECKOUT, ['rev-parse', 'HEAD']).trim()]);
  git(root, ['read-tree', '--empty']);
  git(root, ['update-index', '-z', '--index-info'], { input: gitText(CHECKOUT, ['ls-files', '-s', '-z']) });
  for (const [key, value] of [['user.name', 'Acceptance 4076'], ['user.email', 'acceptance-4076@example.invalid'], ['commit.gpgsign', 'false']]) git(root, ['config', key, value]);
  planted.set(name, root);
  return root;
}

export function blobsOf(root, set) {
  const path = wasmPath(set);
  const commits = gitText(root, ['rev-list', '--max-count=12', 'HEAD', '--', path]).split('\n').filter(Boolean);
  const out = [];
  for (const commit of commits) {
    if (gitStatus(root, ['cat-file', '-e', `${commit}:${path}`]) !== 0) continue;
    const bytes = git(root, ['cat-file', 'blob', `${commit}:${path}`], { encoding: null });
    out.push({ commit, bytes, sha256: sha256(bytes) });
  }
  return out;
}

export function olderBlob(root, set) {
  const named = readSets(root).sets[set].wasm.sha256;
  const older = blobsOf(root, set).find((blob) => blob.sha256 !== named);
  if (!older) throw Error(`BLOCKED: main's history holds no earlier ${wasmPath(set)} than the one ${SETS_FILE} names`);
  return older;
}

export function seededBytes(seed, length) {
  const out = Buffer.alloc(length);
  let state = seed >>> 0;
  for (let at = 0; at < length; at += 1) {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    out[at] = state >>> 24;
  }
  return out;
}

export const PAGE = 'crates/deep-player/src/page.rs';
export const ABOUT_FIELD = '"core_version": deep_canvas::registry::CORE_VERSION,';
export const PLANTED_FIELD = '"planted_4076": "a change to a crate the player links",';

export function plantPlayerChange(root) {
  const file = join(root, PAGE);
  const text = readFileSync(file, 'utf8');
  const at = text.split(ABOUT_FIELD).length - 1;
  if (at !== 1) throw Error(`BLOCKED: ${PAGE} holds ${ABOUT_FIELD} ${at} times, not once, so the planted change to the player has no one place to go`);
  writeFileSync(file, text.replace(ABOUT_FIELD, `${PLANTED_FIELD} ${ABOUT_FIELD}`));
}

export function objectsAddedUnder(root, from, to, folder) {
  const rows = gitText(root, ['rev-list', '--objects', to, `^${from}`]).split('\n').filter(Boolean).map((row) => {
    const space = row.indexOf(' ');
    return space < 0 ? { sha: row, path: '' } : { sha: row.slice(0, space), path: row.slice(space + 1) };
  });
  const under = rows.filter(({ path }) => path === folder || path.startsWith(`${folder}/`));
  if (!under.length) return [];
  const sizes = gitText(root, ['cat-file', '--batch-check=%(objectsize)'], { input: `${under.map(({ sha }) => sha).join('\n')}\n` }).split('\n').filter(Boolean).map(Number);
  return under.map((row, at) => ({ ...row, size: sizes[at] }));
}

export function leased(cwd, command, env = ENV) {
  const run = spawnSync('sh', [join(CHECKOUT, 'scripts', 'lease'), ...command], { cwd, env, encoding: 'utf8', maxBuffer: 2 ** 30 });
  const said = `${run.stdout ?? ''}\n${run.stderr ?? ''}`;
  if (/^(?:INCONCLUSIVE no grant|BLOCKED throttle)\b/m.test(said)) throw Error(`INCONCLUSIVE: the throttle gave ${command.join(' ')} no grant:\n${said.slice(-3000)}`);
  return { status: run.status, stdout: run.stdout ?? '', stderr: run.stderr ?? '', shown: `${command.join(' ')}: exit ${run.status}\nstdout:\n${(run.stdout ?? '').slice(-3000)}\nstderr:\n${(run.stderr ?? '').slice(-6000)}` };
}

export const buildShow = (root) => leased(root, ['cargo', 'build', '--locked', '--bin', 'deep-show']);
export const showBinary = () => join(ENV.CARGO_TARGET_DIR, 'debug', 'deep-show');

export function node(cwd, args) {
  const run = spawnSync(process.execPath, args, { cwd, env: ENV, encoding: 'utf8', maxBuffer: 2 ** 28 });
  return { status: run.status, stdout: run.stdout ?? '', lines: (run.stdout ?? '').split('\n'), shown: `node ${args.join(' ')}: exit ${run.status}\nstdout:\n${(run.stdout ?? '').slice(-4000)}\nstderr:\n${(run.stderr ?? '').slice(-3000)}` };
}

export const linesStarting = (text, prefix) => text.split('\n').map((line) => line.trim()).filter((line) => line.startsWith(prefix));

const ulid = (k) => `01JB4076D${String(k).padStart(17, '0')}`;
const order = (k) => `a${String(k).padStart(4, '0')}`;
const rect = (id, box, role, k) => ({ id, kind: 'rect@1', name: id, role: 'decoration', order: order(k), params: { box, paint: { fill: { role } } }, at: { pos: [0, 0, 0] } });

export function flatDoc(id, title, extra = {}) {
  const items = [
    { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0000cam', params: { projection: 'orthographic', target: [160, 90, 0], view_width: 320 } },
    rect('back', [0, 0, 320, 180], 'ground', 1),
    rect('band', [0, 120, 320, 60], 'ink', 2),
    rect('dot', [40, 40, 12, 12], 'accent', 3),
  ];
  return {
    format: 1, id, profile: 'film', title, description: `${title}: a piece the #4076 acceptance tests export to the web.`,
    size: [320, 180], camera: 'cam', transport: { span: '4s', frame_rate: [30, 1] },
    items: Object.fromEntries(items.map((item) => [item.id, item])), ...extra,
  };
}

export function sceneDoc(id, title) {
  const items = {
    cam: { id: 'cam', kind: 'camera@1', name: 'cam', order: order(0), params: { projection: 'perspective', position: [4, 3, 12], target: [0, 0.5, 0], fov: 40 } },
    block: { id: 'block', kind: 'mark.box@1', name: 'block', order: order(1), params: { size: [1, 1, 1] } },
  };
  return {
    format: 1, id, profile: 'scene', title, description: `${title}: a piece the #4076 acceptance tests export to the web.`, size: [640, 360], camera: 'cam', seed: 4076,
    transport: { span: '4s', frame_rate: [60, 1] }, requires: { modules: { scene3d: '^1' } }, items,
  };
}

export const DOCS = {
  figure: flatDoc(ulid(1), 'A flat card'),
  game2d: flatDoc(ulid(2), 'A flat card that needs physics', { requires: { modules: { physics: '^1' } } }),
  full: sceneDoc(ulid(3), 'A block in a scene'),
};

const AGENT = { id: 'sess-4076', thread: 'thread-4076', name: 'Test agent: the web player sets', process: { pid: 4100, start: 1_000 } };
const PROCESSES = [
  { pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 },
  { pid: 4100, ppid: 3001, start: 1_000 }, { pid: 4101, ppid: 4100, start: 1_100 }, { pid: 4102, ppid: 4101, start: 1_200 },
];

export function exportScenario(evidence, document, out) {
  return {
    evidence, sessions: { [AGENT.id]: { thread: AGENT.thread, name: AGENT.name, process: { ...AGENT.process } } }, processes: PROCESSES,
    panels: { main: { rect: [0, 0, 1280, 720] } }, docs: { [document.id]: { panel: 'main' } }, record: {},
    calls: [
      { call: 'deep show', peer: { pid: 3002, start: 3_000 }, doc: document.id, document, include: ['issues'] },
      { call: 'export', doc: document.id, out, video: { codec: 'web' } },
    ],
  };
}

export function webExport(bin, cwd, document, scratch) {
  const evidence = join(scratch, `evidence-${document.id}`), out = join(scratch, `bundle-${document.id}`);
  mkdirSync(evidence, { recursive: true });
  const run = spawnSync(bin, ['run'], { cwd, env: ENV, input: `${JSON.stringify(exportScenario(evidence, document, out))}\n`, encoding: 'utf8', maxBuffer: 2 ** 30 });
  const shown = `deep-show run (${document.title}): exit ${run.status}\nstdout:\n${(run.stdout ?? '').slice(0, 4000)}\nstderr:\n${(run.stderr ?? '').slice(-3000)}`;
  let answer = null;
  try {
    answer = JSON.parse((run.stdout ?? '').split('\n').filter(Boolean)[0]);
  } catch {}
  return { status: run.status, answer, reply: answer?.replies?.[1] ?? null, shown };
}
