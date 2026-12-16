import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, expect } from 'vitest';
import { arr, decodePng, encodeRgbaPng, hasFile, obj, px, REPO, sha256, shown, type Image, type JsonObject, type JsonValue } from '../467/helpers.ts';

export { errorsOf, describeErrors, failsNaming, issuesOf, LOOK, none, render, requireMetal, shown, useDir, type JsonObject } from '../467/helpers.ts';

export const AC = {
  1: 'AC1 #3989.87f39e2a',
  2: 'AC2 #3989.64356ff3',
  3: 'AC3 #3989.72f7887e',
  4: 'AC4 #3989.6d343f8b',
} as const;

export const TIMEOUT = 1_800_000;
export const PLANT = 'nine_patch_stretches_whole';

type Bin = 'deep-layout' | 'deep-gpu' | 'deep-canvas-render';
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const RUSTUP = '/opt/homebrew/opt/rustup/bin';
const blocked = (why: string): never => expect.fail(`BLOCKED: ${why}; this is not a pass`);

export function useBuilt(bin: Bin): () => string {
  let dir = '';
  let refusal = '';
  beforeAll(() => {
    const args = ['cargo', 'build', '--locked', '--bin', bin];
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
      CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
      ...(existsSync(RUSTUP) ? { PATH: `${RUSTUP}:${process.env['PATH'] ?? ''}` } : {}),
    };
    const run = spawnSync(join(REPO, 'scripts', 'lease'), args, { cwd: REPO, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    const said = `${run.stdout ?? ''}\n${run.stderr ?? ''}`;
    if (run.error) refusal = `BLOCKED: scripts/lease ${args.join(' ')} could not start: ${run.error.message}`;
    else if (/INCONCLUSIVE no grant/.test(said)) refusal = `INCONCLUSIVE: scripts/lease got no build grant for ${args.join(' ')}; this is not a pass`;
    else if (run.status === 127) refusal = `BLOCKED: cargo is not on PATH for scripts/lease ${args.join(' ')}; this is not a pass`;
    else if (run.status !== 0) refusal = `scripts/lease ${args.join(' ')} exited ${String(run.status)}:\n${said.split('\n').filter((l) => !/Compiling|Blocking waiting|Finished|Download|Updating|Locking/.test(l)).join('\n').slice(-4000)}`;
    else {
      dir = mkdtempSync(join(tmpdir(), 'deep-3989-bin-'));
      copyFileSync(join(TARGET, 'debug', bin), join(dir, bin));
    }
  }, 3_600_000);
  afterAll(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
    dir = '';
  });
  return () => {
    if (refusal) expect.fail(refusal);
    return join(dir, bin);
  };
}

const SOURCE: [number, number] = [64, 64];
type Rgba = [number, number, number, number];
const sourcePixel = (x: number, y: number): Rgba => [4 * x + 2, 4 * y + 2, (37 * x + 11 * y) % 256, 255];
const FIXTURE_PNG = encodeRgbaPng(SOURCE[0], SOURCE[1], sourcePixel);
const FIXTURE = sha256(FIXTURE_PNG);

export function storeHoldingFixture(dir: string): string {
  const store = join(dir, 'store');
  mkdirSync(store, { recursive: true });
  writeFileSync(join(store, FIXTURE), FIXTURE_PNG);
  return store;
}

export interface Margins { left: number; top: number; right: number; bottom: number }
export const MARGINS: Margins = { left: 10, top: 20, right: 30, bottom: 40 };

export function doc(id: string, size: [number, number], items: JsonObject[]): JsonObject {
  return {
    format: 1, id, profile: 'figure', title: `#3989 ${id}`, description: `The #3989 acceptance document ${id}.`, size,
    budget: { class: 'figure' }, layers: { main: { writer: 'agent-a', title: 'Main', order: 'a0' } },
    items: Object.fromEntries(items.map((i) => [String(i['id']), i])),
  };
}

export const ninePatch = (id: string, params: JsonObject, extra: JsonObject = {}): JsonObject =>
  ({ id, kind: 'nine_patch@1', layer: 'main', name: id, order: 'a1', params: { asset: FIXTURE, ...params }, ...extra });

export type Box = [number, number, number, number];
export function solveAll(bin: string, docs: JsonObject[]): Record<string, Box>[] {
  const run = spawnSync(bin, ['solve'], { cwd: REPO, input: `${docs.map((d) => JSON.stringify({ doc: d })).join('\n')}\n`, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: TIMEOUT, killSignal: 'SIGKILL' });
  if (run.error) throw Error(`deep-layout solve: ${run.error.message}`);
  expect(run.status, `deep-layout solve exits 0; stderr: ${(run.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = (run.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, 'deep-layout solve answers one line per document').toBe(docs.length);
  return lines.map((line, i) => {
    const answer = obj(JSON.parse(line) as JsonValue, `deep-layout solve, document ${i}`);
    expect(answer['ok'], `deep-layout solve lays out document ${i}: ${shown(answer)}`).toBe(true);
    return obj(answer['boxes'], `deep-layout solve, document ${i}: boxes`) as unknown as Record<string, Box>;
  });
}

function runGpu(bin: string, out: string, calls: JsonObject[], planted?: typeof PLANT): JsonObject[] {
  const args = ['run', ...(planted ? ['--planted', planted] : [])];
  const name = `deep-gpu ${args.join(' ')}`;
  const run = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: TIMEOUT, killSignal: 'SIGKILL' });
  if (run.error) throw Error(`${name}: ${run.error.message}`);
  const stdout = run.stdout ?? '';
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${name} answers one line; exit ${String(run.status)}; stdout: ${stdout.slice(0, 1500)}; stderr: ${(run.stderr ?? '').slice(-3000)}`).toBe(1);
  const answer = obj(JSON.parse(lines[0]!) as JsonValue, `${name}: the answer`);
  expect(answer['ok'], `${name} answers the scenario ok: ${shown(answer)}`).toBe(true);
  expect(run.status, `${name} exits 0; stderr: ${(run.stderr ?? '').slice(-3000)}`).toBe(0);
  const replies = arr(answer['replies'], `${name}: replies`).map((r, i) => obj(r, `${name}: replies[${i}]`));
  expect(replies.length, `${name}: one reply per call`).toBe(calls.length);
  return replies;
}

