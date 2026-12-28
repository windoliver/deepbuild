import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect } from 'vitest';
import {
  FLICKS, FUEL_CAP, TIMEOUT, arr, assemble, bakeCall, bakeOf, bins, block, failsNaming, guideText, int, isObject, kindsCall, none, num, obj, onMac,
  prebuild, sha256, show, start, str, type Bake, type JsonObject, type JsonValue, type Program, type ShowPlanted,
} from '../546/helpers.ts';
import { WEB_RUNNER, inChrome } from '../532/helpers.ts';
import { Script, presented, putEvidence, runShow, scenario } from '../549/helpers.ts';

export {
  FLICKS, FUEL_CAP, TIMEOUT, arr, bakeCall, bakeOf, bins, failsNaming, int, isObject, none, num, obj, onMac, prebuild, sha256, show, str,
};
export type { Bake, JsonObject, JsonValue, Program };

export const AC = {
  1: '#275.0dbe179f',
  2: '#275.b8c6836b',
  3: '#275.9aed4c9c',
  4: '#275.e1c78a86',
  5: '#275.134c47a8',
  6: '#275.b6cc38d7',
  7: '#275.1e6a7a8f',
} as const;

export const EXAMPLES = {
  controller: { query: 'arena controller', title: 'Logic: an arena controller over the level\'s static shapes', item: 'controller' },
  stamp: { query: 'paint stamp', title: 'Logic: a paint stamp that claims its cells in rings', item: 'stamp' },
  arena: { query: 'rollback window', title: 'Net: a two-seat arena match at its rollback window', item: 'arena' },
  shots: { query: 'shot spread', title: 'Logic: each shot\'s spread keyed by its seat and number', item: 'shots' },
} as const;
export type ExampleName = keyof typeof EXAMPLES;
export type Planted275 = 'example_controller_climbs_unopened' | 'guide_moves_body_climbs' | 'example_stamp_row_order' | 'example_shots_from_step_seed';
export const FIXTURES = ['arena_controller_course', 'arena_controller_feel', 'paint_stamp_rings', 'arena_match_rounds', 'shot_spread_shots'] as const;
export const DOC_ID = '01JB275D000000000000000001';

export function showRun(calls: JsonObject[], o: { planted?: Planted275 | undefined; gallery?: string } = {}): JsonObject[] {
  const evidence = mkdtempSync(join(tmpdir(), 'deep-275-ev-'));
  try {
    const args = ['run', ...(o.planted ? ['--planted', o.planted] : [])];
    const s = start(bins().show, args, [{ evidence, ...(o.gallery ? { gallery: o.gallery } : {}), calls }]);
    const what = `deep-show ${args.join(' ')}`;
    expect(s.timedOut, `${what} finished within its timeout`).toBe(false);
    expect(s.status, `${what} exits 0; stdout: ${s.stdout.slice(0, 1200)}; stderr: ${s.stderr.slice(-1200)}`).toBe(0);
    expect(s.lines.length, `${what}: one answer line`).toBe(1);
    const out = obj(s.lines[0], `${what}: the answer`);
    expect(out['ok'], `${what} took the scenario: ${show(out)}`).toBe(true);
    const list = arr(out['replies'], `${what}: replies`).map((r, i) => obj(r, `${what}: replies[${i}]`));
    expect(list.length, `${what}: one reply per call`).toBe(calls.length);
    return list;
  } finally {
    rmSync(evidence, { recursive: true, force: true });
  }
}

export function hitsFor(query: string, o: { planted?: Planted275 | undefined; gallery?: string } = {}): JsonObject[] {
  const [found] = showRun([kindsCall('search', { query })], o);
  expect(found!['error'], `deep_kinds search "${query}" answers: ${show(found)}`).toBeUndefined();
  return arr(found!['hits'], `deep_kinds search "${query}": hits (${show(found, 800)})`).filter(isObject);
}
export const titleOf = (hit: JsonObject): string => String(hit['title'] ?? hit['name'] ?? '');

