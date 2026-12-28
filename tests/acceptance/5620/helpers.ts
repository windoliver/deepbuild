import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { REPO, arr, isObject, obj, onHost, show, str, type JsonObject, type JsonValue, type Program } from '../190/helpers.ts';
import type { Link } from '../3604/helpers.ts';
import { STATE_AT, WRITES_AT, offsets, programText, stateWrites, type Writes } from '../3604/programs.ts';
import { LAMP, LAMP_DRAWS, RATE, SW_ON, index } from '../3607-redraft-a/circuits.ts';
import { LOGIC, PACK, PACK_AT, PACK_ENTRY, atStep, diagramDoc, plain, valueOf } from '../3607-redraft-a/helpers.ts';
import { assemble } from '../416/interfaces/wat.ts';
import { binOf, presented, putEvidence, runShow, scenario, showCall } from '../535/helpers.ts';

export const AC = { 1: 'AC1 #5620.c43b2324', 2: 'AC2 #5620.6a3d37d9' } as const;

const CIRCUIT = 'circuit@3';
const LAYOUT = 'circuit.state@3';
const REF = 'circuit_ref@3.0.0';
const PACK3 = join(REPO, 'packs', 'circuit-3.0.0', 'pack.json');

export const DOC = (n: number): string => `01JB5620D${String(n).padStart(17, '0')}`;
const VALUES = { mains: 'v', sw: 'v' } as const;
const SOURCE = index(LAMP.circuit, 'mains');
export const SWITCH = index(LAMP.circuit, 'sw');
const SOURCE_LABEL = valueOf(SOURCE);
export const SWITCH_LABEL = valueOf(SWITCH);
export const OPEN = [5, 15] as const;
const CLOSED = [25, 35] as const;
const STEPS = [...OPEN, ...CLOSED];

const at = (o: JsonValue | undefined, key: string): JsonValue | undefined => (isObject(o) ? o[key] : undefined);
const declared = (pack: JsonValue | undefined): JsonValue[] =>
  [at(pack, 'name') ?? null, at(at(at(pack, 'interfaces'), CIRCUIT), 'layout') ?? null, at(at(at(pack, 'libs'), REF), 'implements') ?? null];

export function expectCircuit3OnDisk(): void {
  const m = existsSync(PACK3) ? obj(JSON.parse(readFileSync(PACK3, 'utf8')) as JsonValue, 'packs/circuit-3.0.0/pack.json') : {};
  expect([...declared(m), m['version'] ?? null], `packs/circuit-3.0.0 holds the pack circuit 3.0.0, declaring ${CIRCUIT} with the layout ${LAYOUT} and ${REF} implementing it`)
    .toEqual(['circuit', LAYOUT, [CIRCUIT], '3.0.0']);
}

export function circuit3Ref(): { ref: Link; library: Buffer } {
  const [reply] = onHost([{ call: 'first_party' }]);
  expect(reply!['ok'], `first_party lists the build's first-party packs: ${show(reply)}`).toBe(true);
  const pack = arr(reply!['packs'], 'first_party.packs').find((p) => isObject(at(at(p, 'interfaces'), CIRCUIT)));
  expect([...declared(pack), at(pack, 'origin') ?? null], `deep-logic's first-party packs hold ${CIRCUIT}, its layout ${LAYOUT} and ${REF}`)
    .toEqual(['circuit', LAYOUT, [CIRCUIT], 'first_party']);
  const asset = str(at(at(at(pack, 'libs'), REF), 'asset'), `${REF}.asset`);
  return { ref: { name: REF, asset }, library: Buffer.from(str(obj(reply!['assets'], 'first_party.assets')[asset], `first_party.assets.${asset}`), 'base64') };
}

const state3Writes = (n: number, p: number): Writes => ({ ...stateWrites(n, p), v_re: { type: 'f64', count: 8 * n }, v_im: { type: 'f64', count: 8 * n } });
const LAMP_WRITES = state3Writes(LAMP.circuit.nodes.length, LAMP.circuit.parts.length);
const headCopy = (bytes: number): string => `(memory.copy (i32.const ${WRITES_AT}) (i32.const ${STATE_AT}) (i32.const ${bytes}))`;

export function lampProgram(): Program {
  const t = programText(LAMP, `lib:${CIRCUIT}`);
  const head2 = headCopy(offsets(stateWrites(LAMP.circuit.nodes.length, LAMP.circuit.parts.length)).size);
  expect(t.text.split(head2).length, `#3604's lamp program copies circuit.state@2's head once a step: ${head2}`).toBe(2);
  return assemble(t.name, t.text.replace(head2, headCopy(offsets(LAMP_WRITES).size)), 'program');
}

export function lampDoc(id: string, program: Program, ref: Link): JsonObject {
  const doc = diagramDoc(id, LAMP, program, ref, { draws: LAMP_DRAWS, values: VALUES });
  obj(obj(obj(doc['items'], 'items')[LOGIC], LOGIC)['params'], `${LOGIC}.params`)['writes'] = LAMP_WRITES as unknown as JsonObject;
  return doc;
}

interface Shown { shown: JsonObject; texts: JsonObject[] }
export function showLabels(doc: JsonObject, carried: Buffer[], evidence: string, what: string): Shown {
  const id = str(doc['id'], `${what}: the document's id`);
  for (const bytes of carried) putEvidence(evidence, bytes);
  const evals = STEPS.map((k) => ({ call: 'eval', doc: id, t: atStep(k, RATE), texts: true, track: LAMP.track as unknown as JsonValue }));
  const [packs, shown, ...frames] = runShow(binOf(), { ...scenario(evidence, [id], [{ call: 'packs' }, showCall(id, doc), ...evals]), packs: [PACK_ENTRY] }, what);
  const row = arr(packs!['packs'], `${what}: packs`).filter(isObject).find((r) => r['pack'] === PACK.id && String(r['version']) === PACK.version);
  expect(row?.['state'], `${what}: ${PACK_AT} installs from packs/circuit-2.1.0: ${show(row ?? packs!)}`).toBe('installed');
  presented(shown!, what);
  return {
    shown: shown!,
    texts: frames.map((r, j) => {
      expect(r['outcome'], `${what}: the frame at step ${STEPS[j]} is evaluated: ${show(r)}`).toBe('evaluated');
      return obj(r['texts'], `${what}: the texts drawn at step ${STEPS[j]}`);
    }),
  };
}

const wanted = (label: string, step: number): string => (label === SWITCH_LABEL && step >= SW_ON ? '0 V' : '230 V');
type Reading = [label: string, step: number, text: string];
export function misread(texts: JsonObject[]): Reading[] {
  return [SOURCE_LABEL, SWITCH_LABEL]
    .flatMap((label) => STEPS.map((step, j): Reading => [label, step, plain(str(texts[j]![label], `the text ${label} draws at step ${step}`))]))
    .filter(([label, step, text]) => text !== wanted(label, step));
}

export const reboundAsCurrentTimesResistance = (part: number) => (item: JsonObject): JsonObject => {
  const drivers = obj(item['drivers'], `${String(item['id'])}.drivers, the label's binding in its own JSON`);
  const shown = obj(drivers['shown'], `${String(item['id'])}.drivers.shown`);
  return { ...item, drivers: { ...drivers, shown: { ...shown, expr: 'x * r', vars: { x: `${LOGIC}.i_rms[${part}]`, r: `${LOGIC}.r[${part}]` } } } };
};
