import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { AC2, MINUTE, cargoBinary, cleanup, requireWindows, tempFolder, tilde } from './helpers.ts';
import { decodePng } from './png.ts';

afterAll(cleanup);

const SCENE = fileURLToPath(new URL('./fixtures/window.scene', import.meta.url));
const LOSS = 30;
const COUNT = 60;
const D3D12 = /^(dx12|d3d12)$/i;

type Px = [number, number, number, number];
interface Region { name: string; rect: [number, number, number, number]; moves?: { dx: number; dy: number; period: number }; fill: { color?: Px; stamp?: { bits: number; cell: number; one: Px; zero: Px } } }
interface Scene { size: [number, number]; view: [number, number]; background: Px; regions: Region[] }
const scene = JSON.parse(readFileSync(SCENE, 'utf8')) as Scene;

function frameBytes(n: number): Buffer {
  const [w, h] = scene.size;
  const out = Buffer.alloc(w * h * 4);
  for (let i = 0; i < w * h; i++) out.set(scene.background, i * 4);
  for (const r of scene.regions) {
    const shift = r.moves ? n % r.moves.period : 0;
    const [rx, ry] = [r.rect[0] + (r.moves?.dx ?? 0) * shift, r.rect[1] + (r.moves?.dy ?? 0) * shift];
    for (let y = Math.max(0, ry); y < Math.min(h, ry + r.rect[3]); y++) {
      for (let x = Math.max(0, rx); x < Math.min(w, rx + r.rect[2]); x++) {
        const s = r.fill.stamp;
        const k = s ? Math.floor((x - rx) / s.cell) : 0;
        const px = s ? (k < s.bits && ((n % 2 ** s.bits) >> (s.bits - 1 - k)) & 1 ? s.one : s.zero) : r.fill.color!;
        out.set(px, (y * w + x) * 4);
      }
    }
  }
  return out;
}
const frameHash = (n: number): string => createHash('sha256').update(frameBytes(n)).digest('hex');

type Json = Record<string, unknown>;
interface Frame { frame: number; path?: string; pixel_hash?: string | null; window?: string }
interface Played { said: string; out: string; replies: Json[] | null }

const gpu = (): Promise<string> => cargoBinary('deep-gpu', ['-p', 'deep-gpu-layer', '--bin', 'deep-gpu', '--features', 'test-faults'], 'deep-gpu-test-faults');

async function play(flags: string[], calls: Json[]): Promise<Played> {
  requireWindows();
  const bin = await gpu();
  const out = tempFolder();
  const r = spawnSync(bin, ['run', ...flags], { input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', timeout: 20 * MINUTE, maxBuffer: 1 << 28, windowsHide: true });
  const said = tilde(`exit ${r.status ?? r.signal}, stdout ${r.stdout.slice(0, 1500)}, stderr ${r.stderr.slice(-1500)}`);
  try {
    const line = JSON.parse(r.stdout.split('\n')[0] ?? '') as Json;
    return { said, out, replies: line.ok === true && Array.isArray(line.replies) ? (line.replies as Json[]) : null };
  } catch {
    return { said, out, replies: null };
  }
}
const framesCall = (more: Json): Json => ({ call: 'frames', scene: SCENE, path: 'zero_copy', ...more });

function windowProblems(p: Played, f: Frame | undefined, n: number): string[] {
  if (!f?.window) return [`frame ${n} has no window capture`];
  const file = join(p.out, `${f.window}.png`);
  if (!existsSync(file)) return [`frame ${n}'s window capture ${f.window}.png isn't in out`];
  const image = decodePng(readFileSync(file));
  const [w, h] = scene.size;
  const [vx, vy] = scene.view;
  if (image.width < vx + w || image.height < vy + h) return [`frame ${n}'s window capture is ${image.width} × ${image.height}, too small to hold the view at (${vx}, ${vy})`];
  const bytes = frameBytes(n);
  let differing = 0;
  let first = '';
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const s = (y * w + x) * 4;
      const d = ((vy + y) * image.width + vx + x) * 4;
      const want = [bytes[s + 2]!, bytes[s + 1]!, bytes[s]!];
      const got = [image.rgba[d]!, image.rgba[d + 1]!, image.rgba[d + 2]!];
      if (want.some((v, i) => Math.abs(v - got[i]!) > 1)) {
        differing++;
        first ||= `at view (${x}, ${y}) the window holds RGB ${got.join(', ')} where frame ${n} holds ${want.join(', ')}`;
      }
    }
  }
  return differing ? [`${differing} of ${w * h} pixels of the view in frame ${n}'s window capture differ from the frame by more than one code value; ${first}`] : [];
}

