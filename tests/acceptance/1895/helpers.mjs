import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripRust } from '../../../scripts/rust-source.mjs';

export const ROOT = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
export const HOSTS = ['deep-show', 'deep-gpu-layer', 'deep-player'];
export const SHIPPED_CRATES = [
  'deep-canvas-marks', 'deep-canvas-graph', 'deep-canvas-record', 'deep-canvas-sheet', 'deep-canvas-motion',
  'deep-canvas-input', 'deep-canvas-cells', 'deep-canvas-scene3d', 'deep-canvas-effects', 'deep-canvas-vector',
  'deep-canvas-loop', 'deep-canvas-media', 'deep-canvas-physics', 'deep-canvas-sandbox', 'deep-canvas-export',
  'deep-logic', 'deep-net',
];
export const SET_NAMES = ['core', 'r1', 'r2', 'full', 'figure', 'game2d'];
export const SCENE3D_MARKS_AND_MODIFIERS = [
  'mark.box', 'mark.cylinder', 'mark.line', 'mark.point', 'mark.sphere', 'mark.text',
  'mod.array', 'mod.mirror', 'mod.subdivide', 'mod.axes',
];
export const OWN_FOLDER = 'tests/acceptance/1895/';

export const tidy = (text) => text.split(homedir()).join('~');

export function rustFiles(dir) {
  const out = [];
  const walk = (at) => {
    for (const entry of readdirSync(at, { withFileTypes: true })) {
      const path = join(at, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.name.endsWith('.rs')) out.push({ path: relative(ROOT, path), text: readFileSync(path, 'utf8') });
    }
  };
  walk(join(ROOT, dir));
  return out;
}

export function moduleMarkAndModifierNames() {
  const names = new Set(SCENE3D_MARKS_AND_MODIFIERS);
  const crates = readdirSync(join(ROOT, 'crates')).filter((c) => c !== 'deep-canvas' && c !== 'deep-canvas-test-modules' && existsSync(join(ROOT, 'crates', c, 'src')));
  for (const crate of crates) {
    for (const { text } of rustFiles(`crates/${crate}/src`)) {
      for (const [, name] of text.matchAll(/"((?:mark|mod)\.[a-z0-9_]+)@\d+"/g)) names.add(name);
    }
  }
  return [...names].sort();
}

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function namesFoundIn(files, names) {
  const pattern = new RegExp(`(?<![A-Za-z0-9_.])(${names.map(escape).join('|')})(?![A-Za-z0-9_])`, 'g');
  const found = [];
  for (const { path, text } of files) {
    text.split('\n').forEach((line, i) => {
      for (const [, name] of line.matchAll(pattern)) found.push(`${path}:${i + 1}: ${name}`);
    });
  }
  return found;
}

