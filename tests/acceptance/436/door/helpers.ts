import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { REPO, brief, isObject, run, type JsonObject, type JsonValue } from '../../1938/helpers.ts';
import { CAMERA, markBox, material, sceneOf } from '../../434/export/helpers.ts';

for (const key of Object.keys(process.env)) if (/^GIT_/.test(key)) delete process.env[key];

export const AC = {
  8: 'AC8 #436.82f06225',
  11: 'AC11 #436.bcd1f969',
  12: 'AC12 #436.1a9a7723',
  22: 'AC22 #436.9c443257',
} as const;
export const TIMEOUT = 3_600_000;
export const ENGINE = 'profile.engine@1';
export const IMPORTERS = ['godot', 'blender', 'unity', 'unreal'] as const;
export type Planted = 'skips_unit_conversion' | 'pivot_at_bounds_centre' | 'receipt_drops_unit';

export function blocked(reason: string): never {
  expect.fail(`BLOCKED: ${reason}; this is not a pass`);
}
export const listOf = (v: JsonValue | undefined): JsonObject[] => (Array.isArray(v) ? v.filter(isObject) : []);
export const objOf = (v: JsonValue | undefined): JsonObject => (isObject(v) ? v : {});

export const DOC = '01JB0436D00000000000000001';
export const ALPHA = { id: 'sess-alpha', thread: 'thread-alpha', name: 'Claude Code: the door', process: { pid: 4100, start: 1_000 } } as const;
const YOU = { pid: 3002, start: 3_000 };
const PROCESSES: JsonObject[] = [
  { pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 },
  { pid: 3002, ppid: 3001, start: 3_000 }, { pid: 4100, ppid: 3001, start: 1_000 },
];
export function scenario(evidence: string, calls: JsonObject[], extra: JsonObject = {}): JsonObject {
  return {
    evidence, sessions: { [ALPHA.id]: { thread: ALPHA.thread, name: ALPHA.name, process: { ...ALPHA.process } } }, processes: PROCESSES,
    panels: { main: { rect: [0, 0, 1920, 1080] } }, docs: { [DOC]: { panel: 'main' } }, ...extra, calls,
  };
}

export interface Profile { name: string; value: JsonObject }
export function shippedProfiles(bin: string, evidence: string): Profile[] {
  const entries: JsonObject[] = [];
  let listed = false;
  let cursor: string | undefined;
  do {
    const [reply] = run(bin, scenario(evidence, [{ call: 'deep_kinds', op: 'list', registry: ENGINE, ...(cursor ? { cursor } : {}) }]));
    const row = listOf(reply!['registries']).find((r) => r['name'] === ENGINE);
    if (row) {
      listed = true;
      entries.push(...listOf(row['entries']));
    }
    cursor = typeof reply!['next'] === 'string' ? reply!['next'] : undefined;
  } while (cursor);
  expect(listed, `deep_kinds lists the registry ${ENGINE}`).toBe(true);
  return entries.map((e) => ({ name: String(e['name']), value: isObject(e['value']) ? e['value'] : e }));
}
export function profileNamed(profiles: Profile[], name: string): Profile {
  const found = profiles.find((p) => p.name === name);
  expect(found, `${ENGINE} ships the profile ${name}; it ships ${profiles.map((p) => p.name).join(', ') || 'none'}`).toBeDefined();
  return found!;
}
export const importsFree = (p: Profile): boolean => objOf(p.value['check'])['free'] === true && objOf(p.value['check'])['decision'] !== true;
export function engineProfiles(bin: string, evidence: string): Profile[] {
  const profiles = shippedProfiles(bin, evidence);
  return IMPORTERS.map((name) => profileNamed(profiles, name));
}

export function exportReply(bin: string, evidence: string, document: JsonObject, out: string, gltf: JsonObject, planted?: Planted): JsonObject {
  const replies = run(bin, scenario(evidence, [
    { call: 'deep show', peer: YOU, doc: DOC, document, include: ['issues'] },
    { call: 'export', doc: DOC, out, video: { codec: 'gltf' }, range: { still: { t: 0 } }, gltf },
  ], planted ? { planted } : {}));
  expect(replies[0]!['outcome'], `${String(document['id'])} is presented for its export: ${brief(replies[0])}`).toBe('presented');
  return replies[1]!;
}
export function receiptOf(reply: JsonObject, what: string): JsonObject {
  expect(reply['outcome'], `${what} is exported: ${brief(reply, 3000)}`).toBe('exported');
  expect(isObject(reply['receipt']), `${what} has a receipt: ${brief(reply, 1500)}`).toBe(true);
  return reply['receipt'] as JsonObject;
}
export const issueText = (reply: JsonObject): string[] => listOf(reply['issues']).map((i) => JSON.stringify(i));

