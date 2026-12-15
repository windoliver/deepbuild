import { spawnSync, type SpawnSyncReturns } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, onTestFinished } from 'vitest';
import { REPO, arr, blocked, isObject, list, obj, rowOf, show, type JsonObject, type JsonValue } from '../458/suite/helpers.ts';

export { REPO, arr, blocked, isObject, obj, rowOf, show, type JsonObject, type JsonValue };

const HERE = dirname(fileURLToPath(import.meta.url));
const SUITE = join(REPO, 'scripts', 'parity-suite.mjs');
const STUB = join(HERE, 'fixtures', 'stub-renderer.mjs');

export const TIMEOUT = 3_600_000;

export const AC = {
  2: 'AC2 #459.1ebe9402',
  4: 'AC4 #459.0b42435a',
  5: 'AC5 #459.fe53bb18',
  7: 'AC7 #459.c07210fc',
  13: 'AC13 #459.d3e9d2f0',
  14: 'AC14 #459.39a66bf6',
  15: 'AC15 #459.0d5d1595',
  16: 'AC16 #459.3ee74a7a',
} as const;

export const SEVEN = ['white-room', 'metal-rough-grid', 'textured-maps', 'cutout-shadow', 'emissive-blocker', 'instanced-override', 'large-scene'].map((slug) => `parity/oracle/${slug}`);
export const FORMULAS = ['exposure', 'agx', 'ltc-edge', 'cascade', 'lod-error', 'cubicspline', 'atmosphere', 'neutral'] as const;

export const commitNumber = (n: number): string => createHash('sha1').update(`#459 fixtures commit ${n}`).digest('hex');
export const NOW = '2026-12-11T09:00:00Z';

const ran = (r: SpawnSyncReturns<string>): string =>
  `exit ${r.status}${r.signal ? ` (${r.signal})` : ''}${r.error ? ` (${r.error.message})` : ''}\nstdout: ${(r.stdout ?? '').slice(-3000)}\nstderr: ${(r.stderr ?? '').slice(-3000)}`;

export function lastLineOf(r: SpawnSyncReturns<string>, what: string): JsonObject {
  let parsed: JsonValue | undefined;
  try {
    parsed = JSON.parse((r.stdout ?? '').trim().split('\n').at(-1) ?? '') as JsonValue;
  } catch {
    parsed = undefined;
  }
  expect(isObject(parsed), `${what} prints one JSON object as its last line; ${ran(r)}`).toBe(true);
  return parsed as JsonObject;
}

export function shippedSuite(): JsonObject {
  return list();
}
export function shippedFixture(name: string): JsonObject {
  const found = arr(shippedSuite()['fixtures'], 'the shipped suite\'s fixtures').find((f) => isObject(f) && f['name'] === name);
  return obj(found, `the shipped suite's fixture ${name}`);
}
export function shippedLane(lane: 'quick' | 'oracle'): JsonObject {
  return obj(obj(shippedSuite()['lanes'], 'the shipped suite\'s lanes')[lane], `the shipped suite's lanes.${lane}`);
}
export function documentOf(fixture: JsonObject): JsonObject {
  const path = String(fixture['document']);
  const absolute = isAbsolute(path) ? path : join(REPO, path);
  expect(existsSync(absolute), `the document ${path} of ${String(fixture['name'])} is in the checkout`).toBe(true);
  return JSON.parse(readFileSync(absolute, 'utf8')) as JsonObject;
}
export function itemsOf(document: JsonObject): JsonObject[] {
  const items = document['items'];
  return (Array.isArray(items) ? items : Object.values(obj(items, 'the document\'s items'))).map((item) => obj(item, 'an item'));
}

export interface World { dir: string; suite: string; store: string; home: string }
export function world(): World {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-459-fixtures-')));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  const w: World = { dir, suite: join(dir, 'suite.json'), store: join(dir, 'store'), home: join(dir, 'home') };
  for (const folder of [w.store, w.home, join(dir, 'runners'), join(dir, 'documents')]) mkdirSync(folder, { recursive: true });
  return w;
}