type Renderer = 'vello_cpu' | 'gpu_layer';
interface Drawn { bytes: Buffer; image: Image }

function drawnBy(out: string, reply: JsonObject, renderer: Renderer, what: string): Drawn {
  const rows = arr(reply['layers'], `${what}: layers`).map((l, i) => obj(l, `${what}: layers[${i}]`));
  const main = rows.find((l) => l['layer'] === 'main');
  expect(main, `${what}: the reply lists the layer main; it lists ${rows.map((l) => String(l['layer'])).join(', ') || 'none'}`).toBeDefined();
  const side = obj(obj(main!['drawn'], `${what}: drawn`)[renderer], `${what}: drawn.${renderer}`);
  if (side['code'] === 'no_device') blocked(`${what}: ${renderer} found no GPU device: ${shown(side)}`);
  expect(side['code'], `${what}: ${renderer} draws the layer, not refuses it: ${shown(side)}`).toBeUndefined();
  const bytes = hasFile(out, side['png'], 'png', `${what}: ${renderer}'s picture`);
  return { bytes, image: decodePng(bytes) };
}

const BOX: [number, number] = [320, 180];

export function drawnPlate(bin: string, dir: string, planted?: typeof PLANT): Record<Renderer, Drawn> {
  const store = storeHoldingFixture(dir);
  const out = join(dir, 'out');
  mkdirSync(out, { recursive: true });
  const plate = doc('plate', BOX, [ninePatch('plate', { box: [0, 0, BOX[0], BOX[1]], margins: { ...MARGINS }, draw_center: false })]);
  const what = `the plate at ${BOX[0]} × ${BOX[1]}${planted ? ` under --planted ${planted}` : ''}`;
  const [reply] = runGpu(bin, out, [{ call: 'layers', doc: plate, look: 'clean', by: ['vello_cpu', 'gpu_layer'], store }], planted);
  if (reply!['code'] === 'no_device') blocked(`${what}: no GPU device: ${shown(reply)}`);
  expect(reply!['code'], `${what}: the layers call is answered, not refused: ${shown(reply)}`).toBeUndefined();
  const drawn = { vello_cpu: drawnBy(out, reply!, 'vello_cpu', what), gpu_layer: drawnBy(out, reply!, 'gpu_layer', what) };
  for (const [renderer, d] of Object.entries(drawn)) expect([d.image.width, d.image.height], `${what}: ${renderer}'s picture is the document's size`).toEqual([...BOX]);
  return drawn;
}

interface Miss { what: string; got: Rgba }

export function cornerMisses(im: Image, label: string): Miss[] {
  const m = MARGINS;
  const [w, h] = BOX;
  const [sw, sh] = SOURCE;
  const corners: { name: string; at: [number, number]; from: [number, number]; size: [number, number] }[] = [
    { name: 'top-left', at: [0, 0], from: [0, 0], size: [m.left, m.top] },
    { name: 'top-right', at: [w - m.right, 0], from: [sw - m.right, 0], size: [m.right, m.top] },
    { name: 'bottom-left', at: [0, h - m.bottom], from: [0, sh - m.bottom], size: [m.left, m.bottom] },
    { name: 'bottom-right', at: [w - m.right, h - m.bottom], from: [sw - m.right, sh - m.bottom], size: [m.right, m.bottom] },
  ];
  const misses: Miss[] = [];
  for (const c of corners) {
    for (let dy = 0; dy < c.size[1]; dy++) {
      for (let dx = 0; dx < c.size[0]; dx++) {
        const [x, y, sx, sy] = [c.at[0] + dx, c.at[1] + dy, c.from[0] + dx, c.from[1] + dy];
        const got = px(im, x, y);
        const want = sourcePixel(sx, sy);
        if (got.some((v, i) => v !== want[i])) misses.push({ what: `${label}, ${c.name} corner: pixel (${x}, ${y}) is [${got.join(', ')}], the source's (${sx}, ${sy}) is [${want.join(', ')}]`, got });
      }
    }
  }
  return misses;
}

export function centreMisses(im: Image, label: string): string[] {
  const m = MARGINS;
  const [w, h] = BOX;
  const misses: string[] = [];
  for (let y = m.top; y < h - m.bottom; y++) {
    for (let x = m.left; x < w - m.right; x++) {
      const got = px(im, x, y);
      if (got[3] !== 0) misses.push(`${label}, centre [${m.left}, ${m.top}, ${w - m.left - m.right}, ${h - m.top - m.bottom}]: pixel (${x}, ${y}) is [${got.join(', ')}], not alpha 0`);
    }
  }
  return misses;
}