export interface Example { name: ExampleName; hash: string; text: string; document: JsonObject; params: JsonObject; source: string; program: Program }
export function exampleOf(name: ExampleName, planted?: Planted275): Example {
  const spec = EXAMPLES[name];
  const hit = hitsFor(spec.query, { planted }).find((h) => titleOf(h) === spec.title);
  if (!hit) return expect.fail(`deep_kinds search "${spec.query}" lists the example "${spec.title}"`);
  const hash = str(hit['hash'], `the hash of "${spec.title}"`);
  const [read] = showRun([kindsCall('read', { example: hash })], { planted });
  expect(read!['error'], `deep_kinds read of example ${hash} answers: ${show(read)}`).toBeUndefined();
  const text = str(read!['text'], `the text of example ${hash}`);
  const source = str(obj(read!['source'], `the source served beside example ${hash}`)['text'], `the source text of example ${hash}`);
  let document: JsonValue;
  try { document = JSON.parse(text) as JsonValue; } catch (e) { return expect.fail(`example ${hash}'s text is JSON: ${String(e)}`); }
  const doc = obj(document, `example ${hash}'s document`);
  const item = obj(obj(doc['items'], `example ${hash}'s items`)[spec.item], `example ${hash}'s item ${spec.item}`);
  expect(item['kind'], `${spec.item} is a logic item`).toBe('logic@1');
  const params = obj(item['params'], `${spec.item}'s params`);
  return { name, hash, text, document: doc, params, source, program: assemble(`${name}_${planted ?? 'served'}`, source) };
}

export const guideOf = (planted?: Planted275): string => guideText(planted as ShowPlanted | undefined);
export function guideJson(text: string, info: string): JsonValue {
  const body = block(text, 'json', info);
  try { return JSON.parse(body) as JsonValue; } catch (e) { return expect.fail(`the guide's json ${info} block is JSON: ${String(e)}`); }
}

export interface Move { id: string; move: string; controller: boolean; body: boolean; why: string }
export const MOVE_IDS = ['ground', 'step_up', 'ledge_jump', 'jump_buffer', 'coyote', 'wall_climb', 'scripted_arc'] as const;
export function movesOf(text: string): Move[] {
  return arr(guideJson(text, 'moves'), 'the guide\'s moves table').map((r, i) => {
    const o = obj(r, `the moves table's row ${i}`);
    const flag = (k: string): boolean => { expect(typeof o[k], `row ${String(o['id'])}: ${k} is true or false`).toBe('boolean'); return o[k] as boolean; };
    return { id: str(o['id'], `row ${i}: id`), move: str(o['move'], `row ${i}: move`), controller: flag('controller'), body: flag('body'), why: str(o['why'], `row ${i}: why`) };
  });
}

export interface Course { shapes: Buffer; world: JsonObject }
export function courseOf(text: string): Course {
  const o = obj(guideJson(text, 'arena_course'), 'the guide\'s arena_course block');
  return { shapes: Buffer.from(str(o['shapes'], 'arena_course.shapes'), 'base64'), world: obj(o['world'], 'arena_course.world') };
}

export interface Fixture { name: string; raw: JsonObject; params: JsonObject; track: JsonValue[]; steps: number }
export function fixtureOf(text: string, name: string): Fixture {
  const raw = obj(guideJson(text, `fixture ${name}`), `the guide's fixture ${name}`);
  expect(raw['name'], `fixture ${name} names itself`).toBe(name);
  const item = obj(raw['item'], `fixture ${name}: item`);
  expect(item['kind'], `fixture ${name}'s item is logic@1`).toBe('logic@1');
  return { name, raw, params: obj(item['params'], `fixture ${name}: item.params`), track: arr(raw['track'], `fixture ${name}: track`), steps: int(raw['steps'], `fixture ${name}: steps`) };
}
export function withProgram(f: Fixture, program: Program): JsonObject {
  const copy = JSON.parse(JSON.stringify(f.raw)) as JsonObject;
  ((copy['item'] as JsonObject)['params'] as JsonObject)['program'] = program.sha;
  return copy;
}

export interface FixtureRun { verdict: string; failures: JsonObject[]; determinism: string; raw: JsonObject }
export function runFixtures(runs: { fixture: JsonObject; assets: Buffer[] }[], what: string): FixtureRun[] {
  const calls = runs.map((r) => ({ call: 'fixture', fixture: r.fixture, assets: Object.fromEntries(r.assets.map((b) => [sha256(b), b.toString('base64')])) }));
  return onMac(calls).map((reply, i) => {
    const name = String(runs[i]!.fixture['name']);
    expect(reply['ok'], `${what}: deep-logic runs fixture ${name}: ${show(reply, 1200)}`).toBe(true);
    expect([reply['kind'], reply['fixture']], `${what}: the reply is fixture ${name}'s`).toEqual(['fixture', name]);
    const det = obj(reply['determinism'], `${what}: fixture ${name}'s determinism`);
    return { verdict: str(reply['verdict'], `${what}: fixture ${name}'s verdict`), failures: arr(reply['failures'], `${what}: fixture ${name}'s failures`).filter(isObject), determinism: str(det['verdict'], `${what}: fixture ${name}'s determinism.verdict`), raw: reply };
  });
}
export function fixturePasses(run: FixtureRun, what: string): string[] {
  const out: string[] = [];
  if (run.verdict !== 'PASS') out.push(`${what}: reads ${run.verdict}: ${show(run.failures as JsonValue[], 900)}`);
  if (run.determinism !== 'PASS') out.push(`${what}: logic.determinism on the same machine reads ${run.determinism}: ${show(run.raw['determinism'], 900)}`);
  return out;
}