export function childEnv(w: World): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env, HOME: w.home, PATH: `/opt/homebrew/opt/rustup/bin:${process.env['PATH'] ?? '/usr/bin:/bin'}` };
  for (const key of Object.keys(env)) if (key.startsWith('GIT_')) delete env[key];
  return env;
}

export interface Stub {
  tool: string;
  version?: string;
  runner_version?: string;
  falloff?: 'inverse-square' | 'inverse-distance';
  spot?: 'sphere' | 'cone';
  spot_translation?: 'converted' | 'unconverted';
  area?: 'power' | 'radiance';
  radiance_size?: [number, number];
  copies_ours?: boolean;
}
export const OURS: Stub = { tool: 'ours', version: '0', runner_version: '0' };
export const FAITHFUL = (tool: string): Stub => ({ tool, version: '1.0', runner_version: '1.0' });

function stubConfig(w: World, name: string, stub: Stub): string {
  const config = join(w.dir, 'runners', `${name}.json`);
  writeFileSync(config, JSON.stringify({ version: '1.0', runner_version: '1.0', ...stub }));
  return config;
}
export function stubRunner(w: World, name: string, stub: Stub): string {
  const runner = join(w.dir, 'runners', name);
  writeFileSync(runner, `#!/bin/sh\nexec '${process.execPath}' '${STUB}' '${stubConfig(w, name, stub)}' "$@"\n`);
  chmodSync(runner, 0o755);
  return runner;
}

export interface OracleTool { name: string; kind: 'outside' | 'reference'; stub: Stub }
export function writeOracleSuite(w: World, fixtures: JsonObject[], tools: OracleTool[]): void {
  const oracle = {
    runner: shippedLane('oracle')['runner'],
    ours: [process.execPath, STUB, stubConfig(w, 'ours', OURS)],
    tools: Object.fromEntries(tools.map((t) => [t.name, { runner: stubRunner(w, t.name, t.stub), kind: t.kind }])),
  };
  writeFileSync(w.suite, JSON.stringify({ lanes: { oracle }, fixtures, waivers: [], expected_failures: [] }, null, 2));
}

export function runLane(w: World, lane: 'quick' | 'oracle', commit: string, planted?: string): JsonObject {
  expect(existsSync(SUITE), 'scripts/parity-suite.mjs is in the checkout').toBe(true);
  const r = spawnSync(process.execPath, [SUITE, 'run', lane, '--suite', w.suite, '--store', w.store, '--commit', commit, '--now', NOW, ...(planted ? ['--planted', planted] : [])], {
    cwd: REPO, env: childEnv(w), encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: TIMEOUT,
  });
  const record = lastLineOf(r, `parity-suite.mjs run ${lane}${planted ? ` --planted ${planted}` : ''}`);
  arr(record['rows'], `the ${lane} lane's record's rows (${show(record, 600)})`);
  return record;
}
export function releaseReport(w: World, commit: string): JsonObject {
  const r = spawnSync(process.execPath, [SUITE, 'report', '--suite', w.suite, '--store', w.store, '--commit', commit, '--now', NOW], { cwd: REPO, env: childEnv(w), encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: TIMEOUT });
  return lastLineOf(r, 'parity-suite.mjs report');
}

let deepShowBuilt: string | null = null;
export function buildDeepShow(): void {
  if (deepShowBuilt === null) {
    const r = spawnSync(join(REPO, 'scripts', 'lease'), ['cargo', 'build', '--locked', '-p', 'deep-show'], {
      cwd: REPO,
      env: { ...process.env, PATH: `/opt/homebrew/opt/rustup/bin:${process.env['PATH'] ?? '/usr/bin:/bin'}`, DEEP_LEASE_WAIT: '60' },
      encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: TIMEOUT,
    });
    deepShowBuilt = r.status === 0 ? '' : `cargo build --locked -p deep-show under scripts/lease: ${ran(r)}`;
  }
  if (deepShowBuilt) blocked(deepShowBuilt);
}

