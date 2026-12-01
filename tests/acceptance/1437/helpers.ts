import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect } from 'vitest';
import { decodePng, type Image } from '../391/helpers.ts';
import { at, coverage, judge, load, within, type Obj, type Rect } from '../1434/helpers.ts';
import { FLOOR, device, lowest, role, type Appearance } from '../1436/helpers.ts';
import { PLAIN_LOOK, ball, camera, decode8, encode, material, sessionDoc, sun, type JsonObject } from '../424/helpers.ts';
import { half } from '../177/helpers.ts';

export { FLOOR, decodePng, device, half, judge, load, lowest, role };
export type { Appearance, Image, Obj };

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
export const TIMEOUT = 3_600_000;
export const AC = {
  1: '#1437.d14f2599', 2: '#1437.d936fcab', 3: '#1437.4088af4f', 4: '#1437.8f525c2c',
  5: '#1437.f63adba9', 6: '#1437.ea82dbee', 7: '#1437.898131d7', 8: '#1437.50829726',
} as const;

export const APPEARANCES: Appearance[] = ['light', 'dark'];
const LIVE = 'DEEP_1437_LIVE';

export function inconclusive(reason: string): never {
  expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}
function requireMacos(): void {
  if (process.platform !== 'darwin') inconclusive(`lit chrome runs on macOS only (the issue: Runs on Mac only); this is ${process.platform}`);
}
export function requireLive(what: string): void {
  if (process.env[LIVE] !== '1') inconclusive(`${what} opens the app's window on this Mac's screen; run with ${LIVE}=1 on the reference Mac (README: Run them)`);
  requireMacos();
}

type Which = 'replica' | 'app' | 'gpu' | 'render';
const BUILDS: Record<Which, { args: string[]; name: string; profile: 'debug' | 'release' }> = {
  replica: { args: ['build', '--locked', '-p', 'deep-replica', '--bin', 'deep-replica', '--features', 'chrome-fixture'], name: 'deep-replica', profile: 'debug' },
  app: { args: ['build', '--locked', '--release', '-p', 'deep-app', '--bin', 'deep-app', '--features', 'chrome-fixture'], name: 'deep-app', profile: 'release' },
  gpu: { args: ['build', '--locked', '--bin', 'deep-gpu'], name: 'deep-gpu', profile: 'debug' },
  render: { args: ['build', '--locked', '-p', 'deep-marks-render', '--bin', 'deep-canvas-render'], name: 'deep-canvas-render', profile: 'debug' },
};

function cargo(args: string[]): string {
  const env = { ...process.env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' };
  const r = spawnSync('cargo', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env });
  if (r.error) return `cargo could not run: ${r.error.message}`;
  if (r.status !== 0) return `cargo ${args.join(' ')} failed:\n${(r.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Download/.test(l)).join('\n').slice(0, 4000)}`;
  return '';
}

