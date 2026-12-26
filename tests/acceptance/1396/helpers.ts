import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join, resolve } from 'node:path';
import { afterAll, beforeAll, expect } from 'vitest';
import {
  REPO, arr, cleanEnv, decodePng, inconclusive, isObject, num, obj, requireMetal, sha256, shown, str, sub, tilde, writeJson,
  type Image, type JsonObject, type JsonValue,
} from '../178/helpers.ts';
import type { Lobes, Rgb } from './albedo-reference.ts';

export { REPO, arr, blocked, filesIn, fmt, inconclusive, isObject, none, num, obj, sha256, shown, str, sub, tilde, writeJson } from '../178/helpers.ts';
export type { Image, JsonObject, JsonValue } from '../178/helpers.ts';

export const AC = {
  1: 'AC1 #1396.03ab72cd',
  2: 'AC2 #1396.8d796851',
  3: 'AC3 #1396.5bc65ae3',
  4: 'AC4 #1396.ae46a757',
  5: 'AC5 #1396.76b6f70a',
  6: 'AC6 #1396.9931eadc',
  7: 'AC7 #1396.5b8cb81e',
  8: 'AC8 #1396.8055c80d',
  9: 'AC9 #1396.b89ce898',
  10: 'AC10 #1396.a152e8d0',
  11: 'AC11 #1396.121a163e',
  12: 'AC12 #1396.1dc216de',
} as const;
export const TIMEOUT = 7_200_000;
export const SPHERES = 'parity/truth/spheres.scene';
export const SLAB = 'parity/truth/slab.scene';
export const LOBES = ['coat', 'sheen', 'iridescence'] as const;
export type Lobe = (typeof LOBES)[number];
export const materialRow = (lobe: Lobe): string => `parity/truth/${lobe}.scene`;
export const CHANNELS = ['red', 'green', 'blue'] as const;
export const DELTA_LIMIT = 2;
export const FRACTION_FLOOR = 0.95;
export const SSIM_FLOOR = 0.96;

const SUITE_SCRIPT = join(REPO, 'scripts', 'parity-suite.mjs');
const TARGET = resolve(REPO, process.env['CARGO_TARGET_DIR'] ?? 'target');
const DEEP_GPU = join(TARGET, 'debug', 'deep-gpu');
const DEEP_ORACLE = join(TARGET, 'debug', 'deep-oracle');
const BUILDS = [['-p', 'deep-gpu-layer', '--bin', 'deep-gpu', '--features', 'test-seam'], ['-p', 'deep-oracle']];

let built = false;
function buildOnce(): void {
  if (built) return;
  requireMetal();
  for (const what of BUILDS) {
    const args = ['cargo', 'build', '--locked', ...what];
    const r = spawnSync(join(REPO, 'scripts', 'lease'), args, { cwd: REPO, encoding: 'utf8', maxBuffer: 2 ** 28, env: cleanEnv({ CARGO_TARGET_DIR: TARGET }) });
    const said = tilde(`${r.error?.message ?? ''}\n${r.stdout ?? ''}\n${r.stderr ?? ''}`).slice(-3000);
    if (r.status !== 0 && /no grant/i.test(said)) inconclusive(`no build grant came for ${args.join(' ')}: ${said}`);
    expect(r.status, `scripts/lease ${args.join(' ')}: ${said}`).toBe(0);
  }
  built = true;
}

export interface World { dir: string; store: string }
export function useWorld(): () => World {
  let dir = '';
  beforeAll(() => { dir = mkdtempSync(join(tmpdir(), 'deep-1396-')); });
  afterAll(() => { rmSync(dir, { recursive: true, force: true }); });
  return () => ({ dir, store: sub(dir, 'store') });
}

function shippedSuite(): { lane: JsonObject; rows: Map<string, JsonObject> } {
  const suite = obj(JSON.parse(readFileSync(join(REPO, 'scripts', 'parity-suite.json'), 'utf8')) as JsonValue, 'scripts/parity-suite.json');
  const lane = obj(suite['lanes'], 'the shipped suite: lanes')['truth'];
  expect(isObject(lane), `scripts/parity-suite.json has a truth lane; its lanes are ${Object.keys(suite['lanes'] as JsonObject).join(', ')}`).toBe(true);
  const rows = arr(suite['fixtures'], 'the shipped suite: fixtures').filter(isObject).filter((row) => Array.isArray(row['lanes']) && row['lanes'].includes('truth'));
  return { lane: lane as JsonObject, rows: new Map(rows.map((row) => [String(row['name']), row])) };
}
export function shippedRow(name: string): JsonObject {
  const { rows } = shippedSuite();
  return obj(rows.get(name), `the shipped truth row ${name} (the lane has ${[...rows.keys()].join(', ') || 'no rows'})`);
}
export function documentOf(row: JsonObject): JsonObject {
  const path = str(row['document'], `${String(row['name'])}: document`);
  return obj(JSON.parse(readFileSync(isAbsolute(path) ? path : join(REPO, path), 'utf8')) as JsonValue, path);
}
export const itemsOf = (doc: JsonObject): JsonObject[] => Object.values(obj(doc['items'], 'the document: items')).filter(isObject);
export const kindOf = (item: JsonObject): string => String(item['kind'] ?? '');
export const paramsOf = (item: JsonObject): JsonObject => (isObject(item['params']) ? item['params'] : {});