export const oracleOf = (row: JsonObject): JsonObject => obj(row['oracle'], `the oracle field of ${String(row['fixture'])}'s row (${show(row, 800)})`);
export const toolOf = (row: JsonObject, tool: string): JsonObject => obj(obj(oracleOf(row)['tools'], 'oracle.tools')[tool], `oracle.tools.${tool} of ${String(row['fixture'])} (${show(oracleOf(row), 800)})`);
export function probeOf(side: JsonObject, name: string, what: string): JsonObject {
  const found = arr(side['probes'], `${what}'s probes`).find((p) => isObject(p) && p['name'] === name);
  return obj(found, `${what}'s probe ${name} (${show(side['probes'], 800)})`);
}
export function within(actual: JsonValue | undefined, expected: number, relative: number, what: string): void {
  expect(typeof actual, `${what} is a number, got ${show(actual)}`).toBe('number');
  expect(Math.abs((actual as number) - expected) / expected, `${what} reads ${String(actual)}, ${expected} within ${relative * 100}%`).toBeLessThanOrEqual(relative);
}

const RESOLUTION = [9, 9];
const CENTRE = [4, 4];
const AT_1M = [0, 0, 0];
const AT_2M = [0, -1, 0];
const floorItems = (): Record<string, JsonObject> => ({
  white: { id: 'white', kind: 'material@1', params: { base_color: [1, 1, 1, 1], roughness: 1, metallic: 0 } },
  'probe-floor': { id: 'probe-floor', kind: 'mark.box@1', params: { size: [20, 0.01, 20] }, at: { pos: AT_1M, rot: [0, 0, 0] }, material: 'white' },
});
const DOWN = [-90, 0, 0];

function lightDocument(w: World, slug: string, lights: Record<string, JsonObject>): string {
  const path = join(w.dir, 'documents', `${slug}.json`);
  writeFileSync(path, JSON.stringify({ format: 1, id: `${slug}-459`, profile: 'scene', items: { ...floorItems(), ...lights } }, null, 2));
  return path;
}
const lightFixture = (slug: string, document: string, tools: string[], probes: JsonObject[], twin: JsonObject): JsonObject => ({
  name: `parity/oracle/${slug}`, lanes: ['oracle'], backends: [], owner: 'you', document, tools,
  settings: { samples: 16, resolution: RESOLUTION }, comparisons: [], probes, allow: [], twins: [twin],
});

export function pointSunFixture(w: World, tools: string[]): JsonObject {
  const document = lightDocument(w, 'light-point-sun', {
    bulb: { id: 'bulb', kind: 'light.point@1', params: { power: 12.566, range: 20 }, at: { pos: [0, 1, 0], rot: [0, 0, 0] } },
    'sky-sun': { id: 'sky-sun', kind: 'light.sun@1', params: { illuminance: 100 }, at: { pos: [0, 10, 0], rot: DOWN } },
  });
  const sunOff = { '/items/sky-sun/params/illuminance': 0 };
  const bulbOff = { '/items/bulb/params/power': 0 };
  return lightFixture('light-point-sun', document, tools, [
    { name: 'point-1m', light: 'bulb', distance: 1, set: { ...sunOff, '/items/probe-floor/at/pos': AT_1M }, pixel: CENTRE, expected: 1, within: 0.01 },
    { name: 'point-2m', light: 'bulb', distance: 2, set: { ...sunOff, '/items/probe-floor/at/pos': AT_2M }, pixel: CENTRE, expected: 0.25, within: 0.01 },
    { name: 'sun-1m', light: 'sky-sun', distance: 1, set: { ...bulbOff, '/items/probe-floor/at/pos': AT_1M }, pixel: CENTRE, expected: 100, within: 0.01 },
    { name: 'sun-2m', light: 'sky-sun', distance: 2, set: { ...bulbOff, '/items/probe-floor/at/pos': AT_2M }, pixel: CENTRE, expected: 100, within: 0.01 },
  ], { name: 'bulb-power-doubled', path: '/items/bulb/params/power', value: 25.132 });
}

