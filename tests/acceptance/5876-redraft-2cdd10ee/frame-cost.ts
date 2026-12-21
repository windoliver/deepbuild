import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { REPO, arr, isObject, obj, runShow, shown, type JsonObject, type JsonValue } from '../433/helpers.ts';
import { inconclusive, lane } from '../1634/helpers.ts';

export const AC = '#5876.2cdd10ee';
export const SLOW = 3_600_000;
export const PLANTED_PASS = 'scene3d.ao';
export const UNTOUCHED = ['tick_a', 'tick_b'] as const;
export const OTHER_TRACK_TWIN = 'frame_cost_other_track';

const DOC = '01JB5876C00000000000000003';
const SESSION = 'sess-alpha';
const COUNTER = '0061736d0100000001050160017e0003030200000504010101010617047f004180080b7f004180100b7f0141000b7f0141000b072f05066d656d6f727902000872656164735f61740300097772697465735f6174030104696e69740000047374657000010a290202000b2400230241016a240223034180082802006a2403418010230236020041881023033602000b0028046e616d65020e020001000473656564010100016b07110202057374657073030770726573736573';
const AO_EIGHT_SAMPLES: JsonObject = { radius: 0.5, strength: 1, samples: 8, resolution: 'full', multi_bounce: true, specular: true };
const LICENSE: JsonObject = { id: 'Apache-2.0', terms: 'Apache License, version 2.0.', shareable: true, credit: 'Made by the #5876 acceptance tests.' };

const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');

function keep(store: string, bytes: Uint8Array | string): string {
  const sha = sha256(bytes);
  mkdirSync(join(store, sha.slice(0, 2)), { recursive: true });
  writeFileSync(join(store, sha.slice(0, 2), sha.slice(2)), bytes);
  return sha;
}

function physicalLook(ao: JsonValue): string {
  const clean = JSON.parse(readFileSync(join(REPO, 'crates', 'deep-canvas-marks', 'looks', 'clean.json'), 'utf8')) as JsonObject;
  const palette = { ...(clean['palette'] as JsonObject), c_floor: '#6b6f76', c_box: '#b08a5a' };
  const roles = { ...(clean['roles'] as JsonObject), floor: 'c_floor', box: 'c_box' };
  return JSON.stringify({
    ...clean, palette, roles, basis: 'physical', tone_map: 'none', exposure: Math.log2(1 / 1.2), finish: [],
    deband: 'none', bloom: 'none', ground_3d: { kind: 'none' }, ao,
  });
}

const box = (id: string, order: string, size: number[], pos: number[], role: string): JsonObject =>
  ({ id, kind: 'mark.box@1', name: id, order, layer: 'main', params: { size, paint: { fill: { role } } }, at: { pos } });
const tick = (id: string, order: string, program: string): JsonObject =>
  ({ id, kind: 'logic@1', name: id, order, layer: 'main', params: { program, step_rate: 60, reads: ['press'], writes: { steps: { type: 'i32' }, presses: { type: 'i32' } } } });

function sceneWithLook(look: string, program: string): JsonObject {
  const items = [
    { id: 'cam', kind: 'camera@1', name: 'cam', order: 'a0', layer: 'main', params: { projection: 'perspective', target: [0, 0.5, 0], orbit: { azimuth: 30, elevation: 25, distance: 9 }, fov: 40, near: 0.1 } },
    box('floor', 'a1', [12, 0.1, 12], [0, -0.05, 0], 'floor'),
    box('box_left', 'a2', [1, 1, 1], [-1.5, 0.5, 0], 'box'),
    box('box_mid', 'a3', [1, 1.6, 1], [0, 0.8, -0.5], 'box'),
    box('box_right', 'a4', [1, 1, 1], [1.5, 0.5, 0.5], 'box'),
    { id: 'sky', kind: 'sky@1', name: 'sky', order: 'z1', layer: 'main', params: { ambient_top: [0.6, 0.6, 0.6], ambient_low: [0.2, 0.2, 0.2] } },
    tick(UNTOUCHED[0], 'b0', program),
    tick(UNTOUCHED[1], 'b1', program),
  ];
  return {
    format: 1, profile: 'scene', seed: 5876, title: 'Frame cost against', description: 'Three boxes under ambient light and two logic counters: a #5876 acceptance fixture.',
    size: [3024, 1964], camera: 'cam', transport: { span: '4s', frame_rate: [60, 1] },
    requires: { modules: { scene3d: '^1', effects: '^1' } },
    look: { asset: 'shaded@1' }, assets: { shaded: { sha256: look, license: LICENSE } },
    controls: { press: { kind: 'press', class: 'document', label: 'Press', role: 'button' } },
    layers: { main: { writer: 'agent-a', title: 'Main', order: 'a0' } },
    items: Object.fromEntries(items.map((i) => [i.id, i])),
  };
}

