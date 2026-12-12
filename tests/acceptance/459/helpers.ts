import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, onTestFinished } from 'vitest';
import { REPO, arr, isObject, obj, report, rowOf, runLane, show, type JsonObject, type JsonValue, type World } from '../458/suite/helpers.ts';

export { REPO, arr, entryOf, failed, failsNaming, isObject, list, none, obj, promote, rowOf, show, TIMEOUT } from '../458/suite/helpers.ts';
export type { JsonObject, JsonValue } from '../458/suite/helpers.ts';

function dropGitEnvironment(): void {
  for (const key of Object.keys(process.env)) if (key.startsWith('GIT_')) delete process.env[key];
}
dropGitEnvironment();

export const AC = {
  1: 'AC1 #459.e12e962c',
  3: 'AC3 #459.06685e86',
  6: 'AC6 #459.5e5f8154',
  8: 'AC8 #459.3531c6c0',
  9: 'AC9 #459.6914c989',
  10: 'AC10 #459.cf02fed8',
  11: 'AC11 #459.94728e5c',
  12: 'AC12 #459.766e1bc9',
  17: 'AC17 #459.4f0d9bc6',
} as const;

const HERE = dirname(fileURLToPath(import.meta.url));
const STUB = join(HERE, 'fixtures', 'stub-runner.mjs');
export const LANE_RUNNER = ['node', 'scripts/oracle-lane.mjs'];
export const TOOL = 'outside-1';
export const sha = (text: string): string => createHash('sha256').update(text).digest('hex');
export const OUR_AGX = sha('our agx');

export interface Doc { format: number; id: string; profile: string; size: number[]; camera: string; items: Record<string, JsonObject> }
export interface Probe { name: string; light: string; distance: number; set: JsonObject; pixel: number[]; expected: number; within: number }
export interface Comparison { name: string; pass: string; item?: string; max: number }
export interface Spec {
  slug: string;
  doc: Doc;
  tools?: string[];
  settings?: JsonObject;
  comparisons?: Comparison[];
  probes?: Probe[];
  allow?: { item: string; field: string }[];
  twins?: { name: string; path: string; value: JsonValue }[];
}
export interface Fault {
  missing?: string;
  startup_file?: string;
  addons?: string[];
  color_config?: string;
  render_color_config?: string;
  effective?: JsonObject;
  time_limit?: number;
  completed?: number;
  realtime?: null | { effective?: JsonObject; add?: JsonObject };
  add?: JsonObject;
  scale?: JsonObject;
  view_transform?: { name: string; digest: string };
  inexact?: { item: string; field: string; used: string; touches: string }[];
  drop?: { item: string; field: string }[];
  traceback?: boolean;
  stale?: boolean;
}
export interface Plan { tool: { name: string; version: string }; runner: { version: string }; default?: Fault; fixtures?: Record<string, Fault> }
export interface OracleWorld extends World { runners: string; docs: string }

export const fixtureName = (slug: string): string => `parity/oracle/${slug}`;
export const toolPlan = (version = '1.0', runner = '1.0', faults: Partial<Plan> = {}): Plan => ({ tool: { name: 'stub outside renderer', version }, runner: { version: runner }, ...faults });
export const oursPlan = (fixtures: Record<string, Fault> = {}): Plan => ({ tool: { name: 'ours', version: '0' }, runner: { version: '0' }, default: { realtime: null, view_transform: { name: 'agx', digest: OUR_AGX } }, fixtures });

const runnerPath = (w: OracleWorld, side: string): string => join(w.runners, `${side}.mjs`);
export function setPlan(w: OracleWorld, side: string, plan: Plan): void {
  writeFileSync(join(w.runners, `${side}.plan.json`), JSON.stringify(plan));
}
export function installRunner(w: OracleWorld, side: string): void {
  writeFileSync(runnerPath(w, side), `#!${process.execPath}\n${readFileSync(STUB, 'utf8')}`);
  chmodSync(runnerPath(w, side), 0o755);
}
export function removeRunner(w: OracleWorld, side: string): void {
  rmSync(runnerPath(w, side));
}
export function modesAsked(w: OracleWorld, side: string): string[] {
  const log = join(w.runners, `${side}.plan.json.log`);
  return existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter(Boolean).map((line) => String((JSON.parse(line) as JsonObject)['mode'])) : [];
}