export function spotFixture(w: World, tools: string[]): JsonObject {
  const document = lightDocument(w, 'light-spot', {
    downlight: { id: 'downlight', kind: 'light.spot@1', params: { power: 12.566, inner: 30, outer: 30, range: 20 }, at: { pos: [0, 1, 0], rot: DOWN } },
  });
  return lightFixture('light-spot', document, tools, [
    { name: 'spot-1m', light: 'downlight', distance: 1, set: { '/items/probe-floor/at/pos': AT_1M }, pixel: CENTRE, expected: 1, within: 0.01 },
    { name: 'spot-2m', light: 'downlight', distance: 2, set: { '/items/probe-floor/at/pos': AT_2M }, pixel: CENTRE, expected: 0.25, within: 0.01 },
  ], { name: 'downlight-power-doubled', path: '/items/downlight/params/power', value: 25.132 });
}

export function rectFixture(w: World, tools: string[]): JsonObject {
  const document = lightDocument(w, 'light-rect', {
    panel: { id: 'panel', kind: 'light.area@1', params: { power: 800, shape: 'rect', size: [0.5, 0.5], range: 20 }, at: { pos: [0, 1, 0], rot: DOWN } },
  });
  return lightFixture('light-rect', document, tools, [
    { name: 'rect-0.5-1m', light: 'panel', distance: 1, set: { '/items/panel/params/size': [0.5, 0.5] }, pixel: CENTRE, expected: 235.1, within: 0.02 },
    { name: 'rect-1-1m', light: 'panel', distance: 1, set: { '/items/panel/params/size': [1, 1] }, pixel: CENTRE, expected: 191.6, within: 0.02 },
  ], { name: 'panel-power-doubled', path: '/items/panel/params/power', value: 1600 });
}

export const allLightFixtures = (w: World, tools: string[]): JsonObject[] => [pointSunFixture(w, tools), spotFixture(w, tools), rectFixture(w, tools)];

export interface ShippedProbe { name: string; expected: number; within: number; distance: number }
export function expectShippedLightFixture(name: string, kind: string, params: Record<string, JsonValue>, probes: ShippedProbe[]): void {
  const fixture = shippedFixture(name);
  expect(fixture['lanes'], `${name} runs in the oracle lane`).toEqual(['oracle']);
  const items = itemsOf(documentOf(fixture));
  const holds = (actual: JsonValue | undefined, value: JsonValue): boolean =>
    typeof value === 'number' && typeof actual === 'number' ? Math.abs(actual - value) <= 1e-3 * Math.abs(value) : JSON.stringify(actual) === JSON.stringify(value);
  const light = items.find((item) => item['kind'] === kind && Object.entries(params).every(([key, value]) => holds(obj(item['params'], 'params')[key], value)));
  expect(light, `${name}'s document holds a ${kind} with ${show(params as JsonValue)} (items: ${show(items as JsonValue, 1200)})`).toBeDefined();
  for (const want of probes) {
    const probe = probeOf(fixture, want.name, name);
    expect({ expected: probe['expected'], within: probe['within'], distance: probe['distance'] }, `${name}'s probe ${want.name}`).toEqual({ expected: want.expected, within: want.within, distance: want.distance });
    expect(items.some((item) => item['id'] === probe['light']), `${name}'s probe ${want.name} names a light of its document (${show(probe['light'])})`).toBe(true);
  }
  expect(arr(fixture['twins'], `${name}'s twins`).length, `${name} has a planted twin`).toBeGreaterThan(0);
}

export function readingFindings(record: JsonObject, fixture: string, unproved: string): string[] {
  const row = rowOf(record, fixture);
  const findings: string[] = [];
  if (row['verdict'] !== 'INCONCLUSIVE') findings.push(`${fixture} reads ${String(row['verdict'])}, where its tool has not reproduced ${unproved}`);
  if (row['reading'] !== true) findings.push(`${fixture} is not reported as a reading (reading: ${show(row['reading'])})`);
  const reason = String(row['reason'] ?? '');
  if (!reason.startsWith('reading')) findings.push(`${fixture}'s reason "${reason}" doesn't begin with reading`);
  if (!reason.includes(unproved)) findings.push(`${fixture}'s reason "${reason}" doesn't name ${unproved}`);
  return findings;
}
