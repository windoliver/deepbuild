import { spawnSync, type SpawnSyncReturns } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, onTestFinished } from 'vitest';
import {
  LANE_RUNNER, REPO, TOOL, arr, at, fixtureName, isObject, lightFixtures, obj, oursPlan, rowOf, show, toolPlan, type JsonObject, type JsonValue,
} from '../459/helpers.ts';

export { REPO, TOOL, arr, at, failsNaming, fixtureName, isObject, list, none, obj, rowOf, show } from '../459/helpers.ts';
export type { JsonObject, JsonValue } from '../459/helpers.ts';

export const AC = {
  1: 'AC1 #460.03768d76',
  2: 'AC2 #460.36cd1fe1',
  3: 'AC3 #460.3601ec2d',
  4: 'AC4 #460.fe21987e',
  5: 'AC5 #460.18317793',
  9: 'AC9 #460.0c979c83',
  10: 'AC10 #460.31094da6',
} as const;

export const TIMEOUT = 3_600_000;
const HERE = dirname(fileURLToPath(import.meta.url));
const RUNNER = join(HERE, 'fixtures', 'perceptual-runner.mjs');
export const MODEL = join(HERE, 'fixtures', 'model.mjs');
const DELEGATE = join(REPO, 'tests', 'acceptance', '459', 'fixtures', 'stub-runner.mjs');
const SUITE_SCRIPT = join(REPO, 'scripts', 'parity-suite.mjs');
const FLIP_COMMIT = '330a18fa7a487c3de9b86abb960309fdf9e646b6';
const FLIP_IMAGES = ['reference.png', 'test.png'].map((file) => `https://raw.githubusercontent.com/NVlabs/flip/${FLIP_COMMIT}/images/${file}`);
export const GUARDS = ['flip', 'structure', 'color', 'crushed_blacks', 'silhouette_iou', 'ceiling'];
export const PASSES = ['base_color', 'normal', 'depth', 'direct', 'shadow'];

export type Rgb = [number, number, number];
export type Box = [number, number, number, number];
export interface Picture {
  black?: boolean;
  background?: { from: Rgb; to: Rgb; item?: string };
  subject?: { item: string; box: Box; colors: [Rgb, Rgb]; cell: number };
  patches?: { box: Box; color: Rgb }[];
  passes?: Record<string, number>;
  variants?: Record<string, Picture>;
}
export interface PerceptualSpec {
  slug: string;
  doc?: JsonObject;
  settings?: JsonObject;
  perceptual: JsonObject;
  comparisons?: JsonObject[];
  twins?: JsonObject[];
}
export interface PerceptualWorld { dir: string; suite: string; store: string; runners: string; docs: string }
export interface Options { lights?: boolean; lane?: JsonObject; repo?: boolean }

export const PAINT: Rgb = [0.2, 0.5, 0.8];
export const ORANGE: Rgb = [1.6, 0.25, 0.08];
export const BLUE: Rgb = [0.08, 0.3, 1.6];
export const SIZE = 64;
export const SUBJECT_BOX: Box = [16, 16, 48, 48];
export const studioPicture = (extra: Picture = {}): Picture => ({ subject: { item: 'subject', box: SUBJECT_BOX, colors: [ORANGE, BLUE], cell: 8 }, ...extra });

const canonical = (v: JsonValue): JsonValue =>
  Array.isArray(v) ? v.map(canonical) : isObject(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canonical(v[k] as JsonValue)])) : v;
export const fixtureHash = (document: JsonValue, settings: JsonValue): string =>
  createHash('sha256').update(JSON.stringify(canonical({ document, settings }))).digest('hex');

const item = (id: string, order: string, kind: string, params: JsonObject, extra: JsonObject = {}): JsonObject => ({ id, name: id, order, layer: 'main', kind, params, ...extra });
export function studioDoc(id: string, paint: number[] = [...PAINT, 1]): JsonObject {
  const items = [
    item('cam', 'a000', 'camera@1', { projection: 'perspective', position: [0, 1.2, 3], target: [0, 0.6, 0], fov: 40, near: 0.1, far: 100 }),
    item('room-paint', 'a001', 'material@1', { base_color: [0.5, 0.5, 0.5, 1], metallic: 0, roughness: 1 }),
    item('subject-paint', 'a002', 'material@1', { base_color: paint, metallic: 0, roughness: 0.5 }),
    item('room', 'a003', 'mark.box@1', { size: [4, 3, 4] }, { at: { pos: [0, 1.5, 0] }, material: 'room-paint' }),
    item('subject', 'a004', 'mark.box@1', { size: [1, 1, 1] }, { at: { pos: [0, 0.5, 0] }, material: 'subject-paint' }),
    item('lamp', 'a005', 'light.point@1', { power: 400, range: 20 }, { at: { pos: [0, 2.5, 0] } }),
  ];
  return { format: 1, id, profile: 'scene', size: [SIZE, SIZE], camera: 'cam', items: Object.fromEntries(items.map((each) => [String(each['id']), each])) };
}
export const SETTINGS = { samples: 16, resolution: [SIZE, SIZE] };
export const comparisonsInOrder = (order: string[] = PASSES): JsonObject[] => order.map((pass) => ({ name: pass, pass, max: 0.01 }));