function suiteRow(w: OracleWorld, spec: Spec, tools: string[]): Record<string, unknown> {
  const document = join(w.docs, `${spec.slug}.json`);
  writeFileSync(document, JSON.stringify(spec.doc, null, 2));
  return {
    name: fixtureName(spec.slug), lanes: ['oracle'], backends: [], owner: 'you', document,
    tools: spec.tools ?? tools,
    settings: spec.settings ?? { samples: 64, resolution: [4, 2], bounces: 4 },
    comparisons: spec.comparisons ?? [], probes: spec.probes ?? [], allow: spec.allow ?? [], twins: spec.twins ?? [],
  };
}
export function writeSuite(w: OracleWorld, specs: Spec[], tools: string[], waivers: JsonObject[] = []): void {
  const fixtures = specs.map((spec) => suiteRow(w, spec, tools));
  const oracle = { runner: LANE_RUNNER, ours: [process.execPath, runnerPath(w, 'ours')], tools: Object.fromEntries(tools.map((tool) => [tool, { runner: runnerPath(w, tool), kind: 'outside' }])) };
  writeFileSync(w.suite, JSON.stringify({ lanes: { oracle }, fixtures, waivers, expected_failures: [] }, null, 2));
}

export function oracleWorld(specs: Spec[], plans: Record<string, Plan>): OracleWorld {
  expect(existsSync(join(REPO, 'scripts', 'oracle-lane.mjs')), 'scripts/oracle-lane.mjs is missing: the checkout has no oracle lane').toBe(true);
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-459-oracle-')));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  const w: OracleWorld = { dir, suite: join(dir, 'suite.json'), store: join(dir, 'store'), runners: join(dir, 'runners'), docs: join(dir, 'docs') };
  for (const sub of [w.store, w.runners, w.docs]) mkdirSync(sub);
  installRunner(w, 'ours');
  setPlan(w, 'ours', oursPlan());
  for (const [tool, plan] of Object.entries(plans)) {
    installRunner(w, tool);
    setPlan(w, tool, plan);
  }
  writeSuite(w, specs, Object.keys(plans));
  return w;
}

const item = (id: string, order: string, kind: string, params: JsonObject, extra: JsonObject = {}): JsonObject => ({ id, name: id, order, layer: 'main', kind, params, ...extra });
function scene(id: string, items: JsonObject[]): Doc {
  return { format: 1, id, profile: 'scene', size: [4, 2], camera: 'cam', items: Object.fromEntries(items.map((each) => [String(each['id']), each])) };
}
const camera = (): JsonObject => item('cam', 'a000', 'camera@1', { projection: 'perspective', position: [0, 1.5, 4], target: [0, 1, 0], fov: 40, near: 0.1, far: 100 });
const paint = (id: string, order: string, color: number[], extra: JsonObject = {}): JsonObject => item(id, order, 'material@1', { base_color: [...color, 1], metallic: 0, roughness: 1, ...extra });

function whiteRoom(gray = 0.4): Doc {
  return scene('white-room', [
    camera(),
    paint('paint', 'a001', [gray, gray, gray]),
    item('room', 'a002', 'mark.box@1', { size: [4, 3, 4] }, { at: { pos: [0, 1.5, 0] }, material: 'paint' }),
    item('lamp', 'a003', 'light.point@1', { power: 400, range: 20 }, { at: { pos: [0, 2.5, 0] } }),
  ]);
}
export function twoBoxes(): Doc {
  return scene('two-boxes', [
    camera(),
    paint('coated', 'a001', [0.8, 0.2, 0.2], { coat: 1 }),
    paint('matte', 'a002', [0.2, 0.2, 0.8]),
    item('left', 'a003', 'mark.box@1', { size: [1, 1, 1] }, { at: { pos: [-1, 0.5, 0] }, material: 'coated' }),
    item('right', 'a004', 'mark.box@1', { size: [1, 1, 1] }, { at: { pos: [1, 0.5, 0] }, material: 'matte' }),
    item('lamp', 'a005', 'light.point@1', { power: 400, range: 20 }, { at: { pos: [0, 2.5, 0] } }),
  ]);
}
export const darkerPaint = (paintId: string) => ({ name: 'darker-paint', path: `/items/${paintId}/params/base_color`, value: [0.05, 0.05, 0.05, 1] });
export const WHITE_ROOM = fixtureName('white-room');
export function room(comparisons: Comparison[] = [{ name: 'walls', pass: 'base_color', max: 0.05 }], gray = 0.4, slug = 'white-room'): Spec {
  return { slug, doc: whiteRoom(gray), comparisons, twins: [darkerPaint('paint')] };
}

