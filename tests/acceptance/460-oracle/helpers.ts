import { spawnSync, type SpawnSyncReturns } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, onTestFinished } from 'vitest';
import { REPO, isObject, obj, runLane, show, type JsonObject, type JsonValue, type Lane, type World } from '../458/suite/helpers.ts';

export { REPO, arr, failsNaming, isObject, none, obj, rowOf, show } from '../458/suite/helpers.ts';
export type { JsonObject, JsonValue } from '../458/suite/helpers.ts';

for (const key of Object.keys(process.env)) if (key.startsWith('GIT_')) delete process.env[key];

export const AC = {
  6: 'AC6 #460.02f741eb',
  7: 'AC7 #460.1bb70b65',
  8: 'AC8 #460.6de900ca',
  16: 'AC16 #460.1773cdfa',
  17: 'AC17 #460.0c21f35b',
} as const;
export const TIMEOUT = 3_600_000;
export const TOOL = 'outside-1';
export const FLIP_COMMIT = '330a18fa7a487c3de9b86abb960309fdf9e646b6';
export const FLIP_TEST_MEAN = 0.159691;
export const GUARDS = ['flip', 'structure', 'color', 'crushed_blacks', 'silhouette_iou', 'ceiling'];
export const SETTINGS: JsonObject = { samples: 64, resolution: [512, 512] };

const HERE = dirname(fileURLToPath(import.meta.url));
const STUB_RENDERER = join(HERE, 'fixtures', 'stub-renderer.mjs');
const STUB_MODEL = join(HERE, 'fixtures', 'stub-model.mjs');

export const sha256 = (bytes: string | Buffer): string => createHash('sha256').update(bytes).digest('hex');
export const canonical = (v: JsonValue): JsonValue =>
  Array.isArray(v) ? v.map(canonical) : isObject(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canonical(v[k]!)])) : v;
export const fixtureHash = (document: JsonObject, settings: JsonObject): string => sha256(JSON.stringify(canonical({ document, settings })));
export const fixtureName = (slug: string): string => `parity/oracle/${slug}.scene`;

export function lastJson(r: SpawnSyncReturns<string>, what: string): JsonObject {
  let parsed: JsonValue | undefined;
  try {
    parsed = JSON.parse((r.stdout ?? '').trim().split('\n').at(-1) ?? '') as JsonValue;
  } catch {
    parsed = undefined;
  }
  expect(isObject(parsed), `${what} prints one JSON object as its last stdout line; exit ${r.status}${r.error ? ` (${r.error.message})` : ''}\nstdout: ${(r.stdout ?? '').slice(-1500)}\nstderr: ${(r.stderr ?? '').slice(-2500)}`).toBe(true);
  return parsed as JsonObject;
}

const targetDebug = (): string => resolve(REPO, process.env['CARGO_TARGET_DIR'] ?? 'target', 'debug');
const built = new Set<string>();
function leaseBuild(args: string[]): void {
  const key = args.join(' ');
  if (built.has(key)) return;
  const r = spawnSync(join(REPO, 'scripts', 'lease'), ['cargo', 'build', '--locked', ...args], {
    cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' },
  });
  if (r.status !== 0) expect.fail(`BLOCKED: scripts/lease cargo build --locked ${key} exited ${r.status}: ${(r.stderr ?? '').slice(-3000)}`);
  built.add(key);
}
export function deepOracle(): string {
  expect(existsSync(join(REPO, 'crates', 'deep-oracle', 'Cargo.toml')), 'crates/deep-oracle is missing: the checkout has no perceptual oracle crate').toBe(true);
  leaseBuild(['-p', 'deep-oracle']);
  return join(targetDebug(), 'deep-oracle');
}
export function deepShow(): void {
  leaseBuild(['-p', 'deep-show']);
}
export function deepGpu(): string {
  leaseBuild(['--bin', 'deep-gpu']);
  return join(targetDebug(), 'deep-gpu');
}

const FLIP_IMAGES: Record<string, string> = {
  'reference.png': '2ef97595be5d17ea33bddb272afcf67b76842d91c625611c249e455072d4d653',
  'test.png': '554504b6c0183d66fb931a5f61b204ed805dfa81d3d5f28921cfcf38514243a3',
};
export function flipImages(): { reference: string; test: string } {
  const urls = Object.keys(FLIP_IMAGES).map((name) => `https://raw.githubusercontent.com/NVlabs/flip/${FLIP_COMMIT}/images/${name}`);
  const r = spawnSync(process.execPath, [join(REPO, 'scripts', 'fetch-lock.mjs'), 'fetch', ...urls], { cwd: REPO, encoding: 'utf8' });
  if (r.status !== 0) expect.fail(`BLOCKED: FLIP's images at ${FLIP_COMMIT} aren't in the fetch cache at their pins; warm it with DEEP_FETCH_NETWORK=1 node scripts/fetch-lock.mjs fetch ${urls.join(' ')}\n${r.stdout}${r.stderr}`);
  const cached = (name: string): string => join(homedir(), '.deepbuild', 'fetched', 'flip', FLIP_COMMIT, 'images', name);
  for (const [name, pin] of Object.entries(FLIP_IMAGES)) expect(sha256(readFileSync(cached(name))), `the cached ${name} is FLIP's at ${FLIP_COMMIT}`).toBe(pin);
  return { reference: cached('reference.png'), test: cached('test.png') };
}