export interface TruthRun { planted?: string; keepTwins?: boolean; lane?: JsonObject; change?: (row: JsonObject) => JsonObject; store?: string }
let runs = 0;
export function runTruth(world: World, names: readonly string[], o: TruthRun = {}): Map<string, JsonObject> {
  const { lane } = shippedSuite();
  const rows = names.map(shippedRow).map((row) => (o.change ? o.change(row) : row)).map((row) => (o.keepTwins ? row : { ...row, twins: [] }));
  buildOnce();
  runs += 1;
  const label = `run-${process.pid}-${runs}`;
  const suite = writeJson(world.dir, `suite-${label}`, { lanes: { truth: { ...lane, ...o.lane } }, fixtures: rows, waivers: [], expected_failures: [] });
  const args = ['run', 'truth', '--suite', suite, '--store', o.store ?? world.store, '--commit', sha256(label).slice(0, 40), ...(o.planted ? ['--planted', o.planted] : [])];
  const said = `parity-suite.mjs run truth${o.planted ? ` --planted ${o.planted}` : ''}`;
  const r = spawnSync(process.execPath, [SUITE_SCRIPT, ...args], {
    cwd: REPO, encoding: 'utf8', maxBuffer: 2 ** 30, timeout: 6_000_000, env: cleanEnv({ CARGO_TARGET_DIR: TARGET, DEEP_FETCH_NETWORK: '1' }),
  });
  const last = (r.stdout ?? '').trim().split('\n').at(-1) ?? '';
  expect(last.startsWith('{'), `${said} prints its record as its last line; exit ${r.status}, stdout ${tilde(last.slice(0, 600))}, stderr ${tilde((r.stderr ?? '').slice(-1500))}`).toBe(true);
  const record = obj(JSON.parse(last) as JsonValue, `${said}: the record`);
  const answered = new Map(arr(record['rows'], `${said}: rows`).filter(isObject).map((row) => [String(row['fixture']), row]));
  for (const name of names) expect(answered.has(name), `${said} answers ${name}`).toBe(true);
  return answered;
}
export function runOne(world: World, name: string, o: TruthRun = {}): JsonObject {
  return runTruth(world, [name], o).get(name)!;
}

export const reasonOf = (row: JsonObject): string => String(row['reason'] ?? '');
export function expectVerdict(row: JsonObject, verdict: string, naming: RegExp[] = []): void {
  const said = `${String(row['fixture'])} reads ${String(row['verdict'])}: ${tilde(reasonOf(row)) || 'no reason'}`;
  if (row['verdict'] === 'BLOCKED' && verdict !== 'BLOCKED') expect.fail(`BLOCKED: ${said}; this is not a pass`);
  expect(row['verdict'], `${said}; twins ${tilde(shown(row['twins'], 900))}`).toBe(verdict);
  for (const name of naming) expect(reasonOf(row), `${said}, which names ${name}`).toMatch(name);
}
export const truthOf = (row: JsonObject): JsonObject => obj(row['truth'], `${String(row['fixture'])}: truth (${String(row['verdict'])}: ${tilde(reasonOf(row))})`);
export function regionOf(row: JsonObject, region: string): JsonObject {
  return obj(obj(truthOf(row)['regions'], `${String(row['fixture'])}: truth.regions`)[region], `${String(row['fixture'])}: truth.regions.${region}`);
}
export const rgb = (v: JsonValue | undefined, what: string): Rgb => {
  const list = arr(v, what);
  expect(list.length, `${what} has three channels`).toBe(3);
  return [num(list[0], what), num(list[1], what), num(list[2], what)];
};

