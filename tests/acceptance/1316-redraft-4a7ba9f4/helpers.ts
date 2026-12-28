import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';
import { expect } from 'vitest';
import { REPO, SIZE, inconclusive, type Fetched, type JsonObject } from '../1316/helpers.ts';

type JsonValue = JsonObject[string];

const sha256 = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');
const SHA = /^[0-9a-f]{64}$/;
const shown = (v: JsonValue | undefined): string => JSON.stringify(v)?.slice(0, 1500) ?? 'undefined';
const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);

const STATUS: JsonObject = { pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464' };
const GLYPHS: JsonObject = { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' };
const UPSCALE_LOOK: JsonObject = {
  id: 'look-1316-filmic-upscale', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'A #1316 acceptance look that keeps upscale frame history.',
  palette: { night: '#101114', graphite: '#1b1d22', slate: '#8b8f97', stone: '#d9dde3', sand: '#e6d3a3' },
  roles: { ground: 'night', ink: 'graphite', muted: 'slate', stone: 'stone', sand: 'sand' }, themes: { light: {}, dark: {} },
  fonts: {
    body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
    mono: { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
  },
  tone_map: 'filmic', exposure: 0, finish: [], deband: 'none', bloom: 'none', ground_3d: { kind: 'none' },
  status: STATUS, status_treatment: { core_min_px: 4, glyph: GLYPHS }, min_distance: 0.1,
  attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' }, legend: 'auto',
  history: { mode: 'upscale' },
};
const SKY: JsonObject = {
  kind: 'sky@1', params: { top: [0.25, 0.4, 0.8, 1], low: [0.8, 0.8, 0.78, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0], environment: { from: 'sky', intensity: 1 } },
};
const SUN: JsonObject = { kind: 'light.sun@1', params: { illuminance: 1.8919519189934, color: [1, 1, 1], shadow: false }, at: { rot: [-40, 25, 0] } };

function sceneDoc(f: Fetched): JsonObject {
  const s = f.sample;
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: s.eye, target: s.target, fov: 40, near: s.radius / 100, far: s.radius * 20 } },
    sky: SKY, sun: SUN, asset: { kind: 'mesh.asset@1', params: { sha256: f.sha, node: { scene: 0 } }, at: { pos: [0, 0, 0] } },
  };
  const withIds: JsonObject = {};
  let order = 0;
  for (const [key, item] of Object.entries(items)) withIds[key] = { id: key, name: key, order: `a${String(order++).padStart(3, '0')}`, layer: 'main', ...item };
  const id = `env-lit-upscale-${s.name}`;
  return {
    format: 1, id, profile: 'scene', title: id, description: `${id}: a #1316 acceptance fixture.`, size: SIZE, camera: 'cam', transport: { span: '4s' },
    requires: { modules: { scene3d: '^1' } }, layers: { main: { writer: 'agent:sess-1316', title: 'Main', order: 'a0' } }, items: withIds,
  };
}

function liveUpscaleCall(doc: string, f: Fetched): JsonObject {
  return { call: 'view3d', doc, look: UPSCALE_LOOK, size: SIZE, frames: 1, capture: [0], targets: ['final', 'linear'], assets: f.assets, licenses: f.licenses };
}