const SHARMA = {
  url: 'https://raw.githubusercontent.com/Ogeon/palette/71011dee471c8fd3ffdb5169de1fc88c882dc0ed/integration_tests/tests/convert/data_ciede_2000.csv',
  path: 'palette/71011dee471c8fd3ffdb5169de1fc88c882dc0ed/integration_tests/tests/convert/data_ciede_2000.csv',
  sha256: '2ae10bfe48f570d4c7a5c99e9b145c189cc2f94a9e47a7eefa58be26466af8a5',
  size: 1879,
};
export type Lab = [number, number, number];
export interface PublishedPair { first: Lab; second: Lab; delta_e: number }
export async function sharmaPairs(): Promise<PublishedPair[]> {
  const file = join(homedir(), '.deepbuild', 'fetched', SHARMA.path);
  let bytes = existsSync(file) ? readFileSync(file) : null;
  if (!bytes || sha256(bytes) !== SHARMA.sha256) {
    if (process.env['DEEP_FETCH_NETWORK'] !== '1') expect.fail(`BLOCKED: Sharma's CIEDE2000 test pairs aren't cached at ~/.deepbuild/fetched/${SHARMA.path} at their pin; run once with DEEP_FETCH_NETWORK=1`);
    bytes = Buffer.from(await (await fetch(SHARMA.url)).arrayBuffer());
    expect({ size: bytes.length, sha256: sha256(bytes) }, `${SHARMA.url} at its pin`).toEqual({ size: SHARMA.size, sha256: SHARMA.sha256 });
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, bytes);
  }
  const [header, ...lines] = bytes.toString('utf8').split('\n').filter((line) => line.trim());
  const columns = header!.split(',').map((c) => c.trim());
  const pairs = lines.map((line) => {
    const cells = line.split(',').map(Number);
    const at = (name: string): number => cells[columns.indexOf(name)]!;
    return { first: [at('lab1_l'), at('lab1_a'), at('lab1_b')] as Lab, second: [at('lab2_l'), at('lab2_a'), at('lab2_b')] as Lab, delta_e: at('delta_e') };
  });
  expect(pairs.length, 'Sharma\'s data holds 34 pairs').toBe(34);
  return pairs;
}

export function requireMac(): void {
  expect(process.platform, 'INCONCLUSIVE: the GPU goldens draw on macOS\'s Metal device; this is not a pass').toBe('darwin');
}

export interface Look { gain?: number; subject_gain?: number; shadow?: number; drops_shadow?: boolean; evaluated?: string }
export interface RendererPlan { tool: { name: string; version: string }; runner: { version: string }; default?: Look; fixtures?: Record<string, Look> }
export const rendererPlan = (name: string, runner: string, fixtures: Record<string, Look> = {}): RendererPlan => ({ tool: { name, version: '1.0' }, runner: { version: runner }, fixtures });
export interface ModelPlan { says: Record<string, string>; observations: JsonObject[] }

export interface FixtureSpec {
  slug: string;
  lanes: Lane[];
  doc: JsonObject;
  settings?: JsonObject;
  tools?: string[];
  comparisons?: JsonObject[];
  perceptual?: JsonObject;
  probes?: JsonObject[];
  twins?: JsonObject[];
}
export interface PerceptualWorld extends World { runners: string; docs: string }

const item = (id: string, order: string, kind: string, params: JsonObject, extra: JsonObject = {}): JsonObject => ({ id, name: id, order, layer: 'main', kind, params, ...extra });
const camera = (): JsonObject => item('cam', 'a000', 'camera@1', { projection: 'perspective', position: [0, 1.5, 4], target: [0, 1, 0], fov: 40, near: 0.1, far: 100 });
const paint = (id: string, order: string, color: number[]): JsonObject => item(id, order, 'material@1', { base_color: [...color, 1], metallic: 0, roughness: 1 });
const scene = (id: string, size: number, items: JsonObject[]): JsonObject => ({ format: 1, id, profile: 'scene', size: [size, size], camera: 'cam', items: Object.fromEntries(items.map((each) => [String(each['id']), each])) });

export function studio(id: string, wall: number): JsonObject {
  return scene(id, 512, [
    camera(),
    paint('wall-paint', 'a001', [wall, wall, wall]),
    paint('subject-paint', 'a002', [0, 1, 0]),
    item('walls', 'a003', 'mark.box@1', { size: [4, 3, 4] }, { at: { pos: [0, 1.5, 0] }, material: 'wall-paint' }),
    item('subject', 'a004', 'mark.box@1', { size: [1, 1, 1] }, { at: { pos: [0, 0.5, 0] }, material: 'subject-paint' }),
    item('sun', 'a005', 'light.sun@1', { illuminance: 100 }, { at: { pos: [0, 10, 0] } }),
  ]);
}
export function lightFixture(): FixtureSpec {
  return {
    slug: 'light-sun', lanes: ['oracle'], tools: [TOOL], settings: { samples: 4, resolution: [4, 4] },
    doc: scene('light-sun', 4, [
      camera(),
      paint('floor-paint', 'a001', [1, 1, 1]),
      item('floor', 'a002', 'mark.box@1', { size: [10, 0.2, 10] }, { at: { pos: [0, -0.1, 0] }, material: 'floor-paint' }),
      item('sun', 'a003', 'light.sun@1', { illuminance: 100 }, { at: { pos: [0, 10, 0] } }),
    ]),
    probes: [{ name: 'sun-1m', light: 'sun', distance: 1, set: {}, pixel: [1, 1], expected: 100, within: 0.01 }],
    twins: [{ name: 'sun-doubled', path: '/items/sun/params/illuminance', value: 200 }],
  };
}

