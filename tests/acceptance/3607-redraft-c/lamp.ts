import { expect } from 'vitest';
import type { Program } from '../190/helpers.ts';
import { entry, index, type Circuit, type Fix } from '../3604/circuits.ts';
import { INTERFACE, circuitLib, itemParams, type Link } from '../3604/helpers.ts';
import { circuitProgram } from '../3604/programs.ts';
import {
  arr, binOf, isObject, obj, putEvidence, runShow, scenario, show, str, type JsonObject, type JsonValue,
} from '../535/helpers.ts';

export const AC5 = 'AC5 #3607.811d1cd9';
export const PACK = { id: 'deepbuild/circuit', version: '2.1.0', dir: 'packs/circuit-2.1.0' } as const;
export const PACK_AT = `${PACK.id}@${PACK.version}`;
export const KIND = 'circuit.diagram@1';
export const LOGIC = 'power';
export const INSTANCE = 'diagram';
export const RATE = 100;
export const ON_STEP = 20;
export const OPEN_STEP = 10;
export const CLOSED_STEP = 40;
const FLICKS = 705_600_000;
export const stepAt = (k: number): number => (k * FLICKS) / RATE;
export const docId = (n: number): string => `01JB3607C${String(n).padStart(17, '0')}`;

export const LAMP_CIRCUIT: Circuit = {
  nodes: ['neutral', 'live', 'lamp_in'],
  parts: [
    { id: 'mains', kind: 'source_ac', from: 'live', to: 'neutral', v_rms: 230, f: 50 },
    { id: 'sw', kind: 'switch', from: 'live', to: 'lamp_in', closed_by: 'sw' },
    { id: 'lamp', kind: 'load', from: 'lamp_in', to: 'neutral', p_rated: 60, v_rated: 230 },
  ],
};
export const LAMP: Fix = {
  item: LOGIC, circuit: LAMP_CIRCUIT, rate: RATE, inputs: ['sw'], steps: 100,
  track: [entry('sw', 0, RATE, 0, 1), entry('sw', ON_STEP, RATE, 1, 2)],
};
export const VALUES: Record<string, string> = { mains: 'p', sw: 'v', lamp: 'i_rms' };
export const valueLabel = (part: string): string => `${INSTANCE}.value.${index(LAMP_CIRCUIT, part)}`;

export interface Lamp { program: Program; ref: Link; evidence: (folder: string) => string }
export function lampProgram(): Lamp {
  const L = circuitLib();
  const program = circuitProgram(LAMP, INTERFACE);
  const library = Buffer.from(L.assets[L.ref.asset]!, 'base64');
  return {
    program, ref: L.ref,
    evidence: (folder) => { putEvidence(folder, program.bytes); putEvidence(folder, library); return folder; },
  };
}

const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Test fixture made by the #3607 acceptance tests.' };

export function lampFilm(id: string, lamp: Lamp, brokenOut?: JsonObject): JsonObject {
  const items: JsonObject[] = [
    { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [480, 270, 0], view_width: 960 } },
    {
      id: INSTANCE, kind: KIND, name: 'The lamp circuit drawn', order: 'b0',
      params: { circuit: LOGIC, at: [40, 40], size: [880, 460], draws: { lamp: 'lamp' }, values: { ...VALUES } },
      ...(brokenOut ? { broken_out: [str(brokenOut['id'], 'the broken-out item\'s id')] } : {}),
    },
    { id: LOGIC, kind: 'logic@1', name: 'The lamp circuit', order: 'c0', params: { ...itemParams(lamp.program, LAMP), links: [lamp.ref as unknown as JsonObject] } },
    ...(brokenOut ? [brokenOut] : []),
  ];
  return {
    format: 1, id, profile: 'film', title: 'A lamp behind a switch',
    description: 'A 60 W lamp behind a switch on the 230 V mains, its diagram drawn from the circuit the logic item solves, each value beside a part read from the solve.',
    size: [960, 540], seed: 3607, camera: 'cam', transport: { span: '1s', frame_rate: [60, 1] },
    packs: [PACK_AT], requires: { modules: { graph: '^1', input: '^1', logic: '^1' } },
    controls: { sw: { kind: 'slider', class: 'document', label: 'Switch', role: 'slider', range: [0, 1], default: 0, increment: 1 } },
    items: Object.fromEntries(items.map((i) => [String(i['id']), i])),
    assets: { circuit_program: { sha256: lamp.program.sha, license: LICENSE } },
  };
}

export function withoutLayer(derived: JsonObject, text?: JsonValue): JsonObject {
  const { layer: _layer, ...item } = derived;
  return text === undefined ? item : { ...item, params: { ...obj(item['params'], `${String(item['id'])}.params`), text } };
}

export function runInstalled(folder: string, docs: string[], calls: JsonObject[], what: string): JsonObject[] {
  const sc: JsonObject = { ...scenario(folder, docs, [{ call: 'packs' }, ...calls], { rect: [0, 0, 960, 540] }), packs: [{ id: PACK.id, dir: PACK.dir }] };
  const [packs, ...replies] = runShow(binOf(), sc, what);
  const row = arr(packs!['packs'], `${what}: the packs reply`).filter(isObject).find((r) => r['pack'] === PACK.id && String(r['version']) === PACK.version);
  expect(row?.['state'], `${what}: ${PACK_AT} installs from ${PACK.dir}: ${show(packs, 2500)}`).toBe('installed');
  return replies;
}

export const evalTexts = (id: string, k: number): JsonObject => ({ call: 'eval', doc: id, t: stepAt(k), texts: true, track: LAMP.track as unknown as JsonValue });

export function derivedOf(reply: JsonObject, what: string): Record<string, JsonObject> {
  const rows = arr(reply['expansions'], `${what}: expansions`).filter(isObject).filter((e) => e['instance'] === INSTANCE);
  expect(rows.length, `${what}: one expansion of ${INSTANCE}: ${show(reply['expansions'] ?? reply, 2000)}`).toBe(1);
  expect([rows[0]!['kind'], rows[0]!['pack']], `${what}: ${INSTANCE} expands as ${KIND} from ${PACK_AT}`).toEqual([KIND, PACK_AT]);
  const derived = obj(rows[0]!['derived'], `${what}: ${INSTANCE}'s derived items`);
  return Object.fromEntries(Object.entries(derived).map(([id, item]) => [id, obj(item, `${what}: derived ${id}`)]));
}

export const plain = (t: string): string => t.replace(/[\s  ]+/g, ' ').trim();
export function textsAt(reply: JsonObject, k: number): JsonObject {
  expect(reply['outcome'], `the frame at step ${k} is evaluated: ${show(reply, 1500)}`).toBe('evaluated');
  return obj(reply['texts'], `the texts drawn at step ${k}`);
}
export const drawnText = (texts: JsonObject, id: string, k: number): string => plain(str(texts[id], `the text ${id} draws at step ${k}`));

export interface Reading { value: number; half: number }
export function readingIn(text: string, unit: string): Reading | null {
  const m = new RegExp(`^([-−]?)(\\d[\\d,]*)(?:\\.(\\d+))? ${unit}$`).exec(text);
  if (!m) return null;
  const value = Number(`${m[2]!.replace(/,/g, '')}.${m[3] ?? '0'}`);
  return { value: m[1] ? -value : value, half: 0.5 * 10 ** -(m[3]?.length ?? 0) };
}
export const reads = (r: Reading | null, want: number): boolean => r !== null && Math.abs(r.value - want) <= r.half;