const CONSTRUCTOR = /\b(?:deep_canvas_marks::modules::(?:text|look|marks2d|data)|deep_canvas_[a-z0-9_]+::module::module|deep_canvas_loop::module|deep_canvas_scene3d::building::module|deep_logic::module::module|deep_net::kind::module)\s*\(/g;

function bracketSpans(code) {
  const spans = [];
  const open = [];
  for (let i = 0; i < code.length; i++) {
    if (code[i] === '[') open.push(i);
    else if (code[i] === ']' && open.length) spans.push([open.pop(), i]);
  }
  return spans;
}

export function hostModuleLists(files) {
  const found = [];
  for (const { path, text } of files) {
    const code = stripRust(text);
    for (const [start, end] of bracketSpans(code)) {
      const inside = code.slice(start, end);
      const constructors = new Set([...inside.matchAll(CONSTRUCTOR)].map(([m]) => m.replace(/\s*\($/, '')));
      if (constructors.size >= 2) {
        const line = code.slice(0, start).split('\n').length;
        found.push(`${path}:${line}: ${[...constructors].join(', ')}`);
      }
    }
  }
  return [...new Set(found)];
}

export const hostSources = () => HOSTS.flatMap((host) => rustFiles(`crates/${host}/src`));

export function dependenciesOf(crate) {
  const toml = readFileSync(join(ROOT, 'crates', crate, 'Cargo.toml'), 'utf8');
  return new Set([...toml.matchAll(/^([a-z0-9_-]+)\s*=\s*\{[^}\n]*\bpath\s*=/gm)].map(([, name]) => name));
}

export function catalogCrates({ hostDeps = HOSTS.map(dependenciesOf), depsOf = dependenciesOf } = {}) {
  const shared = [...hostDeps[0]].filter((dep) => hostDeps.every((deps) => deps.has(dep)));
  return shared.filter((dep) => !HOSTS.includes(dep) && dep !== 'deep-canvas' && !SHIPPED_CRATES.includes(dep) && SHIPPED_CRATES.every((m) => depsOf(dep).has(m)));
}

export function setNamesMissingFrom(files) {
  const text = files.map((f) => f.text).join('\n');
  return SET_NAMES.filter((name) => !new RegExp(`\\b${name}\\b`).test(text));
}

const HEX = /\b[0-9a-f]{16,}\b/g;
const judgedPath = (path) => !path.startsWith(OWN_FOLDER) && !path.startsWith('docs/') && !path.endsWith('.md');

export function digestMoves(files) {
  const moves = [];
  for (const { path, before, after } of files) {
    if (!judgedPath(path)) continue;
    const old = new Set(before.match(HEX) ?? []);
    const now = new Set(after.match(HEX) ?? []);
    for (const d of old) if (!now.has(d)) moves.push({ path, side: 'old', digest: d });
    for (const d of now) if (!old.has(d)) moves.push({ path, side: 'new', digest: d });
  }
  return moves;
}

export const unnamedMoves = (moves, body) => moves.filter(({ digest }) => !body.includes(digest));

export const unnamedGoldens = (paths, body) => paths.filter((p) => judgedPath(p) && /golden/i.test(p) && !body.includes(p));

const git = (args) => spawnSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 30 });

export function mergeBase() {
  const run = git(['merge-base', 'HEAD', 'origin/main']);
  return run.status === 0 ? run.stdout.trim() : null;
}

export function changedFiles(base) {
  const names = git(['diff', '--name-only', base, 'HEAD']).stdout.split('\n').filter(Boolean);
  const read = (rev, path) => {
    const run = git(['show', `${rev}:${path}`]);
    return run.status === 0 ? run.stdout : '';
  };
  return names.map((path) => ({ path, before: read(base, path), after: read('HEAD', path) }));
}

export function prBody() {
  const run = spawnSync('gh', ['pr', 'view', '--json', 'body', '-q', '.body'], { cwd: ROOT, encoding: 'utf8' });
  return run.status === 0 ? run.stdout : null;
}

const cargoEnv = () => ({
  ...process.env,
  PATH: ['/opt/homebrew/opt/rustup/bin', join(homedir(), '.cargo/bin'), process.env.PATH].join(delimiter),
  CARGO_INCREMENTAL: '0',
  CARGO_PROFILE_DEV_DEBUG: '0',
  CARGO_TARGET_DIR: join(ROOT, 'target'),
});

export const LEDGER = join(ROOT, 'crates/deep-show/kit-ledger.json');

export function runCanvasKit() {
  const run = spawnSync(process.execPath, [join(ROOT, 'scripts/throttle.mjs'), 'build', '--wait', '30', '--', process.execPath, join(ROOT, 'scripts/canvas-kit.mjs')], { cwd: ROOT, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: cargoEnv() });
  return { status: run.status, stdout: run.stdout ?? '', stderr: run.stderr ?? '' };
}

export function kitVerdict({ status, stdout }) {
  const line = stdout.split('\n').reverse().find((l) => l.startsWith('canvas kit: '));
  return { passed: status === 0 && Boolean(line?.startsWith('canvas kit: PASS over ')), line: line ?? null };
}

export function ledgerDigests(text) {
  return Object.fromEntries(Object.entries(JSON.parse(text)).map(([module, entry]) => [module, entry.digest]));
}