function runGpu(bin: string, out: string, call: JsonObject): JsonObject {
  const name = 'deep-gpu run';
  const run = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify({ out, calls: [call] })}\n`, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 600_000, killSignal: 'SIGKILL' });
  const timedOut = run.error !== undefined && (run.error as NodeJS.ErrnoException).code === 'ETIMEDOUT';
  if (run.error && !timedOut) throw Error(`${name}: ${run.error.message}`);
  expect(timedOut, `${name} finished within its timeout`).toBe(false);
  const stdout = run.stdout ?? '';
  expect(run.status, `${name} exited 0 (${run.signal ?? 'no signal'}); stdout: ${stdout.slice(0, 1500)}; stderr: ${(run.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${name}: one output line per input line`).toBe(1);
  const answer = JSON.parse(lines[0]!) as JsonValue;
  expect(isObject(answer) && answer['ok'] === true, `${name} accepted the scenario: ${shown(answer)}`).toBe(true);
  const replies = (answer as JsonObject)['replies'];
  expect(Array.isArray(replies) && replies.length === 1 && isObject(replies[0]), `${name}: one reply: ${shown(replies)}`).toBe(true);
  const reply = (replies as JsonObject[])[0]!;
  if (reply['code'] === 'unsupported_platform') inconclusive(`${name} reports unsupported_platform`);
  expect(reply['code'], `${name}: the view3d call was answered, not refused: ${shown(reply)}`).toBeUndefined();
  return reply;
}

type Target = 'final' | 'linear';
const TARGETS = [['final', 'png'], ['linear', 'f32']] as const;
interface Drawn { final: string; linear: string; samples: string }

function drawOnce(bin: string, out: string, doc: string, f: Fetched): Drawn {
  const what = f.sample.name;
  const reply = runGpu(bin, out, liveUpscaleCall(doc, f));
  const frames = reply['frames'];
  expect(Array.isArray(frames), `${what}: the reply has frames: ${shown(reply)}`).toBe(true);
  const frame = (frames as JsonValue[]).find((x) => isObject(x) && x['frame'] === 0) as JsonObject | undefined;
  expect(frame, `${what}: frame 0 is in the reply: ${shown(frames)}`).toBeDefined();
  const history = frame!['history'];
  expect(isObject(history) ? history['mode'] : undefined, `${what}: frame 0 drew through frame history's upscale, which an export and a look without history report as none: ${shown(history)}`).toBe('upscale');
  const surface = reply['surface'];
  expect(isObject(surface) ? surface['upscale'] : undefined, `${what}: the view drew through the temporal upscale: ${shown(surface)}`).toBe('temporal');
  const named = (target: Target, ext: string): string => {
    const hash = frame![target];
    expect(hash, `${what}: the ${target} target is written, named by a SHA-256`).toMatch(SHA);
    expect(sha256(readFileSync(join(out, `${String(hash)}.${ext}`))), `${what}: the ${target} target's file hashes to its name`).toBe(hash);
    return hash as string;
  };
  return { final: named('final', 'png'), linear: named('linear', 'f32'), samples: shown(isObject(surface) ? surface['msaa'] : undefined) };
}

function linearDiff(a: Buffer, b: Buffer): string {
  if (a.length !== b.length) return `sizes differ (${a.length} and ${b.length} bytes)`;
  let n = 0; let worst = 0; let at = '';
  for (let p = 0; p < a.length / 16; p++) {
    if (a.compare(b, p * 16, p * 16 + 16, p * 16, p * 16 + 16) === 0) continue;
    n++;
    for (let c = 0; c < 4; c++) {
      const x = a.readFloatLE(p * 16 + c * 4); const y = b.readFloatLE(p * 16 + c * 4);
      const rel = x === y ? 0 : Math.abs(x - y) / Math.max(Math.abs(x), Math.abs(y), 1e-6);
      if (rel > worst) { worst = rel; at = `pixel ${p} channel ${c}: ${x} vs ${y}`; }
    }
  }
  return `${n} of ${a.length / 16} pixels differ, worst ${(worst * 100).toFixed(3)}% relative at ${at}`;
}

interface Png { width: number; height: number; rgba: Uint8Array }
const paeth = (a: number, b: number, c: number): number => {
  const p = a + b - c; const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
};
function decodePng(file: Uint8Array): Png {
  const buf = Buffer.from(file);
  if (!buf.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) throw Error('not a PNG');
  let at = 8; let width = 0; let height = 0; let depth = 0; let color = 0; let interlace = 0; let palette = Buffer.alloc(0);
  const data: Buffer[] = [];
  while (at < buf.length) {
    const len = buf.readUInt32BE(at); const type = buf.toString('latin1', at + 4, at + 8); const body = buf.subarray(at + 8, at + 8 + len);
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); depth = body[8]!; color = body[9]!; interlace = body[12]!; }
    else if (type === 'PLTE') palette = Buffer.from(body);
    else if (type === 'IDAT') data.push(body);
    else if (type === 'IEND') break;
    at += 12 + len;
  }
  const channels = ({ 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 } as Record<number, number>)[color];
  if (depth !== 8 || channels === undefined || interlace !== 0) throw Error(`PNG is depth ${depth}, color type ${color}, interlace ${interlace}`);
  const stride = width * channels;
  const raw = inflateSync(Buffer.concat(data));
  const rgba = new Uint8Array(width * height * 4);
  let previous = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    const line = new Uint8Array(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? line[i - channels]! : 0; const b = previous[i]!; const c = i >= channels ? previous[i - channels]! : 0; const x = line[i]!;
      const v = filter === 0 ? x : filter === 1 ? x + a : filter === 2 ? x + b : filter === 3 ? x + ((a + b) >> 1) : filter === 4 ? x + paeth(a, b, c) : NaN;
      if (Number.isNaN(v)) throw Error(`PNG filter ${filter}`);
      line[i] = v & 255;
    }
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4; const s = x * channels;
      const px = color === 0 ? [line[s]!, line[s]!, line[s]!, 255] : color === 4 ? [line[s]!, line[s]!, line[s]!, line[s + 1]!]
        : color === 3 ? [palette[line[s]! * 3]!, palette[line[s]! * 3 + 1]!, palette[line[s]! * 3 + 2]!, 255]
          : [line[s]!, line[s + 1]!, line[s + 2]!, channels === 4 ? line[s + 3]! : 255];
      rgba.set(px, o);
    }
    previous = line;
  }
  return { width, height, rgba };
}