function lay(w: PerceptualWorld, name: string, source: string): string {
  const file = join(w.runners, `${name}.mjs`);
  writeFileSync(file, `#!${process.execPath}\n${readFileSync(source, 'utf8')}`);
  chmodSync(file, 0o755);
  return file;
}
export function setPlan(w: PerceptualWorld, name: string, plan: RendererPlan | ModelPlan): void {
  writeFileSync(join(w.runners, `${name}.plan.json`), JSON.stringify(plan));
}
function suiteRow(w: PerceptualWorld, spec: FixtureSpec): JsonObject {
  const document = join(w.docs, `${spec.slug}.json`);
  writeFileSync(document, JSON.stringify(spec.doc, null, 2));
  return {
    name: fixtureName(spec.slug), lanes: spec.lanes, backends: [], owner: 'you', document,
    ...(spec.tools ? { tools: spec.tools } : {}),
    settings: spec.settings ?? SETTINGS,
    comparisons: spec.comparisons ?? [],
    ...(spec.perceptual ? { perceptual: spec.perceptual } : {}),
    ...(spec.probes ? { probes: spec.probes } : {}),
    allow: [], twins: spec.twins ?? [],
  };
}
function world(lanes: (w: PerceptualWorld, runner: (name: string) => string[]) => JsonObject, specs: FixtureSpec[], plans: Record<string, RendererPlan>, model?: ModelPlan): PerceptualWorld {
  expect(existsSync(join(REPO, 'scripts', 'oracle-lane.mjs')), 'scripts/oracle-lane.mjs is missing').toBe(true);
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-460-oracle-')));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  const w: PerceptualWorld = { dir, suite: join(dir, 'suite.json'), store: join(dir, 'store'), runners: join(dir, 'runners'), docs: join(dir, 'docs') };
  for (const sub of [w.store, w.runners, w.docs]) mkdirSync(sub);
  for (const [name, plan] of Object.entries(plans)) {
    lay(w, name, STUB_RENDERER);
    setPlan(w, name, plan);
  }
  if (model) {
    lay(w, 'model', STUB_MODEL);
    setPlan(w, 'model', model);
  }
  const runner = (name: string): string[] => [process.execPath, join(w.runners, `${name}.mjs`)];
  writeFileSync(w.suite, JSON.stringify({ lanes: lanes(w, runner), fixtures: specs.map((spec) => suiteRow(w, spec)), waivers: [], expected_failures: [] }, null, 2));
  return w;
}
export function oracleWorld(specs: FixtureSpec[], plans: Record<string, RendererPlan>, model: ModelPlan): PerceptualWorld {
  return world((w, runner) => ({
    oracle: { runner: ['node', 'scripts/oracle-lane.mjs'], ours: runner('ours'), tools: { [TOOL]: { runner: join(w.runners, `${TOOL}.mjs`), kind: 'outside' } }, review: runner('model') },
  }), specs, plans, model);
}
export function crossWorld(specs: FixtureSpec[], plans: Record<string, RendererPlan>): PerceptualWorld {
  return world((_w, runner) => ({ cross: { runner: ['node', 'scripts/oracle-lane.mjs', 'cross'], ours: runner('ours'), there: runner('there') } }), specs, plans);
}

let n = 0;
export function at(planted?: string): { commit: string; now: string; planted?: string } {
  n += 1;
  return { commit: createHash('sha1').update(`#460 oracle commit ${process.pid} ${n}`).digest('hex'), now: new Date(Date.parse('2026-12-01T09:00:00Z') + n * 3_600_000).toISOString(), ...(planted ? { planted } : {}) };
}
export const runOn = (w: PerceptualWorld, lane: Lane, planted?: string): JsonObject => runLane(w, lane, at(planted));

export function field(value: JsonValue | undefined, ...path: string[]): JsonValue | undefined {
  let here = value;
  for (const key of path) here = isObject(here) ? here[key] : undefined;
  return here;
}
export function rowIn(record: JsonObject, fixture: string): JsonObject | undefined {
  const rows = Array.isArray(record['rows']) ? record['rows'] : [];
  return rows.find((r) => isObject(r) && r['fixture'] === fixture) as JsonObject | undefined;
}
export const perceptualOf = (holder: JsonObject, what: string): JsonObject => obj(holder['perceptual'], `${what}'s perceptual result (${show(holder, 600)})`);