export interface PieceAsk { id: string; seed?: number; cls?: string; params?: JsonObject; program?: Program; assets?: Buffer[] }
export function pieceOf(ex: Example, a: PieceAsk): JsonObject {
  const program = a.program ?? ex.program;
  const assets: JsonObject = { [program.sha]: program.b64 };
  for (const b of a.assets ?? []) assets[sha256(b)] = b.toString('base64');
  const budget = isObject(ex.document['budget']) ? ex.document['budget']['class'] : undefined;
  return {
    seed: a.seed ?? (typeof ex.document['seed'] === 'number' ? ex.document['seed'] : 0),
    class: a.cls ?? (typeof budget === 'string' ? budget : 'showpiece'),
    controls: isObject(ex.document['controls']) ? ex.document['controls'] : {},
    items: { [a.id]: { kind: 'logic@1', params: { ...ex.params, ...(a.params ?? {}), program: program.sha } } },
    assets,
  };
}
export const rateOf = (params: JsonObject): number => (params['step_rate'] === undefined ? 60 : num(params['step_rate'], 'step_rate'));
export interface Entry { t: number; seq: number; control: string; value: number; writer: 'you'; player: number }
export const entryAt = (control: string, k: number, hz: number, value = 1, player = 1, seq = 0): Entry => ({ t: (k * FLICKS) / hz, seq, control, value, writer: 'you', player });
export const stepOfEntry = (e: JsonValue, hz: number): number => Math.round(num(obj(e, 'a track entry')['t'], 'a track entry\'s t') / (FLICKS / hz));
export const arrayAt = (b: Bake, k: number, name: string): JsonValue[] => b.steps.find((s) => s.step === k)?.arrays[name] ?? [];
export const determinismCall = (p: JsonObject, track: JsonValue[], steps: number, atTimes: number[]): JsonObject =>
  ({ call: 'determinism', piece: p, track, steps, at_times: atTimes, compare: 'same_machine' });
export function verdictOf(reply: JsonObject, what: string): { verdict: string; failures: JsonValue[] } {
  expect(reply['ok'], `${what} ran (ok: true): ${show(reply, 900)}`).toBe(true);
  return { verdict: str(reply['verdict'], `${what}.verdict`), failures: arr(reply['failures'], `${what}.failures`) };
}

export async function webDeterminism(document: JsonObject, p: JsonObject, id: string, track: JsonValue[], steps: number, bytes: Buffer[], what: string): Promise<{ verdict: string; failures: JsonValue[] }> {
  const [runner, plan] = onMac([WEB_RUNNER, { call: 'web_plan', piece: p, track, steps }]);
  expect(plan!['ok'] ?? true, `${what}: deep-logic plans the web player's bake: ${show(plan, 900)}`).toBe(true);
  const chrome = await inChrome(str(runner!['source'], 'web_runner.source'), [plan!['request']!]);
  const web = bakeOf(obj(chrome.replies[0], `${what}: the web player's reply`), `${what}: the web player's bake in headless Chrome`);
  const golden = { step_hashes: { [id]: web.steps.map((s) => s.items[id]?.hash ?? null) } };
  const evidence = mkdtempSync(join(tmpdir(), 'deep-275-hub-'));
  try {
    for (const b of bytes) putEvidence(evidence, b);
    const s = new Script();
    s.present(DOC_ID, document);
    const l = s.add({ call: 'logic', doc: DOC_ID, steps, track, check: 'logic.determinism', compare: 'web', web: golden as unknown as JsonObject });
    const r = await runShow(bins().show, scenario({ evidence, docs: [{ id: DOC_ID }], calls: s.calls }), `${what}: the hub's logic call`);
    presented(r[0], `${what}: the example's document`);
    const reply = obj(r[l], `${what}: the logic call`);
    expect(reply['code'], `${what}: the logic call answers: ${show(reply, 1200)}`).toBeUndefined();
    const check = obj(reply['check'], `${what}: the logic call's check`);
    expect(check['kind'], `${what}: the check is logic.determinism`).toBe('logic.determinism');
    return { verdict: str(check['verdict'], `${what}: check.verdict`), failures: arr(check['failures'] ?? [], `${what}: check.failures`) };
  } finally {
    rmSync(evidence, { recursive: true, force: true });
  }
}

export const sentencesOf = (text: string): string[] => text.split(/(?<=[.!?])\s+|\n\s*\n/);
