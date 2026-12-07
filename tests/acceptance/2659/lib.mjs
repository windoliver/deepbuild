import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const HERE = fileURLToPath(new URL('.', import.meta.url));
export const ID = {
  1: '#2659.f35986aa',
  2: '#2659.3e9a4976',
  3: '#2659.92efd195',
  4: '#2659.55048994',
  5: '#2659.c7555f79',
  6: '#2659.93e36beb',
};
export const FLICKS = 705_600_000;
export const FRAME = 11_760_000;
const WAIT = '60';
const BUILD_ENV = { CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };
const THROTTLE = join(REPO, 'scripts', 'throttle.mjs');

export const tail = (text = '') => String(text ?? '').trim().split('\n').slice(-15).join('\n').slice(-3000);
export const targetDir = (root = REPO) => process.env.CARGO_TARGET_DIR ?? join(root, 'target');

export function granted(cls, argv, { cwd = REPO, env = {}, timeout = 4 * 3_600_000 } = {}) {
  const run = spawnSync(process.execPath, [THROTTLE, cls, '--wait', WAIT, '--', ...argv], {
    cwd, encoding: 'utf8', maxBuffer: 1 << 30, timeout, killSignal: 'SIGKILL', env: { ...process.env, ...BUILD_ENV, ...env },
  });
  if (/^INCONCLUSIVE no grant/m.test(run.stdout ?? '')) assert.fail(`INCONCLUSIVE: no ${cls} grant within ${WAIT} minutes, so \`${argv.join(' ')}\` was not run: ${tail(run.stdout)}`);
  if (run.error) assert.fail(`BLOCKED: \`${argv.join(' ')}\` under a ${cls} grant did not finish: ${run.error.message}`);
  return run;
}

export function cargoBuild(args, cwd = REPO) {
  const run = granted('build', ['cargo', 'build', ...args], { cwd });
  if (run.status !== 0) assert.fail(`BLOCKED: cargo build ${args.join(' ')} exited ${run.status}:\n${tail(run.stderr)}`);
}

export function deepShow(root = REPO) {
  cargoBuild(['--locked', '--bin', 'deep-show'], root);
  return join(targetDir(root), 'debug', 'deep-show');
}

export function deepMotion(root = REPO) {
  cargoBuild(['--locked', '--bin', 'deep-motion'], root);
  return join(targetDir(root), 'debug', 'deep-motion');
}

const PROBE_FILES = ['Cargo.toml', 'src/lib.rs', 'src/bin/kinds.rs', 'src/bin/planted.rs'];
const COPY = join('target', 'acceptance-2659', 'probe');

function layProbe() {
  const copy = join(REPO, COPY);
  for (const file of PROBE_FILES) {
    let text = readFileSync(join(HERE, 'probe', file), 'utf8');
    if (file === 'Cargo.toml') text = text.replaceAll('"../../../../crates/', '"../../../crates/');
    const to = join(copy, file);
    mkdirSync(join(to, '..'), { recursive: true });
    if (!existsSync(to) || readFileSync(to, 'utf8') !== text) writeFileSync(to, text);
  }
  if (!existsSync(join(copy, 'Cargo.lock'))) writeFileSync(join(copy, 'Cargo.lock'), readFileSync(join(REPO, 'Cargo.lock')));
  return join(copy, 'Cargo.toml');
}

export function runProbe(bin, request) {
  const manifest = layProbe();
  const build = granted('build', ['cargo', 'build', '--quiet', '--manifest-path', manifest, '--target-dir', join(targetDir(), 'acceptance-2659'), '--offline', '--bin', bin]);
  if (build.status !== 0) assert.fail(`BLOCKED: the probe's ${bin} does not build against this checkout's motion module (cargo exited ${build.status}):\n${tail(build.stderr)}`);
  const exe = join(targetDir(), 'acceptance-2659', 'debug', bin);
  const run = spawnSync(exe, [], { cwd: REPO, input: JSON.stringify(request), encoding: 'utf8', maxBuffer: 1 << 28, timeout: 1_800_000, killSignal: 'SIGKILL' });
  if (run.error || run.status !== 0) assert.fail(`BLOCKED: ${bin} exited ${run.status ?? run.error?.message}:\n${tail(run.stderr)}`);
  return JSON.parse(run.stdout.trim().split('\n').at(-1)).results;
}

export function withEvidence(scenario, run) {
  const evidence = mkdtempSync(join(tmpdir(), 'acceptance-2659-evidence-'));
  try {
    return run({ ...scenario, evidence });
  } finally {
    rmSync(evidence, { recursive: true, force: true });
  }
}

export function show(bin, scenario) {
  const run = withEvidence(scenario, (s) => spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(s)}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 1_800_000, killSignal: 'SIGKILL' }));
  if (run.error || run.status !== 0) assert.fail(`BLOCKED: deep-show run exited ${run.status ?? run.error?.message}:\n${tail(run.stderr)}`);
  const answer = JSON.parse(run.stdout.trim().split('\n').at(-1));
  if (answer.ok !== true) assert.fail(`BLOCKED: deep-show run refused the scenario: ${JSON.stringify(answer).slice(0, 1500)}`);
  return answer.replies;
}

export function rect(id, x, y) {
  return { id, kind: 'rect@1', name: `Rect ${id}`, order: `a${id}`, params: { box: [0, 0, 4, 4], paint: { fill: { role: 'ink' } } }, at: { pos: [x, y, 0] } };
}

export function film(id, items, extra = {}, span = '10s') {
  return {
    format: 1, id, profile: 'film', title: `#2659 ${id}`, description: `The #2659 acceptance tests' document ${id}.`, size: [1280, 720],
    transport: { span }, items: Object.fromEntries(items.map((i) => [i.id, i])), ...extra,
  };
}

export const itemId = (k) => `r${String(k).padStart(5, '0')}`;

export function animated(count, moving = count) {
  const items = Array.from({ length: count }, (_, k) => rect(itemId(k), (k % 100) * 12, Math.floor(k / 100) * 12));
  const channels = {};
  for (let k = 0; k < moving; k++) {
    channels[`slide${k}`] = {
      target: `items/${itemId(k)}/at/pos/0`, type: 'f32',
      keys: {
        k0: { t: '0s', value: 0, interp: 'linear' }, k1: { t: '3s', value: 300, interp: 'linear' },
        k2: { t: '6s', value: 100, interp: 'linear' }, k3: { t: '9s', value: 500, interp: 'linear' },
      },
    };
  }
  return film(`01JB2659${String(count).padStart(18, '0')}`, items, { channels });
}

export function oneShown(doc, calls, planted) {
  return {
    ...(planted ? { planted } : {}),
    sessions: { s: { thread: 'thread-2659', name: 'Acceptance', process: { pid: 4100, start: 1000 } } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 4100, ppid: 1, start: 1000 }],
    panels: { main: { rect: [0, 0, 1280, 720] } },
    docs: { [doc.id]: { panel: 'main', document: doc } },
    calls,
  };
}