export function perceptualRow(w: PerceptualWorld, spec: PerceptualSpec): JsonObject {
  const document = join(w.docs, `${spec.slug}.json`);
  writeFileSync(document, JSON.stringify(spec.doc ?? studioDoc(spec.slug), null, 2));
  return {
    name: fixtureName(spec.slug), lanes: ['oracle'], backends: [], owner: 'you', document, tools: [TOOL],
    settings: spec.settings ?? SETTINGS, comparisons: spec.comparisons ?? comparisonsInOrder(), probes: [], allow: [],
    perceptual: spec.perceptual, twins: spec.twins ?? [],
  };
}
function lightRows(w: PerceptualWorld): JsonObject[] {
  return lightFixtures().map((spec) => {
    const document = join(w.docs, `${spec.slug}.json`);
    writeFileSync(document, JSON.stringify(spec.doc, null, 2));
    return {
      name: fixtureName(spec.slug), lanes: ['oracle'], backends: [], owner: 'you', document, tools: [TOOL],
      settings: spec.settings ?? {}, comparisons: [], probes: spec.probes ?? [], allow: [], twins: spec.twins ?? [],
    } as unknown as JsonObject;
  });
}

function installRunner(w: PerceptualWorld, side: string, plan: JsonObject): void {
  const path = join(w.runners, `${side}.mjs`);
  writeFileSync(path, `#!${process.execPath}\n${readFileSync(RUNNER, 'utf8')}`);
  chmodSync(path, 0o755);
  writeFileSync(join(w.runners, `${side}.plan.json`), JSON.stringify(plan));
}

export function perceptualWorld(options: Options = {}): PerceptualWorld {
  expect(existsSync(join(REPO, 'scripts', 'oracle-lane.mjs')), 'scripts/oracle-lane.mjs is missing: the checkout has no oracle lane').toBe(true);
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-460-perceptual-')));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  const home = options.repo ? join(dir, 'repo') : dir;
  const w: PerceptualWorld = { dir, suite: join(home, 'suite.json'), store: join(dir, 'store'), runners: join(dir, 'runners'), docs: join(home, 'docs') };
  for (const sub of [home, w.store, w.runners, w.docs]) mkdirSync(sub, { recursive: true });
  return w;
}

export function writeWorld(w: PerceptualWorld, rows: JsonObject[], pictures: { ours: Record<string, Picture>; tool: Record<string, Picture> }, options: Options = {}): void {
  installRunner(w, 'ours', { ...(oursPlan() as unknown as JsonObject), delegate: DELEGATE, pictures: pictures.ours as unknown as JsonValue });
  installRunner(w, TOOL, { ...(toolPlan() as unknown as JsonObject), delegate: DELEGATE, pictures: pictures.tool as unknown as JsonValue });
  const oracle = {
    runner: LANE_RUNNER, ours: [process.execPath, join(w.runners, 'ours.mjs')],
    tools: { [TOOL]: { runner: join(w.runners, `${TOOL}.mjs`), kind: 'outside' } }, ...(options.lane ?? {}),
  };
  const fixtures = [...(options.lights === false ? [] : lightRows(w)), ...rows];
  writeFileSync(w.suite, `${JSON.stringify({ lanes: { oracle }, fixtures, waivers: [], expected_failures: [] }, null, 2)}\n`);
}

export function requestsLogged(w: PerceptualWorld, side: string): JsonObject[] {
  const log = join(w.runners, `${side}.plan.json.log`);
  return existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line) as JsonObject) : [];
}

const ran = (r: SpawnSyncReturns<string>): string => `exit ${r.status}${r.error ? ` (${r.error.message})` : ''}\nstdout: ${(r.stdout ?? '').slice(-2500)}\nstderr: ${(r.stderr ?? '').slice(-2500)}`;
export function suiteCommand(args: string[]): SpawnSyncReturns<string> {
  return spawnSync(process.execPath, [SUITE_SCRIPT, ...args], { cwd: REPO, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: 3_000_000 });
}
export function lastJson(r: SpawnSyncReturns<string>, what: string): JsonObject {
  let parsed: JsonValue | undefined;
  try {
    parsed = JSON.parse((r.stdout ?? '').trim().split('\n').at(-1) ?? '') as JsonValue;
  } catch {
    parsed = undefined;
  }
  expect(isObject(parsed), `${what} prints one JSON object as its last line; ${ran(r)}`).toBe(true);
  return parsed as JsonObject;
}