export function drawnFiles(world: World, row: JsonObject, regions: readonly string[]): Map<string, Buffer> {
  const name = String(row['fixture']);
  const truth = truthOf(row);
  const [frames, masks] = [obj(truth['frames'], `${name}: truth.frames`), obj(truth['masks'], `${name}: truth.masks`)];
  const read = (v: JsonValue | undefined, what: string): Buffer => {
    const path = str(v, `${name}: truth.${what}`);
    return readFileSync(isAbsolute(path) ? path : join(world.store, path));
  };
  return new Map([
    ['raster', read(frames['raster'], 'frames.raster')], ['traced', read(frames['traced'], 'frames.traced')], ['failing', read(truth['failing'], 'failing')],
    ...regions.map((region): [string, Buffer] => [region, read(masks[region], `masks.${region}`)]),
  ]);
}
export interface Compared { raster: Image; traced: Image; mask: Image; region: string }
export function comparedFrames(world: World, row: JsonObject, region: string): Compared {
  const drawn = drawnFiles(world, row, [region]);
  const compared = { raster: decodePng(drawn.get('raster')!), traced: decodePng(drawn.get('traced')!), mask: decodePng(drawn.get(region)!), region };
  for (const image of [compared.raster, compared.traced, compared.mask]) expect([image.width, image.height], `${String(row['fixture'])}: each frame and mask is 512 by 512`).toEqual([512, 512]);
  return compared;
}
function maskedPixels({ mask, region }: Compared): number[] {
  const pixels = Array.from({ length: mask.width * mask.height }, (_, k) => k).filter((k) => mask.rgba[k * 4]! >= 128);
  expect(pixels.length, `the ${region} mask holds pixels`).toBeGreaterThan(0);
  return pixels;
}

