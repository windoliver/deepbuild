import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

export const THIRTEEN = [
  'scene3d.cull', 'scene3d.depth_pyramid', 'scene3d.light_clusters', 'scene3d.ao', 'scene3d.cascade',
  'scene3d.local_shadow', 'scene3d.mirror', 'scene3d.water', 'scene3d.dof', 'scene3d.inset_view',
  'scene3d.inset_unlit', 'scene3d.flare', 'scene3d.local_tone',
];

export const SMALL = [960, 600];
export const FULL_SCREEN = [3456, 2234];

const own = (env) => Object.fromEntries(Object.entries(env).filter(([k]) => !(k.startsWith('CLAUDE') || k.startsWith('DEEP_') || k.startsWith('GIT_') || k === 'AI_AGENT')));
const CARGO_ENV = {
  ...own(process.env),
  PATH: `/opt/homebrew/opt/rustup/bin:${process.env.PATH ?? ''}`,
  CARGO_TARGET_DIR: process.env.CARGO_TARGET_DIR ?? join(REPO, 'target'),
  CARGO_INCREMENTAL: '0',
  CARGO_PROFILE_DEV_DEBUG: '0',
};

export const brief = (value, n = 1500) => (JSON.stringify(value) ?? 'undefined').slice(0, n);
export const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);

export function freshFolder(name) {
  return realpathSync(mkdtempSync(join(tmpdir(), `deep-3030-ac4-${name}-`)));
}

export const removeFolder = (dir) => { if (dir) rmSync(dir, { recursive: true, force: true }); };