export interface Moment { commit: string; now: string }
export const where = (w: PerceptualWorld, moment: Moment): string[] => ['--suite', w.suite, '--store', w.store, '--commit', moment.commit, '--now', moment.now];
export function runOracleLane(w: PerceptualWorld, extra: { planted?: string; base?: string; moment?: Moment } = {}): JsonObject {
  const moment = extra.moment ?? at();
  const args = ['run', 'oracle', ...where(w, moment), ...(extra.planted ? ['--planted', extra.planted] : []), ...(extra.base ? ['--base', extra.base] : [])];
  const record = lastJson(suiteCommand(args), `parity-suite.mjs ${args.slice(0, 2).join(' ')}${extra.planted ? ` --planted ${extra.planted}` : ''}`);
  arr(record['rows'], "the oracle lane's record's rows");
  return record;
}

export function toolResult(record: JsonObject, name: string): JsonObject {
  const oracle = obj(rowOf(record, name)['oracle'], `${name}'s oracle field`);
  return obj(obj(oracle['tools'], `${name}'s oracle.tools`)[TOOL], `${name}'s oracle.tools.${TOOL}`);
}
export function softTool(record: JsonObject, name: string): JsonObject {
  const rows = Array.isArray(record['rows']) ? record['rows'] : [];
  const row = rows.find((r) => isObject(r) && r['fixture'] === name);
  const tools = isObject(row) && isObject(row['oracle']) && isObject(row['oracle']['tools']) ? row['oracle']['tools'] : {};
  return isObject(tools[TOOL]) ? tools[TOOL] : {};
}
export function twinOf(record: JsonObject, fixture: string, name: string): JsonObject {
  const twins = arr(rowOf(record, fixture)['twins'], `${fixture}'s twins`);
  return obj(twins.find((t) => isObject(t) && t['name'] === name), `the ${name} twin of ${fixture} (${show(twins, 900)})`);
}
export const perceptualOf =(tool: JsonObject, what: string): JsonObject => obj(tool['perceptual'], `${what}'s perceptual result (${show(tool, 900)})`);
export const asksOf = (record: JsonObject): JsonObject[] => (Array.isArray(record['asks']) ? record['asks'] : []).filter(isObject);
export const reasonOf = (value: JsonObject): string => String(value['reason'] ?? '');

let built = false;
export function perceptualOracleBuilt(): void {
  if (built) return;
  expect(existsSync(join(REPO, 'crates', 'deep-oracle', 'Cargo.toml')), 'crates/deep-oracle is missing: the checkout has no perceptual oracle').toBe(true);
  const cargo = spawnSync(join(REPO, 'scripts', 'lease'), ['cargo', 'build', '--locked', '-p', 'deep-show', '-p', 'deep-oracle'], { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (cargo.status !== 0) expect.fail(`BLOCKED: cargo build --locked -p deep-show -p deep-oracle under scripts/lease exited ${cargo.status}: ${(cargo.stderr ?? '').slice(-2000)}`);
  const fetched = spawnSync(process.execPath, [join(REPO, 'scripts', 'fetch-lock.mjs'), 'fetch', ...FLIP_IMAGES], { cwd: REPO, encoding: 'utf8', env: { ...process.env, DEEP_FETCH_NETWORK: '1' } });
  if (fetched.status !== 0) expect.fail(`BLOCKED: FLIP's reference and test images at ${FLIP_COMMIT} aren't in the fetch cache: ${ran(fetched)}`);
  built = true;
}
export const deepOracle = (): string => join(resolve(REPO, process.env['CARGO_TARGET_DIR'] ?? 'target'), 'debug', 'deep-oracle');

export function flipMap(reference: string, test: string, dir: string): { width: number; height: number; values: Float32Array } {
  const map = join(dir, `flip-${createHash('sha1').update(`${reference}|${test}`).digest('hex')}.f32`);
  const r = spawnSync(deepOracle(), ['flip', reference, test, '--map', map], { cwd: REPO, encoding: 'utf8' });
  const said = lastJson(r, 'deep-oracle flip');
  const bytes = readFileSync(map);
  const values = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4);
  return { width: Number(said['width']), height: Number(said['height']), values };
}

export function storeFile(w: PerceptualWorld, path: JsonValue | undefined): string {
  const named = String(path ?? '');
  return isAbsolute(named) ? named : join(w.store, named);
}
export const isPng = (path: string): boolean => existsSync(path) && readFileSync(path).subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));

export function suiteRowsOnDisk(w: PerceptualWorld): JsonObject[] {
  return arr((JSON.parse(readFileSync(w.suite, 'utf8')) as JsonObject)['fixtures'], 'the suite file\'s fixtures').filter(isObject);
}