const DOOR = { width: 0.9, height: 2.0, thick: 0.04 } as const;
const SOCKET = { pos: [0.4, 1.0, 0.05], turn: 90 } as const;
export const BOUNDS_CENTRE_OFFSET_M = DOOR.height / 2;
export function doorDoc(): JsonObject {
  return sceneOf('door-436', {
    cam: CAMERA,
    oak: material({ base_color: [0.45, 0.3, 0.18, 1], roughness: 0.7 }),
    door: markBox([DOOR.width, DOOR.height, DOOR.thick], [0, DOOR.height / 2, 0], { material: 'oak' }),
  });
}
const DOOR_EXPECTED: JsonObject = {
  item: 'door', height_m: DOOR.height, front: [0, 0, 1], up: [0, 1, 0], pivot_m: [0, 0, 0],
  sockets: { handle: { pos_m: [...SOCKET.pos], turn_deg: SOCKET.turn, about: 'up' } },
};
export const doorGltf = (dir: string, profiles: Profile[]): JsonObject => ({
  pivot: 'base_center', sockets: { handle: { item: 'door', pos: [...SOCKET.pos], rot: [0, SOCKET.turn, 0] } },
  outputs: Object.fromEntries(profiles.map((p) => [p.name, { profile: p.name, file: join(dir, `door-${p.name}.glb`) }])),
});

export interface Imported { profile: string; verdict: string; reason: string; comparisons: Record<string, JsonObject>; reply: JsonObject }
export function importedThroughLane(dir: string, outputs: { profile: string; file: string }[], comparisons: string[]): Imported[] {
  const shipped = JSON.parse(readFileSync(join(REPO, 'scripts', 'parity-suite.json'), 'utf8')) as JsonObject;
  const lane = objOf(objOf(shipped['lanes'])['import']);
  expect(Array.isArray(lane['runner']), `scripts/parity-suite.json has lanes.import with its runner: ${brief(lane)}`).toBe(true);
  const fixtures = outputs.map((o) => ({
    name: `parity/io/door-436--${o.profile}.scene`, lanes: ['import'], backends: [], owner: 'you', gltf: o.file, profile: o.profile,
    comparisons, expect: DOOR_EXPECTED, twins: [],
  }));
  const suite = join(dir, 'suite.json');
  mkdirSync(dir, { recursive: true });
  writeFileSync(suite, JSON.stringify({ lanes: { import: lane }, fixtures, waivers: [], expected_failures: [] }, null, 2));
  const context = { suite, store: join(dir, 'store'), commit: randomBytes(20).toString('hex'), planted: null, base: null };
  const input = fixtures.map((f) => `${JSON.stringify({ lane: 'import', fixture: f.name, twin: null, ...context })}\n`).join('');
  const runner = (lane['runner'] as JsonValue[]).map(String);
  const r = spawnSync(runner[0] === 'node' ? process.execPath : runner[0]!, runner.slice(1), { cwd: REPO, input, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024 });
  const lines = (r.stdout ?? '').split('\n').filter((line) => line.trim());
  expect(lines.length, `${runner.join(' ')} answers each of the ${fixtures.length} door imports with one line; exit ${String(r.status)}, stderr: ${(r.stderr ?? '').slice(-2000)}`).toBe(fixtures.length);
  return lines.map((line, i) => {
    const reply = JSON.parse(line) as JsonObject;
    const listed = listOf(objOf(reply['oracle'])['comparisons']).length ? listOf(objOf(reply['oracle'])['comparisons']) : listOf(reply['comparisons']);
    return {
      profile: outputs[i]!.profile, verdict: String(reply['verdict']), reason: String(reply['reason'] ?? ''),
      comparisons: Object.fromEntries(listed.map((c) => [String(c['name']), c])), reply,
    };
  });
}
export function stoppedBefore(rows: Imported[]): Imported[] {
  return rows.filter((r) => r.verdict === 'BLOCKED' || r.verdict === 'INCONCLUSIVE');
}
export const measuredOf = (c: JsonObject | undefined): JsonObject => objOf(c?.['measured']);
export const numberAt = (o: JsonObject, key: string): number => (typeof o[key] === 'number' ? (o[key] as number) : Number.NaN);
export const relativeOff = (got: number, want: number): number => Math.abs(got - want) / Math.abs(want);
export const namesNumber = (text: string, wanted: number[]): boolean =>
  (text.match(/-?\d+(?:\.\d+)?(?:e-?\d+)?/gi) ?? []).map(Number).some((n) => wanted.some((w) => relativeOff(n, w) <= 1e-3));