const D65 = [0.95047, 1, 1.08883] as const;
const decoded = (byte: number): number => { const s = byte / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
const labCurve = (t: number): number => (t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116);
function labAt(image: Image, k: number): Rgb {
  const [r, g, b] = [0, 1, 2].map((c) => decoded(image.rgba[k * 4 + c]!)) as Rgb;
  const x = labCurve((0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / D65[0]);
  const y = labCurve((0.2126729 * r + 0.7151522 * g + 0.072175 * b) / D65[1]);
  const z = labCurve((0.0193339 * r + 0.119192 * g + 0.9503041 * b) / D65[2]);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
export interface DeltaPool { mean: number; fraction: number }
export function deltaPool(frames: Compared): DeltaPool {
  const pairs = maskedPixels(frames).map((k) => [labAt(frames.traced, k), labAt(frames.raster, k)]);
  const r = spawnSync(DEEP_ORACLE, ['delta-e2000'], { cwd: REPO, input: JSON.stringify({ pairs }), encoding: 'utf8', maxBuffer: 2 ** 28 });
  expect(r.status, `deep-oracle delta-e2000: ${(r.stderr ?? '').slice(-600)}`).toBe(0);
  const values = arr((JSON.parse(r.stdout) as JsonObject)['values'], 'deep-oracle delta-e2000: values').map((v) => num(v, 'a ΔE2000'));
  expect(values.length, 'one ΔE2000 a pixel').toBe(pairs.length);
  return { mean: values.reduce((sum, v) => sum + v, 0) / values.length, fraction: values.filter((v) => v < DELTA_LIMIT).length / values.length };
}

const TAPS = Array.from({ length: 11 }, (_, i) => Math.exp(-((i - 5) ** 2) / (2 * 1.5 ** 2)));
const TAP_SUM = TAPS.reduce((a, b) => a + b, 0);
function windowed(plane: Float64Array, width: number, height: number): Float64Array {
  const across = (from: Float64Array, dx: number, dy: number): Float64Array => {
    const to = new Float64Array(from.length);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      let sum = 0;
      for (let i = 0; i < 11; i++) {
        const [sx, sy] = [Math.min(Math.max(x + (i - 5) * dx, 0), width - 1), Math.min(Math.max(y + (i - 5) * dy, 0), height - 1)];
        sum += TAPS[i]! * from[sy * width + sx]!;
      }
      to[y * width + x] = sum / TAP_SUM;
    }
    return to;
  };
  return across(across(plane, 1, 0), 0, 1);
}
function encodedLuma(image: Image): Float64Array {
  return Float64Array.from({ length: image.width * image.height }, (_, k) => (0.2126 * image.rgba[k * 4]! + 0.7152 * image.rgba[k * 4 + 1]! + 0.0722 * image.rgba[k * 4 + 2]!) / 255);
}
export interface SsimPools { band: number; frame: number }
export function ssimPools(frames: Compared): SsimPools {
  const { width, height } = frames.raster;
  const [a, b] = [encodedLuma(frames.traced), encodedLuma(frames.raster)];
  const product = (p: Float64Array, q: Float64Array): Float64Array => windowed(p.map((v, k) => v * q[k]!), width, height);
  const [ma, mb, aa, bb, ab] = [windowed(a, width, height), windowed(b, width, height), product(a, a), product(b, b), product(a, b)];
  const map = ma.map((x, k) => {
    const y = mb[k]!;
    return ((2 * x * y + 0.01 ** 2) * (2 * (ab[k]! - x * y) + 0.03 ** 2)) / ((x * x + y * y + 0.01 ** 2) * (aa[k]! - x * x + bb[k]! - y * y + 0.03 ** 2));
  });
  const band = maskedPixels(frames);
  return { band: band.reduce((sum, k) => sum + map[k]!, 0) / band.length, frame: map.reduce((sum, v) => sum + v, 0) / map.length };
}

const LOBE_FIELDS = ['base_color', 'metallic', 'roughness', 'specular_level', 'specular_color', 'ior', 'coat', 'coat_roughness', 'sheen', 'iridescence'];
const color = (v: JsonValue | undefined, what: string, otherwise: Rgb): Rgb => (v === undefined ? otherwise : rgb(arr(v, what).slice(0, 3), what));
const number = (v: JsonValue | undefined, what: string, otherwise: number): number => (v === undefined ? otherwise : num(v, what));
export function sphereMaterial(doc: JsonObject): JsonObject {
  const spheres = itemsOf(doc).filter((item) => kindOf(item) === 'ball@1');
  expect(spheres.length, `${String(doc['id'])} holds one sphere`).toBe(1);
  return obj(obj(doc['items'], 'items')[String(spheres[0]!['material'])], `${String(doc['id'])}: the sphere's material`);
}
export function lobesOf(material: JsonObject): Lobes {
  const p = paramsOf(material);
  expect(Object.keys(p).filter((field) => !LOBE_FIELDS.includes(field)), 'material fields the quadrature has no lobe for').toEqual([]);
  const [sheen, film] = [isObject(p['sheen']) ? p['sheen'] : {}, isObject(p['iridescence']) ? p['iridescence'] : {}];
  const baseColor = color(p['base_color'], 'base_color', [0.8, 0.8, 0.8]);
  return {
    baseColor, metallic: number(p['metallic'], 'metallic', 0), roughness: number(p['roughness'], 'roughness', 0.5),
    specularLevel: number(p['specular_level'], 'specular_level', 0.5), specularColor: color(p['specular_color'], 'specular_color', [1, 1, 1]), ior: number(p['ior'], 'ior', 1.5),
    coat: number(p['coat'], 'coat', 0), coatRoughness: number(p['coat_roughness'], 'coat_roughness', 0.03),
    sheen: { weight: number(sheen['weight'], 'sheen.weight', 0), color: sheen['color'] === 'base' ? baseColor : color(sheen['color'], 'sheen.color', baseColor), roughness: number(sheen['roughness'], 'sheen.roughness', 0.5) },
    iridescence: { weight: number(film['weight'], 'iridescence.weight', 0), ior: number(film['ior'], 'iridescence.ior', 1.3), thickness: number(film['thickness'], 'iridescence.thickness', 400) },
  };
}
export function atRoughness(lobes: Lobes, lobe: Lobe, roughness: number): Lobes {
  if (lobe === 'coat') return { ...lobes, coatRoughness: roughness };
  if (lobe === 'sheen') return { ...lobes, sheen: { ...lobes.sheen, roughness } };
  return { ...lobes, roughness };
}

export interface TestAdapter { [key: string]: JsonValue; name: string; features: string[] }
export function thisAdapter(world: World): TestAdapter {
  shippedSuite();
  buildOnce();
  const r = spawnSync(DEEP_GPU, ['run'], { cwd: REPO, input: `${JSON.stringify({ out: sub(world.dir, 'adapter'), calls: [{ call: 'adapter' }] })}\n`, encoding: 'utf8', env: cleanEnv() });
  expect(r.status, `deep-gpu run answers the adapter call: ${tilde((r.stderr ?? '').slice(-600))}`).toBe(0);
  const reply = obj(arr(obj(JSON.parse(r.stdout) as JsonValue, 'deep-gpu run')['replies'], 'deep-gpu run: replies')[0], 'the adapter reply');
  const adapter = obj(reply['adapter'], 'the adapter reply: adapter');
  return { ...adapter, name: str(adapter['name'], 'the adapter: name'), features: arr(reply['granted'], 'the adapter reply: granted').map(String), ray_class: reply['ray_class'] ?? null };
}
export const adapterFile = (world: World, name: string, adapter: TestAdapter): string => writeJson(world.dir, name, { adapters: [adapter] });