function framesOf(reply: Json | undefined): { frames: Frame[]; losses: number } | null {
  if (!reply || !Array.isArray(reply.frames)) return null;
  return { frames: reply.frames as Frame[], losses: typeof reply.device_losses === 'number' ? reply.device_losses : -1 };
}
const backendOf = (reply: Json | undefined): unknown => (reply?.device as Json | undefined)?.backend;

function reachesProblems(p: Played, last: number): string[] {
  const got = framesOf(p.replies?.[0]);
  if (!got) return [`the frames call was not answered with frames: ${p.said}`];
  const problems: string[] = [];
  const backend = backendOf(p.replies?.[1]);
  if (typeof backend !== 'string' || !D3D12.test(backend)) problems.push(`the GPU layer's device runs on ${JSON.stringify(backend)}, not Direct3D 12`);
  for (let n = 0; n <= last; n++) {
    const f = got.frames.find((x) => x.frame === n);
    if (!f) problems.push(`frame ${n} was never presented`);
    else if (f.path !== 'zero_copy') problems.push(`frame ${n} reached the window by ${JSON.stringify(f.path)}, not the shared handle (zero_copy)`);
    else if (f.pixel_hash !== frameHash(n)) problems.push(`frame ${n}'s slot hashes ${f.pixel_hash}, not frame ${n}'s ${frameHash(n)}`);
  }
  return [...problems, ...windowProblems(p, got.frames.find((x) => x.frame === last), last)];
}

function drawsAgainProblems(p: Played): string[] {
  const got = framesOf(p.replies?.[0]);
  if (!got) return [`the frames call with the device removed at frame ${LOSS} was not answered with frames: ${p.said}`];
  const problems: string[] = [];
  if (got.losses !== 1) problems.push(`the call counts ${got.losses} device losses, not the one removal at frame ${LOSS}`);
  const backend = backendOf(p.replies?.[1]);
  if (typeof backend !== 'string' || !D3D12.test(backend)) problems.push(`after the removal the device runs on ${JSON.stringify(backend)}, not Direct3D 12`);
  for (let n = LOSS + 1; n < COUNT; n++) {
    const f = got.frames.find((x) => x.frame === n);
    if (!f) problems.push(`frame ${n}, after the removal, was never presented`);
    else if (f.pixel_hash !== frameHash(n)) problems.push(`frame ${n}, after the removal, hashes ${f.pixel_hash ?? 'null'}, not frame ${n}'s ${frameHash(n)}: it didn't draw again`);
  }
  return [...problems, ...windowProblems(p, got.frames.find((x) => x.frame === COUNT - 1), COUNT - 1)];
}

const reaching = (layer: boolean): Promise<Played> => play([], [framesCall({ count: 10, capture: [9], layer }), { call: 'surface' }]);
const removing = (flags: string[]): Promise<Played> => play(flags, [framesCall({ count: COUNT, lose_device_at: LOSS, capture: [COUNT - 1] }), { call: 'surface' }]);

describe(`${AC2} A canvas frame reaches the app's window through Direct3D 12, and a device that is removed and comes back draws again`, () => {
  it(`${AC2} each of ten frames is drawn on a Direct3D 12 device and handed to the window by its shared handle, and the window capture shows the last one in the view`, async () => {
    const p = await reaching(true);
    expect(reachesProblems(p, 9), p.said).toEqual([]);
  }, 120 * MINUTE);

  it(`${AC2} (wrong program) a window drawn without the GPU layer's view fails the check, naming the pixels that differ`, async () => {
    const p = await reaching(false);
    const problems = reachesProblems(p, 9);
    expect(problems.some((x) => /pixels of the view in frame 9's window capture differ/.test(x)), `the check on a window with no view: ${problems.join('; ')}`).toBe(true);
  }, 120 * MINUTE);

  it(`${AC2} with the device removed while frame ${LOSS} draws, every later frame draws its own picture on Direct3D 12 again and the window shows frame ${COUNT - 1}`, async () => {
    const p = await removing([]);
    expect(drawsAgainProblems(p), p.said).toEqual([]);
  }, 120 * MINUTE);

  it(`${AC2} (wrong program) a device that never comes back, every reopen failing, fails the check, naming a frame after the removal`, async () => {
    const p = await removing(['--fail-reopen', 'always']);
    const problems = drawsAgainProblems(p);
    expect(problems.some((x) => /after the removal|not answered with frames/.test(x)), `the check on a device that never comes back: ${problems.join('; ')}`).toBe(true);
  }, 120 * MINUTE);
});