const floorScene = (id: string, lights: JsonObject[]): Doc => scene(id, [
  camera(),
  paint('white', 'a001', [1, 1, 1]),
  item('floor', 'a002', 'mark.box@1', { size: [10, 0.2, 10] }, { at: { pos: [0, -0.1, 0] }, material: 'white' }),
  ...lights,
]);
const probe = (name: string, light: string, set: JsonObject, expected: number, within: number): Probe => ({ name, light, distance: 1, set, pixel: [1, 1], expected, within });
export function lightFixtures(): Spec[] {
  const settings = { samples: 4, resolution: [4, 2] };
  return [
    {
      slug: 'light-point-sun', settings,
      doc: floorScene('light-point-sun', [
        item('lamp', 'a003', 'light.point@1', { power: 12.566, range: 100 }, { at: { pos: [0, 1, 0] } }),
        item('sun', 'a004', 'light.sun@1', { illuminance: 100 }, { at: { pos: [0, 10, 0] } }),
      ]),
      probes: [
        probe('point-1m', 'lamp', { '/items/sun/params/illuminance': 0, '/items/lamp/at/pos': [0, 1, 0] }, 1, 0.01),
        probe('sun-1m', 'sun', { '/items/lamp/params/power': 0 }, 100, 0.01),
      ],
      twins: [{ name: 'doubled-point', path: '/items/lamp/params/power', value: 25.132 }],
    },
    {
      slug: 'light-spot', settings,
      doc: floorScene('light-spot', [item('spot', 'a003', 'light.spot@1', { power: 12.566, inner: 30, outer: 30, range: 100 }, { at: { pos: [0, 1, 0] } })]),
      probes: [probe('spot-1m', 'spot', { '/items/spot/at/pos': [0, 1, 0] }, 1, 0.01)],
      twins: [{ name: 'doubled-spot', path: '/items/spot/params/power', value: 25.132 }],
    },
    {
      slug: 'light-rect', settings,
      doc: floorScene('light-rect', [item('rect', 'a003', 'light.area@1', { power: 800, shape: 'rect', size: [0.5, 0.5] }, { at: { pos: [0, 1, 0] } })]),
      probes: [probe('rect-0.5-1m', 'rect', { '/items/rect/params/size': [0.5, 0.5], '/items/rect/at/pos': [0, 1, 0] }, 235.1, 0.02)],
      twins: [{ name: 'doubled-rect', path: '/items/rect/params/power', value: 1600 }],
    },
  ];
}

export function toolOf(row: JsonObject, tool = TOOL): JsonObject {
  const oracle = obj(row['oracle'], `the oracle field of ${String(row['fixture'])}'s row`);
  return obj(obj(oracle['tools'], `${String(row['fixture'])}'s oracle.tools`)[tool], `${String(row['fixture'])}'s oracle.tools.${tool}`);
}
export function comparisonOf(row: JsonObject, name: string, tool = TOOL): JsonObject {
  const found = arr(toolOf(row, tool)['comparisons'], `${String(row['fixture'])}'s ${tool} comparisons`).find((c) => isObject(c) && c['name'] === name);
  return obj(found, `the ${name} comparison of ${String(row['fixture'])} (${show(toolOf(row, tool)['comparisons'], 800)})`);
}
export const reasonOf = (value: JsonObject): string => String(value['reason'] ?? '');
export function toolRow(record: JsonObject, slug: string, tool = TOOL): JsonObject {
  return toolOf(rowOf(record, fixtureName(slug)), tool);
}

let n = 0;
export function at(planted?: string): { commit: string; now: string; planted?: string } {
  n += 1;
  return { commit: createHash('sha1').update(`#459 oracle commit ${process.pid} ${n}`).digest('hex'), now: new Date(Date.parse('2026-03-02T09:00:00Z') + n * 3_600_000).toISOString(), ...(planted ? { planted } : {}) };
}
export function runOracle(w: OracleWorld, planted?: string): JsonObject {
  return runLane(w, 'oracle', at(planted));
}
export function reportOn(w: OracleWorld, record: JsonObject): { status: number | null; report: JsonObject } {
  return report(w, { commit: String(record['commit']), now: at().now });
}

export function buildDeepShow(): void {
  const r = spawnSync(join(REPO, 'scripts', 'lease'), ['cargo', 'build', '--locked', '-p', 'deep-show'], { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (r.status !== 0) expect.fail(`BLOCKED: cargo build --locked -p deep-show under scripts/lease exited ${r.status}: ${(r.stderr ?? '').slice(-2000)}`);
}
