import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const GPU = 'deep-gpu';
const SHA = /^[0-9a-f]{64}$/;
const shown = (value) => JSON.stringify(value)?.slice(0, 1500) ?? 'undefined';

export function buildGpu() {
  const env = { ...process.env, CARGO_INCREMENTAL: '0' };
  const built = spawnSync('cargo', ['build', '--locked', '--release', '--bin', GPU], { cwd: REPO, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 3_600_000 }); // deadline: a cold release build of deep-gpu takes many minutes; an hour bounds a stuck cargo
  if (built.error) return { bin: null, error: `cargo could not run: ${built.error.message}` };
  if (built.status !== 0) return { bin: null, error: `cargo build --locked --release --bin ${GPU} failed:\n${(built.stderr ?? '').split('\n').filter((line) => !/Blocking waiting|Compiling|Finished/.test(line)).join('\n').slice(-4000)}` };
  const target = process.env.CARGO_TARGET_DIR ? resolve(REPO, process.env.CARGO_TARGET_DIR) : join(REPO, 'target');
  const dir = mkdtempSync(join(tmpdir(), 'deep-971-bin-'));
  const bin = join(dir, GPU);
  copyFileSync(join(target, 'release', GPU), bin);
  return { bin, error: '', dir };
}

export const scratch = () => mkdtempSync(join(tmpdir(), 'deep-971-'));
export const remove = (dir) => { if (dir) rmSync(dir, { recursive: true, force: true }); };

export function writeJson(dir, name, value) {
  const path = join(dir, name);
  writeFileSync(path, JSON.stringify(value));
  return path;
}

export function draw(bin, out, calls) {
  const ran = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, timeout: 1_800_000, killSignal: 'SIGKILL' }); // deadline: one scenario of two 4K films; half an hour bounds a hung GPU
  assert.equal(ran.error, undefined, `${GPU} run finished within half an hour: ${ran.error?.message}`);
  assert.equal(ran.status, 0, `${GPU} run exited 0 (${ran.signal ?? 'no signal'}); stdout: ${(ran.stdout ?? '').slice(0, 1500)}; stderr: ${(ran.stderr ?? '').slice(-3000)}`);
  const lines = ran.stdout.split('\n').filter((line) => line !== '');
  assert.equal(lines.length, 1, `${GPU} run answers one line for one scenario: ${ran.stdout.slice(0, 1500)}`);
  const answer = JSON.parse(lines[0]);
  assert.equal(answer.ok, true, `${GPU} run accepted the scenario: ${shown(answer)}`);
  assert.ok(Array.isArray(answer.replies) && answer.replies.length === calls.length, `${GPU} run gives one reply per call: ${shown(answer)}`);
  return answer.replies;
}

export const unsupported = (replies) => replies.some((reply) => reply?.code === 'unsupported_platform');

export function framesOf(reply, what) {
  assert.equal(reply?.code, undefined, `${what} was drawn, not refused: ${shown(reply)}`);
  assert.ok(Array.isArray(reply.frames), `${what}: the reply lists its frames: ${shown(reply)}`);
  return reply.frames.map((frame, k) => {
    assert.ok(Number.isInteger(frame?.frame), `${what}: frames[${k}].frame is a frame number: ${shown(frame)}`);
    assert.match(String(frame.pixel_hash), SHA, `${what}: frame ${frame.frame}'s pixel_hash is a SHA-256`);
    return frame;
  });
}

export function gpuMs(frames, what) {
  return frames.map((frame) => {
    assert.ok(Number.isFinite(frame.gpu_ms) && frame.gpu_ms > 0, `${what}: frame ${frame.frame} reports its GPU time as gpu_ms (timings: true): ${shown(frame.gpu_ms)}`);
    return frame.gpu_ms;
  });
}

export function pngSize(out, hash, what) {
  assert.match(String(hash), SHA, `${what}: the final target is a file named by its SHA-256`);
  const file = readFileSync(join(out, `${hash}.png`));
  assert.equal(file.subarray(1, 4).toString('latin1'), 'PNG', `${what}: the final target is a PNG`);
  return [file.readUInt32BE(16), file.readUInt32BE(20)];
}

export const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

const STATUS = { pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464' };
const GLYPHS = { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' };
const FONTS = {
  body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
  mono: { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
};
const ROLES = { stone: '#d9cfbd', step: '#b8ad9a', roof: '#8c7f6c' };

export const LOCAL = { strength: 0.5, detail: 1.5 };

export function look(local) {
  const palette = { night: '#101114', graphite: '#1b1d22', slate: '#8b8f97' };
  const roles = { ground: 'night', ink: 'graphite', muted: 'slate' };
  for (const [role, color] of Object.entries(ROLES)) { palette[`c-${role}`] = color; roles[role] = `c-${role}`; }
  return {
    id: 'temple-971', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'The #971 budget look: filmic over a sunlit temple front.',
    palette, roles, themes: { light: {}, dark: {} },
    status: { ...STATUS }, status_treatment: { core_min_px: 4, glyph: { ...GLYPHS } }, min_distance: 0.1,
    attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' }, legend: 'auto', fonts: FONTS,
    tone_map: 'filmic', exposure: Math.log2(1 / (1.2 * 0.25)), finish: [], deband: 'none', bloom: 'none', ao: 'none', ground_3d: { kind: 'none' },
    ...(local ? { local } : {}),
  };
}

const box = (id, order, size, pos, role) => ({ id, kind: 'mark.box@1', name: id, order, layer: 'main', params: { size, paint: { fill: { role } } }, at: { pos } });

export function temple(size) {
  const columns = [-4, -2.4, -0.8, 0.8, 2.4, 4].map((x, k) => box(`column-${k}`, `c${k}`, [0.6, 5, 0.6], [x, 2.9, 1.2], 'stone'));
  const items = [
    { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', layer: 'main', params: { projection: 'perspective', target: [0, 2.6, 0], orbit: { azimuth: 20, elevation: 8, distance: 15 }, fov: 40, near: 0.1 } },
    box('steps', 'a1', [16, 0.4, 9], [0, 0.2, 0], 'step'),
    box('cella', 'a2', [10, 5, 0.4], [0, 2.9, -2.4], 'stone'),
    box('roof', 'a3', [11, 0.6, 5], [0, 5.7, -0.6], 'roof'),
    ...columns,
    { id: 'sun', kind: 'light.sun@1', name: 'Sun', order: 'z0', layer: 'main', params: { illuminance: 8 * Math.PI, shadow: true, angle: 0.53 }, at: { rot: [-35, 40, 0] } },
    { id: 'sky', kind: 'sky@1', name: 'Sky', order: 'z1', layer: 'main', params: { ambient_top: [0.03, 0.035, 0.045], ambient_low: [0.01, 0.01, 0.012] } },
  ];
  return {
    format: 1, id: 'temple-971', profile: 'scene', title: 'Temple front', description: 'A sunlit temple front over the shade under its colonnade.',
    size, camera: 'cam', transport: { span: '4s' }, requires: { modules: { scene3d: '^1', effects: '^1' } },
    layers: { main: { writer: 'agent-a', title: 'Main', order: 'a0' } },
    items: Object.fromEntries(items.map((item) => [item.id, item])),
    channels: { orbit: { target: 'items/cam/params/orbit/azimuth', type: 'f32', keys: { k0: { t: '0s', value: 20, interp: 'linear' }, k1: { t: '4s', value: 32, interp: 'linear' } } } },
  };
}