export function useBuild(which: Which, live = which === 'app'): () => string {
  let dir = '';
  let error = 'not built';
  const { args, name, profile } = BUILDS[which];
  beforeAll(() => {
    if (process.platform !== 'darwin' || (live && process.env[LIVE] !== '1')) return;
    dir = mkdtempSync(join(tmpdir(), `deep-1437-${which}-`));
    error = cargo(args);
    const target = process.env['CARGO_TARGET_DIR'] ?? join(REPO, 'target');
    if (error === '') copyFileSync(join(target, profile, name), join(dir, name));
  }, TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => {
    requireMacos();
    expect(error, `it builds: cargo ${args.join(' ')}`).toBe('');
    return join(dir, name);
  };
}
export type Plant = 'blurred_bitmap_shadow' | 'rebuilds_on_move' | 'glaring_metal' | 'gpu_load';

type Ran = { status: number | null; signal: NodeJS.Signals | null; stdout: string; stderr: string };
function run(bin: string, args: string[], plant?: Plant, input?: string): Ran {
  const env = { ...process.env };
  delete env['DEEP_CHROME_PLANT'];
  if (plant) env['DEEP_CHROME_PLANT'] = plant;
  const r = spawnSync(bin, args, { cwd: REPO, encoding: 'utf8', env, input, timeout: 1_800_000, killSignal: 'SIGKILL', maxBuffer: 512 * 1024 * 1024 });
  if (r.error && (r.error as NodeJS.ErrnoException).code !== 'ETIMEDOUT') throw Error(`${bin}: ${r.error.message}`);
  return { status: r.status, signal: r.signal, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}
const said = (r: Ran): string => `exit ${String(r.status)} (${r.signal ?? 'no signal'}): ${r.stderr.slice(-2000)}`;
const readJson = (path: string, what: string): Obj => {
  expect(existsSync(path), `${what} is written at ${path}`).toBe(true);
  return JSON.parse(readFileSync(path, 'utf8')) as Obj;
};

type Pointer = [number, number] | 'out';
interface DrawOpts { appearance?: Appearance; pointer?: Pointer[]; omitText?: string[]; plant?: Plant }
interface Drawn { pngs: Image[]; bytes: Buffer[]; report: Obj; refusals: Obj[] }

export function replica(bin: string, fx: Obj, opts: DrawOpts = {}): Drawn {
  const out = mkdtempSync(join(tmpdir(), 'deep-1437-replica-'));
  try {
    const file = join(out, 'fixture.json');
    writeFileSync(file, JSON.stringify(fx));
    const pointer = opts.pointer ?? [];
    const args = [
      '--chrome', file, '--out', out,
      ...(opts.appearance ? ['--appearance', opts.appearance] : []),
      ...pointer.flatMap((p) => ['--pointer', p === 'out' ? 'out' : `${p[0]},${p[1]}`]),
      ...(opts.omitText ?? []).flatMap((id) => ['--omit-text', id]),
    ];
    const r = run(bin, args, opts.plant);
    expect(r.status, `deep-replica ${args.slice(0, 8).join(' ')}${args.length > 8 ? ' …' : ''}${opts.plant ? ` (DEEP_CHROME_PLANT=${opts.plant})` : ''} exits 0: ${said(r)}`).toBe(0);
    const report = readJson(join(out, 'chrome.json'), 'chrome.json');
    const names = pointer.length === 0 ? ['chrome.png'] : pointer.map((_, i) => `chrome-${i}.png`);
    const [w, h] = fx['window'] as [number, number];
    const scale = fx['scale'] as number;
    const bytes = names.map((n) => readFileSync(join(out, 'screens', n)));
    const pngs = bytes.map((b, i) => {
      const png = decodePng(b);
      expect([png.width, png.height], `screens/${names[i]} is the fixture's window in device px`).toEqual([w * scale, h * scale]);
      return png;
    });
    expect(Array.isArray(report['refusals']), `chrome.json lists its refusals: ${JSON.stringify(report).slice(0, 500)}`).toBe(true);
    if (opts.plant) expect(report['planted'], `chrome.json names the plant the run applied (DEEP_CHROME_PLANT=${opts.plant})`).toBe(opts.plant);
    return { pngs, bytes, report, refusals: report['refusals'] as Obj[] };
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}

export function live(bin: string, fx: Obj, mode: string[], plant?: Plant): { report: Obj; dir: string } {
  const dir = mkdtempSync(join(tmpdir(), 'deep-1437-live-'));
  const file = join(dir, 'fixture.json');
  writeFileSync(file, JSON.stringify(fx));
  const args = ['--chrome', file, ...mode.map((m) => m.replace('{dir}', dir))];
  const r = run(bin, args, plant);
  expect(r.status, `deep-app ${args.join(' ')}${plant ? ` (DEEP_CHROME_PLANT=${plant})` : ''} exits 0: ${said(r)}`).toBe(0);
  const report = r.stdout.split('\n').reverse().map((l) => { try { return JSON.parse(l) as unknown; } catch { return null; } })
    .find((v): v is Obj => typeof v === 'object' && v !== null && (v as Obj)['chrome'] === 1437);
  expect(report, `deep-app prints its report line {"chrome": 1437, …}: ${r.stdout.slice(-800)}`).toBeDefined();
  if (plant) expect(report!['planted'], `the report names the plant the run applied (DEEP_CHROME_PLANT=${plant})`).toBe(plant);
  return { report: report!, dir };
}

export function lookCheck(bin: string, looks: Obj[]): Obj[] {
  const r = run(bin, ['look'], undefined, `${looks.map((look) => JSON.stringify({ look })).join('\n')}\n`);
  expect(r.status, `deep-canvas-render look exits 0: ${said(r)}`).toBe(0);
  const lines = r.stdout.split('\n').filter((l) => l.trim() !== '');
  expect(lines.length, `deep-canvas-render look answers one line per look: ${r.stdout.slice(0, 800)}`).toBe(looks.length);
  return lines.map((l) => JSON.parse(l) as Obj);
}

const CLEAN = JSON.parse(readFileSync(join(REPO, 'crates', 'deep-canvas-marks', 'looks', 'clean.json'), 'utf8')) as Obj;
type Material = 'metal' | 'plastic' | 'glass' | 'paper';
export const MATERIALS: Material[] = ['metal', 'plastic', 'glass', 'paper'];

interface DistantLamp { id: string; kind: 'distant'; direction: [number, number, number]; spread: number; intensity: number }
interface PointerLamp { id: string; kind: 'pointer'; height: number; radius: number; intensity: number }
type Lamp = DistantLamp | PointerLamp;
interface Lit { lamps: Lamp[]; shadow: { ambient: number }; materials: Record<string, Material> }
export const KEY: DistantLamp = { id: 'key', kind: 'distant', direction: [-0.35, -0.55, 0.76], spread: 12, intensity: 1 };
export const POINTER: PointerLamp = { id: 'pointer', kind: 'pointer', height: 160, radius: 40, intensity: 1 };
const SHADOW = { ambient: 0.35 };

export function litLook(lit: Partial<Lit> = {}, id = 'lit-1437'): Obj {
  return {
    ...structuredClone(CLEAN), id, description: 'The clean look with lit chrome, for #1437\'s acceptance tests.',
    lit: { lamps: lit.lamps ?? [KEY, POINTER], shadow: lit.shadow ?? SHADOW, materials: lit.materials ?? { raised: 'plastic' } },
  };
}
const litOf = (fx: Obj): Lit => (fx['look'] as Obj)['lit'] as Lit;
export function withoutLit(fx: Obj): Obj {
  const copy = structuredClone(fx);
  delete copy['look'];
  const walk = (nodes: Obj[]): void => { for (const n of nodes) { delete n['height']; delete n['material']; walk((n['children'] as Obj[] | undefined) ?? []); } };
  walk(copy['nodes'] as Obj[]);
  return copy;
}

export const GROUND: [number, number, number] = [200, 200, 200];
export const CARD: Rect = [160, 100, 160, 100];
export const CARD_RADIUS = 24;
const CARD_HEIGHT = 12;
export function shadowFixture(pointer: boolean): Obj {
  return {
    format: 'chrome@1', window: [480, 320], scale: 2, background: GROUND,
    look: litLook({ lamps: pointer ? [KEY, POINTER] : [KEY] }),
    nodes: [{ id: 'card', rect: CARD, radius: CARD_RADIUS, fill: [240, 240, 240], height: CARD_HEIGHT, material: 'plastic' }],
  };
}

const surfaceId = (m: Material): string => `lit-${m}`;
export const textId = (m: Material): string => `text-${m}`;
export const SURFACES: Record<Material, Rect> = {
  metal: [40, 40, 260, 140], plastic: [340, 40, 260, 140], glass: [40, 220, 260, 140], paper: [340, 220, 260, 140],
};
export const textRect = ([x, y, w, h]: Rect): Rect => [x + 16, y + h - 36, w - 32, 18];
export function litFixture(lit: Partial<Lit> = {}): Obj {
  const [gx, gy] = SURFACES.glass;
  return {
    format: 'chrome@1', window: [640, 400], scale: 2, background: 'ground', look: litLook(lit),
    nodes: [
      { id: 'behind-glass', rect: [gx + 100, gy + 16, 60, 30], radius: 15, fill: 'accent' },
      ...MATERIALS.map((m) => ({
        id: surfaceId(m), rect: SURFACES[m], radius: 16, fill: 'raised', height: 8, material: m,
        ...(m === 'glass' ? { backdrop: { scale: 1 } } : {}),
        children: [{ id: textId(m), rect: textRect(SURFACES[m]), text: { content: 'Sixty lamp positions', size: 13, color: 'ink_secondary' } }],
      })),
    ],
  };
}
export const LAMP_POSITIONS: [number, number][] = Array.from({ length: 60 }, (_, k) => [32 + (k % 10) * 64, 40 + Math.floor(k / 10) * 64]);
export function referenceFixture(): Obj {
  const nodes: Obj[] = [];
  for (let row = 0; row < 3; row++) for (let col = 0; col < 6; col++) {
    const i = row * 6 + col;
    const m = MATERIALS[i % 4]!;
    const rect: Rect = [24 + col * 248, 24 + row * 318, 224, 290];
    nodes.push({
      id: `surface-${i}`, rect, radius: 16, fill: 'raised', height: 8, material: m, ...(m === 'glass' ? { backdrop: { scale: 1 } } : {}),
      children: [{ id: `text-${i}`, rect: textRect(rect), text: { content: 'The reference window', size: 13, color: 'ink_secondary' } }],
    });
  }
  return { format: 'chrome@1', window: [1512, 982], scale: 2, background: 'ground', look: litLook(), nodes };
}
export const CANVAS_LOOK: JsonObject = { ...PLAIN_LOOK, id: 'canvas-1437', tone_map: { agx: { white: 8, contrast: 1.25 } } };
export const SLOT: Rect = [100, 60, 120, 120];
const SLOT_RADIUS = 16;
export const SLOT_SCALE = 2;
export const SLOT_PX: [number, number] = [SLOT[2] * SLOT_SCALE, SLOT[3] * SLOT_SCALE];

export function knobDoc(): JsonObject {
  return sessionDoc('knob-1437', SLOT_PX, {
    cam: camera([0, 1.2, 3.4], [0, 0, 0], 38),
    sky: { kind: 'sky@1', params: { top: [0.32, 0.36, 0.42, 1], low: [0.06, 0.06, 0.07, 1], ambient_top: [0.25, 0.27, 0.3], ambient_low: [0.04, 0.04, 0.04] } },
    knob_mat: material({ base_color: [0.78, 0.78, 0.8, 1], metallic: 1, roughness: 0.28 }),
    pip_mat: material({ base_color: [0, 0, 0, 1], emission: [1, 0.55, 0.2], emission_strength: 6 }),
    knob: ball(1, [0, 0, 0], 'knob_mat'),
    pip: ball(0.12, [0, 0.55, 0.85], 'pip_mat'),
    key: sun(Math.PI, [-35, 25, 0], false),
  });
}
export function slotFixture(doc: string): Obj {
  return {
    format: 'chrome@1', window: [320, 240], scale: SLOT_SCALE, background: 'ground',
    nodes: [{ id: 'knob-slot', rect: SLOT, radius: SLOT_RADIUS, scene: { doc, look: CANVAS_LOOK } }],
  };
}
function sdf(px: number, py: number, [x, y, w, h]: Rect, r: number): number {
  const qx = Math.abs(px - (x + w / 2)) - (w / 2 - r);
  const qy = Math.abs(py - (y + h / 2)) - (h / 2 - r);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}
function covered(t: number): number {
  if (t <= -1) return 1;
  if (t >= 1) return 0;
  return (Math.acos(t) - t * Math.sqrt(1 - t * t)) / Math.PI;
}
const rad = (deg: number): number => (deg * Math.PI) / 180;
function visibility(lamp: Lamp, px: number, py: number, rect: Rect, radius: number, height: number, pointer: [number, number] | null): number | null {
  let qx: number; let qy: number; let rho: number;
  if (lamp.kind === 'distant') {
    const [dx, dy, dz] = lamp.direction;
    const n = Math.hypot(dx, dy, dz);
    qx = px + (dx / n) * (height / (dz / n));
    qy = py + (dy / n) * (height / (dz / n));
    rho = height * Math.tan(rad(lamp.spread));
  } else {
    if (pointer === null) return null;
    qx = px + (pointer[0] - px) * (height / lamp.height);
    qy = py + (pointer[1] - py) * (height / lamp.height);
    rho = (lamp.radius * height) / lamp.height;
  }
  return 1 - covered(sdf(qx, qy, rect, radius) / rho);
}
function groundReference(lit: Lit, ground: [number, number, number], rect: Rect, radius: number, height: number, pointer: [number, number] | null): (px: number, py: number) => number[] {
  const a = lit.shadow.ambient;
  return (px, py) => {
    let sum = 0; let weight = 0;
    for (const lamp of lit.lamps) {
      const v = visibility(lamp, px, py, rect, radius, height, pointer);
      if (v === null) continue;
      sum += lamp.intensity * v; weight += lamp.intensity;
    }
    const lamps = weight === 0 ? 1 : sum / weight;
    const s = sdf(px, py, rect, radius);
    const contact = 0.5 * (1 - s / Math.hypot(s, height));
    const k = (1 - a) * lamps + a * (1 - contact);
    return ground.map((c) => 255 * encode(decode8(c) * k));
  };
}
function* shadowPixels(window: [number, number], scale: number, rect: Rect, radius: number): Generator<[number, number]> {
  const [x, y, w, h] = rect;
  const x0 = Math.max(0, Math.floor((x - 48) * scale)); const y0 = Math.max(0, Math.floor((y - 48) * scale));
  const x1 = Math.min(window[0] * scale, Math.ceil((x + w + 48) * scale)); const y1 = Math.min(window[1] * scale, Math.ceil((y + h + 48) * scale));
  for (let py = y0; py < y1; py++) for (let px = x0; px < x1; px++) {
    if (sdf((px + 0.5) / scale, (py + 0.5) / scale, rect, radius) * scale >= 2) yield [px, py];
  }
}
export function shadowFindings(png: Image, fx: Obj, pointer: [number, number] | null, limit = 5): { findings: string[]; pixels: [number, number][]; want: (x: number, y: number) => number[] } {
  const scale = fx['scale'] as number;
  const ref = groundReference(litOf(fx), GROUND, CARD, CARD_RADIUS, CARD_HEIGHT, pointer);
  const want = (x: number, y: number): number[] => ref((x + 0.5) / scale, (y + 0.5) / scale);
  const pixels = [...shadowPixels(fx['window'] as [number, number], scale, CARD, CARD_RADIUS)];
  return { findings: within(png, pixels, want, 1, limit), pixels, want };
}
export function* facePixels(rect: Rect, radius: number, scale: number): Generator<[number, number]> {
  const d = device(rect, scale);
  for (let y = d[1]; y < d[1] + d[3]; y++) for (let x = d[0]; x < d[0] + d[2]; x++) {
    if (sdf((x + 0.5) / scale, (y + 0.5) / scale, rect, radius) * scale <= -4) yield [x, y];
  }
}
export function* slotPixels(): Generator<[number, number]> {
  const d = device(SLOT, SLOT_SCALE);
  for (let y = d[1]; y < d[1] + d[3]; y++) for (let x = d[0]; x < d[0] + d[2]; x++) if (coverage(x, y, d, SLOT_RADIUS * SLOT_SCALE) === 1) yield [x, y];
}

function blankWhy(img: Image): string | null {
  const counts = new Map<number, number>();
  for (let i = 0; i < img.rgba.length; i += 4) {
    const k = (img.rgba[i]! << 24) | (img.rgba[i + 1]! << 16) | (img.rgba[i + 2]! << 8) | img.rgba[i + 3]!;
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const total = img.rgba.length / 4;
  const modal = Math.max(...counts.values());
  if (counts.size < 32) return `${counts.size} distinct colors, under 32`;
  if ((total - modal) / total < 0.05) return `${(((total - modal) / total) * 100).toFixed(2)}% of pixels off the modal color, under 5%`;
  return null;
}
export function notBlank(img: Image, what: string): void {
  const why = blankWhy(img);
  if (why) expect.fail(`BLOCKED: blank: ${what} is flat to the blank guard (${why})`);
}
export const pngDepth = (file: Buffer): number => file[24]!;
export function quantile(values: number[], q: number): number {
  const s = [...values].sort((a, b) => a - b);
  return s[Math.max(0, Math.ceil(q * s.length) - 1)]!;
}
export const rgbOf = (img: Image, x: number, y: number): [number, number, number] => { const p = at(img, x, y); return [p[0], p[1], p[2]]; };