const presses = (): JsonObject[] => [0.5, 1, 1.5, 2].map((s) => ({ t: Math.round(s * 705_600_000), control: 'press', value: 1, writer: 'you' }));

export interface Fixture { store: string; kept: string[]; withPass: JsonObject; withoutPass: JsonObject }

export function aoFixture(store: string): Fixture {
  const program = keep(store, Buffer.from(COUNTER, 'hex'));
  const shaded = keep(store, physicalLook(AO_EIGHT_SAMPLES));
  const flat = keep(store, physicalLook('none'));
  return { store, kept: [program, shaded, flat], withPass: sceneWithLook(shaded, program), withoutPass: sceneWithLook(flat, program) };
}

export interface FrameCostRead { track: string; revisions: { withPass: number; withoutPass: number }; read: JsonObject }

export function readAgainst(show: string, f: Fixture, against: 'withoutPass' | 'withPass', planted?: string): FrameCostRead {
  const present = (document: JsonObject): JsonObject => ({ call: 'deep_show', session: SESSION, doc: DOC, document, include: ['issues'] });
  const calls: JsonObject[] = [
    present(f.withoutPass),
    present(f.withPass),
    { call: 'track', doc: DOC, load: presses() },
  ];
  const scenario: JsonObject = {
    evidence: f.store,
    sessions: { [SESSION]: { thread: 'thread-alpha', name: 'Claude Code: frame cost', process: { pid: 4100, start: 1_000 } } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 4100, ppid: 1, start: 1_000 }],
    panels: { main: { rect: [0, 0, 1512, 982] } },
    docs: { [DOC]: { panel: 'main' } },
    calls,
    ...(planted ? { planted } : {}),
  };
  const first = runShow(show, scenario);
  const [withoutPass, withPass, track] = first.map((r, i) => obj(r, `reply ${i}`));
  for (const [what, reply] of [['the revision without the pass', withoutPass], ['the revision with the pass', withPass]] as const) {
    expect(reply!['outcome'], `${what} is presented: ${shown(reply)}`).toBe('presented');
  }
  const hash = String(track!['hash']);
  expect(hash, `the track call answers the loaded track's sha256: ${shown(track)}`).toMatch(/^[0-9a-f]{64}$/);
  const revisions = { withPass: Number(withPass!['rev']), withoutPass: Number(withoutPass!['rev']) };
  const query: JsonObject = { call: 'deep_query', session: SESSION, doc: DOC, what: 'frame_cost', of: hash, at: 'step', window: 120, against: revisions[against] };
  const replies = runShow(show, { ...scenario, calls: [...calls, query] });
  return { track: hash, revisions, read: obj(replies[3], 'the frame_cost read') };
}

export function readIsInconclusive(read: JsonObject): string | undefined {
  for (const key of ['status', 'verdict', 'outcome']) if (read[key] === 'INCONCLUSIVE') return shown(read);
  return undefined;
}

export function judgeMachineAfterTheRead(read: JsonObject): void {
  const machine = obj(lane('return b.judgeMachine();'), 'judgeMachine on this machine');
  if (machine['status'] !== 'PASS') inconclusive(`#5876 runs on the reference Mac (issue: Runs on); judgeMachine: ${String(machine['reason'] ?? machine['status'])}; the read: ${shown(read)}`);
  const said = readIsInconclusive(read);
  if (said) inconclusive(`the read itself is INCONCLUSIVE on this reference Mac: ${said}`);
}

export function answeredOnItsMachine(read: JsonObject): void {
  expect(read['code'], `deep_query answers what: frame_cost: ${shown(read)}`).toBeUndefined();
  judgeMachineAfterTheRead(read);
  expect(isObject(read['machine']) || typeof read['machine'] === 'string', `the read names its machine: ${shown(read)}`).toBe(true);
  expect(read['profile'], `the read names its build profile: ${shown(read)}`).toBeTruthy();
}

export interface AgainstRow { id: string; before: number; after: number; outside: boolean }

export function againstRows(read: JsonObject): AgainstRow[] {
  return arr(read['against'], 'the read\'s against').map((v, i) => {
    const r = obj(v, `against[${i}]`);
    expect(typeof r['outside_spread'], `against[${i}].outside_spread is a bool: ${shown(r)}`).toBe('boolean');
    return { id: String(r['id']), before: Number(r['before_ms']), after: Number(r['after_ms']), outside: r['outside_spread'] as boolean };
  });
}

export function rowKinds(read: JsonObject): Map<string, string> {
  return new Map(arr(read['rows'], 'the read\'s rows').map((v, i) => {
    const r = obj(v, `rows[${i}]`);
    return [String(r['id']), String(r['kind'])];
  }));
}

export function shasNamedIn(text: string): string[] {
  return [...new Set(text.match(/\b[0-9a-f]{64}\b/g) ?? [])];
}