export function buildDeepShow(into) {
  const args = ['build', '--locked', '--bin', 'deep-show', '--no-default-features', '--features', 'full'];
  const r = spawnSync('cargo', args, { cwd: REPO, env: CARGO_ENV, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.error || r.status !== 0) return { bin: '', error: `cargo ${args.join(' ')} failed: ${r.error?.message ?? ''}${(r.stderr ?? '').slice(-4000)}` };
  const bin = join(into, 'deep-show');
  copyFileSync(join(CARGO_ENV.CARGO_TARGET_DIR, 'debug', 'deep-show'), bin);
  return { bin, error: '' };
}

export function storeInEvidence(root, bytes) {
  const sha = createHash('sha256').update(bytes).digest('hex');
  mkdirSync(join(root, sha.slice(0, 2)), { recursive: true });
  writeFileSync(join(root, sha.slice(0, 2), sha.slice(2)), bytes);
  return sha;
}

export function lookWithAoAndLocalTone() {
  return {
    id: 'every-pass', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'A physical look with ambient occlusion and a local tone map on.',
    palette: { paper: '#f2f0ea', ink: '#22252b', slate: '#8a9099', brick: '#7a1f1f' },
    roles: { ground: 'paper', ink: 'ink', muted: 'slate', accent: 'brick' },
    themes: { light: {}, dark: {} },
    fonts: {
      body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
      mono: { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
    },
    tone_map: 'none', exposure: 0, finish: [], deband: 'none', bloom: 'none', ground_3d: { kind: 'none' },
    ao: { radius: 0.5, strength: 1, samples: 8, resolution: 'half' },
    local: { strength: 0.5, detail: 1.2 },
    status: { pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464' },
    status_treatment: { core_min_px: 4, glyph: { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' } },
    min_distance: 0.1, attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' }, legend: 'auto',
  };
}

const LICENSE = { id: 'CC0-1.0', terms: 'https://creativecommons.org/publicdomain/zero/1.0/legalcode', shareable: true, credit: 'Made by this suite' };

function crowdPositions() {
  const pos = [];
  for (let row = 0; row < 15; row++) for (let col = 0; col < 20; col++) pos.push([-4.75 + col * 0.5, 0.1, 1 + row * 0.5]);
  return pos;
}

export function everyPassScene(size, lookSha) {
  const crowd = crowdPositions();
  const items = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [0, 5, 16], target: [0, 1, 0], fov: 45, near: 0.1, far: 200 } },
    side: { kind: 'camera@1', params: { projection: 'perspective', position: [7, 3, 7], target: [0, 1, 0], fov: 40, near: 0.1, far: 200 } },
    sky: { kind: 'sky@1', params: { top: [0.15, 0.3, 0.75, 1], low: [0.45, 0.6, 0.85, 1], ambient_top: [0.25, 0.25, 0.25], ambient_low: [0.1, 0.1, 0.1] } },
    sun: { kind: 'light.sun@1', params: { illuminance: 3, color: [1, 1, 1], shadow: true, cascades: 4 }, at: { rot: [-45, 30, 0] } },
    lamp: { kind: 'light.spot@1', params: { power: 1500, color: [1, 1, 1], shadow: true, inner: 25, outer: 35, range: 8 }, at: { pos: [-2, 4, 1], rot: [-90, 0, 0] } },
    glow: { kind: 'light.point@1', params: { power: 20, color: [1, 0.9, 0.8], fill: true }, at: { pos: [2, 1.5, 3] } },
    stone: { kind: 'material@1', params: { base_color: [0.6, 0.55, 0.5, 1], roughness: 0.7 } },
    glass: { kind: 'material@1', params: { base_color: [0.05, 0.05, 0.06, 1], metallic: 0, roughness: 0.1, mirror: { strength: 1, blur: 0, plane: 'mirror_floor' } } },
    lake: { kind: 'material@1', params: { base_color: [0.1, 0.2, 0.25, 1], roughness: 0.05, water: {} } },
    mirror_floor: { kind: 'plate@1', params: { grid: [1, 1], size: [10, 10] }, at: { pos: [-5, 0, 0] }, material: 'glass' },
    pond: { kind: 'plate@1', params: { grid: [64, 64], size: [10, 10] }, at: { pos: [5, 0, 0] }, material: 'lake' },
    block: { kind: 'mark.box@1', params: { size: [1, 1, 1] }, at: { pos: [0, 0.5, -1] }, material: 'stone' },
    pebble: { kind: 'mark.box@1', params: { size: [0.2, 0.2, 0.2] }, at: { pos: [0, 0.1, -3] }, material: 'stone' },
    crowd: { kind: 'instance@1', params: { of: ['pebble'], ids: crowd.map((_, i) => i), pos: crowd } },
    screen: { kind: 'display@1', params: { size: [1.2, 0.8], bezel: 0.03 }, at: { pos: [3, 1.5, -3] }, material: 'stone' },
    screen_view: { kind: 'inset@1', params: { face: 'screen#screen', size: [1.14, 0.74], px_per_unit: 200, view: { camera: 'side' } } },
    decal: {
      kind: 'inset@1', at: { pos: [0, 2, -1] },
      params: { size: [1, 1], px_per_unit: 64, project: { onto: 'block', from: 'down', shading: 'unlit' }, content: { ground: { kind: 'rect@1', order: 'a0', params: { box: [0, 0, 64, 64], paint: { fill: { role: 'accent' } } } } } },
    },
    flare: { kind: 'effect@1', params: { kind: 'flare', flare: { from: 'lights', ghosts: 4 } } },
    focus: { kind: 'effect@1', params: { kind: 'dof', dof: { focus: 12 } } },
  };
  let k = 0;
  const ordered = {};
  for (const [id, item] of Object.entries(items)) ordered[id] = { id, name: id, order: `a${String(k++).padStart(3, '0')}`, ...item };
  return {
    format: 1, profile: 'scene', title: 'Every pass', description: 'A showpiece scene that turns on each of scene3d’s passes.', size: [...size], camera: 'cam',
    requires: { modules: { scene3d: '^1' } }, budget: { class: 'showpiece' },
    look: { asset: 'every-pass@1' }, assets: { 'every-pass': { sha256: lookSha, license: LICENSE } },
    light_policy: { shadowed: { spots: 1 } },
    items: ordered,
  };
}

const SESSION = { id: 'sess-alpha', thread: 'thread-alpha', process: { pid: 4100, start: 1_000 } };
const DOC_ID = '01JC3030A4D000000000000001';

export const showCall = (document) => ({ call: 'deep_show', session: SESSION.id, doc: DOC_ID, document, include: ['issues'] });
export const costCall = () => ({ call: 'deep_query', session: SESSION.id, doc: DOC_ID, what: 'cost', t: '0s', by: 'gpu_ms', cap: 1000 });

export function runScenario(bin, evidence, home, calls) {
  const scenario = {
    evidence,
    sessions: { [SESSION.id]: { thread: SESSION.thread, name: 'Claude Code: every pass', process: SESSION.process } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 4100, ppid: 3000, start: 1_000 }],
    panels: { main: { rect: [0, 0, 1200, 800] } },
    docs: { [DOC_ID]: { panel: 'main' } },
    calls,
  };
  const r = spawnSync(bin, ['run'], { cwd: REPO, env: { ...own(process.env), HOME: home }, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, timeout: 600_000, killSignal: 'SIGKILL' });
  const line = (r.stdout ?? '').split('\n').find((l) => l.trim() !== '');
  let answer = null;
  try { answer = line ? JSON.parse(line) : null; } catch { answer = null; }
  const replies = isObject(answer) && answer.ok === true && Array.isArray(answer.replies) ? answer.replies : null;
  return { status: r.status, answer, replies, stderr: (r.stderr ?? '').slice(0, 2000) };
}