function finalDiff(a: Buffer, b: Buffer): string {
  let pa: Png; let pb: Png;
  try { pa = decodePng(a); pb = decodePng(b); } catch (e) { return `the PNGs could not be compared (${(e as Error).message})`; }
  if (pa.width !== pb.width || pa.height !== pb.height) return `sizes differ (${pa.width}×${pa.height} and ${pb.width}×${pb.height})`;
  let n = 0;
  for (let p = 0; p < pa.width * pa.height; p++) for (let c = 0; c < 4; c++) if (pa.rgba[p * 4 + c] !== pb.rgba[p * 4 + c]) { n++; break; }
  return n === 0 ? 'no pixel differs (the PNG bytes differ only in their encoding)' : `${n} of ${pa.width * pa.height} pixels differ`;
}

export function sameEveryRunUnderUpscale(bin: string, out: string, f: Fetched, runs: number): string | null {
  const name = f.sample.name;
  const doc = join(out, `scene-upscale-${name}.json`);
  writeFileSync(doc, JSON.stringify(sceneDoc(f)));
  const drawn: Drawn[] = [drawOnce(bin, out, doc, f)];
  const first = drawn[0]!;
  const problems: string[] = [];
  for (let i = 2; i <= runs; i++) {
    const d = drawOnce(bin, out, doc, f);
    drawn.push(d);
    for (const [target, ext] of TARGETS) {
      if (d[target] === first[target]) continue;
      const a = readFileSync(join(out, `${first[target]}.${ext}`)); const b = readFileSync(join(out, `${d[target]}.${ext}`));
      problems.push(`${name}: run ${i}'s ${target} target (${d[target].slice(0, 12)}) differs from run 1's (${first[target].slice(0, 12)}): ${target === 'linear' ? linearDiff(a, b) : finalDiff(a, b)}`);
    }
  }
  const distinct = (t: Target): number => new Set(drawn.map((d) => d[t])).size;
  const samples = [...new Set(drawn.map((d) => d.samples))].join(', ');
  console.log(`${name} (history upscale, not an export): ${drawn.length} fresh processes, ${distinct('final')} distinct final and ${distinct('linear')} distinct linear targets at frame 0; the surface reports ${samples} sample(s) a pixel`);
  if (problems.length === 0) return null;
  return `${name} at frame 0, under history upscale and not an export, is not byte-identical across ${drawn.length} fresh deep-gpu run processes (${distinct('final')} distinct final, ${distinct('linear')} distinct linear targets):\n  ${problems.join('\n  ')}`;
}
