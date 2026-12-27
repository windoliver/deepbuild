import { spawnSync } from 'node:child_process';
import { afterAll, describe, expect, it } from 'vitest';
import {
  AC, REPO, TIMEOUT, arr, binary, none, obj, plantedFails, removeTemps, show, temp, withPlant, type JsonObject, type JsonValue, type Planted,
} from '../1371/helpers.ts';
import { CLAMP_MAX, CLIPPED, HUNDRED, MISSING, NOTE, PLACES, SET, THOUSAND, VALID, spikeMap, type Spikes } from './fixtures.ts';

afterAll(removeTemps);

const SESSION = 'sess-alpha';
const ulid = (prefix: string, n: number): string => `${prefix}${String(n).padStart(26 - prefix.length, '0')}`;
const docId = (n: number): string => ulid('01JB1371D', n);
const CLAIM = `claim:${ulid('01JB1371C', 1)}`;
const REQUIREMENT = `req:${ulid('01JB1371Q', 1)}`;
const CLAMP = `the clamp on ${SET}`;

const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
const objects = (v: JsonValue | undefined): JsonObject[] => (Array.isArray(v) ? v.filter(isObject) : []);
const strings = (v: JsonValue | undefined): string[] => (typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(strings) : isObject(v) ? Object.values(v).flatMap(strings) : []);
const namesSet = (s: string): boolean => s === SET || s.startsWith(`${SET}#`) || s.startsWith(`${SET}/`) || s === `items/${SET}` || s.startsWith(`items/${SET}/`);
const namesNote = (v: JsonValue | undefined): boolean => typeof v === 'string' && (v === NOTE || v.startsWith(`${NOTE}#`));
const valueOf = (text: JsonValue | undefined): number => (typeof text === 'string' ? Number(text.replace(/[,\s  ]/g, '')) : Number.NaN);

const deepShow = (doc: string, document: JsonObject): JsonObject => ({ call: 'deep_show', session: SESSION, doc, document, include: ['issues'] });
const geometry = (doc: string): JsonObject => ({ call: 'geometry', doc, items: [SET] });
const verdict: JsonObject = { call: 'verdict', claim: CLAIM };

function scenarioOf(shown: readonly string[], stored: Record<string, JsonObject>, calls: JsonObject[]): JsonObject {
  const docs: JsonObject = Object.fromEntries(shown.map((d) => [d, { panel: 'main' }]));
  for (const [d, document] of Object.entries(stored)) docs[d] = { panel: 'main', document };
  const withClaim: JsonObject = Object.keys(stored).length
    ? { claims: { [CLAIM]: { session: SESSION, deliverables: Object.keys(stored), requirements: [{ id: REQUIREMENT, check: { kind: 'honest_numbers' } }] } } }
    : {};
  return {
    evidence: temp('evidence'),
    sessions: { [SESSION]: { thread: 'thread-alpha', name: 'Claude Code: spikes', process: { pid: 4100, start: 1_000 } } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 4100, ppid: 3000, start: 1_000 }],
    panels: { main: { rect: [0, 0, 1280, 720] } }, docs, ...withClaim, calls,
  };
}

function runShow(scenario: JsonObject, planted?: Planted): JsonObject[] {
  const bin = binary('deep-show');
  const what = `deep-show run${planted ? ` with DEEP_1371_PLANT=${planted}` : ''}`;
  const run = withPlant(planted, () => spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 1_800_000, killSignal: 'SIGKILL' }));
  expect(run.error, `${what} ran`).toBeUndefined();
  expect(run.status, `${what} exits 0 (${run.signal ?? 'no signal'}); stdout: ${(run.stdout ?? '').slice(0, 1500)}; stderr: ${(run.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = (run.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, `${what}: one answer line`).toBe(1);
  const answer = obj(JSON.parse(lines[0]!) as JsonValue, `${what}: the answer`);
  expect(answer['ok'], `${what} accepted the scenario: ${show(answer, 3000)}`).toBe(true);
  const replies = arr(answer['replies'], `${what}: replies`).map((r, i) => obj(r, `${what}: replies[${i}]`));
  expect(replies.length, `${what}: one reply per call`).toBe(arr(scenario['calls'], 'the calls').length);
  return replies;
}

function presentedFailures(reply: JsonObject, what: string): string[] {
  return [
    ...(reply['outcome'] === 'presented' ? [] : [`${what} is ${show(reply['outcome'])}, not presented: ${show(reply, 1500)}`]),
    ...objects(reply['issues']).filter((i) => i['severity'] === 'error').map((i) => `${what} raises an error: ${show(i, 600)}`),
  ];
}

interface Boxes { keys: string[] | null; heights: Map<string, number>; failures: string[] }
function boxesOf(reply: JsonObject, what: string): Boxes {
  const rows = objects(reply['items']).find((i) => i['id'] === SET)?.['rows'];
  if (!isObject(rows)) return { keys: null, heights: new Map(), failures: [`${what}: the geometry call answers no rows for ${SET}: ${show(reply, 1500)}`] };
  const heights = new Map<string, number>();
  const failures: string[] = [];
  for (const [key, row] of Object.entries(rows)) {
    const height = isObject(row) ? row['height'] : undefined;
    if (typeof height === 'number' && Number.isFinite(height)) heights.set(key, height);
    else failures.push(`${what}: the box of ${key} has no height in world units: ${show(row, 400)}`);
  }
  return { keys: Object.keys(rows), heights, failures };
}

function countFailures(boxes: Boxes, what: string): string[] {
  if (boxes.keys === null) return [];
  const drawn = [...boxes.keys].sort(), valid = [...VALID].sort();
  return drawn.join() === valid.join() ? [] : [`${what} draws ${drawn.length} boxes (${drawn.join(', ') || 'none'}), not one for each of its ${valid.length} valid rows (${valid.join(', ')}); ${MISSING}, with no count, draws none`];
}

function tenfoldFailures(heights: Map<string, number>): string[] {
  const low = heights.get(HUNDRED), high = heights.get(THOUSAND);
  if (low === undefined || high === undefined) return [`the spike map draws no height for 100 people (${HUNDRED}: ${low}) or for 1,000 people (${THOUSAND}: ${high})`];
  if (!(low > 0)) return [`the spike of 100 people (${HUNDRED}) is ${low} tall in world units, not above the ground`];
  const off = Math.abs(high - 10 * low);
  return off <= 1e-6 ? [] : [`the spike of 1,000 people (${THOUSAND}) is ${high} and the spike of 100 people (${HUNDRED}) ${low} in world units: ${high / low}×, ${off} off exactly 10×, past 1e-6`];
}

function logFailures(reply: JsonObject): string[] {
  const named = objects(reply['issues']).filter((i) => i['code'] === 'geo.height_scale' && i['severity'] === 'error' && strings([i['ids'] ?? null, i['path'] ?? null]).some(namesSet));
  return [
    ...(reply['outcome'] === 'refused' ? [] : [`the spike map on a log height scale is ${show(reply['outcome'])}, not refused`]),
    ...(named.length ? [] : [`no geo.height_scale error names ${SET} on the spike map with a log height scale: ${show(reply['issues'] ?? reply, 1500)}`]),
  ];
}

function clippedFailures(heights: Map<string, number>): string[] {
  const unit = heights.get(HUNDRED);
  if (unit === undefined || !(unit > 0)) return [`the clamped spike map draws ${HUNDRED}, 100 people, ${unit} tall, so no other height can be read against it`];
  return PLACES.filter((p) => heights.has(p.key)).flatMap((p) => {
    const kept = Math.min(p.people, CLAMP_MAX);
    const want = (kept / 100) * unit, got = heights.get(p.key)!;
    return Math.abs(got - want) <= 1e-6 * want ? [] : [`the clamped spike map draws ${p.key}, ${p.people} people, ${got} tall, not ${want}, the height of ${kept} people where 100 are ${unit}`];
  });
}

function disclosedFailures(reply: JsonObject): string[] {
  const row = objects(reply['requirements']).find((r) => r['id'] === REQUIREMENT);
  if (!row) return [`${CLAMP}: the verdict on the clamped spike map has no honest-numbers row: ${show(reply, 1500)}`];
  const numbers = objects(row['numbers']);
  const shown = (value: number): boolean => numbers.some((n) => namesNote(n['item']) && valueOf(n['text']) === value && strings(n['source'] ?? null).some(namesSet));
  const owed: [number, string][] = [[CLIPPED.length, 'the count of rows it clips'], [CLAMP_MAX, 'its bound']];
  return [
    ...(row['result'] === 'PASS' ? [] : [`${CLAMP}: honest numbers on the clamped spike map is ${show(row['result'])}, not PASS: ${show(row['issues'], 1500)}`]),
    ...owed.filter(([value]) => !shown(value)).map(([value, what]) => `${CLAMP} doesn't show ${what}, ${value}, on screen: honest numbers lists no ${value} that ${NOTE} shows traced to ${SET}; it lists ${show(numbers, 1200)}`),
  ];
}

function clampFailures(planted?: Planted): string[] {
  const [shownDoc, storedDoc] = [docId(3), docId(4)];
  const clamped: Spikes = { scale: 'linear', clamp: true };
  const replies = runShow(scenarioOf([shownDoc], { [storedDoc]: spikeMap(storedDoc, clamped, true) }, [
    deepShow(shownDoc, spikeMap(shownDoc, clamped, false)), geometry(shownDoc), verdict,
  ]), planted);
  const boxes = boxesOf(replies[1]!, 'the clamped spike map');
  return [
    ...presentedFailures(replies[0]!, 'the clamped spike map'),
    ...boxes.failures,
    ...countFailures(boxes, 'the clamped spike map'),
    ...(boxes.keys === null ? [] : clippedFailures(boxes.heights)),
    ...disclosedFailures(replies[2]!),
  ];
}

describe(`${AC[6]} spike heights on a linear scale from zero, with a clamp shown on screen`, () => {
  it(`${AC[6]} spikes of 100 and 1,000 people stand exactly 10× apart in world units, the place with no count draws no box, and a log height scale is refused naming the set`, () => {
    const [linearDoc, logDoc] = [docId(1), docId(2)];
    const replies = runShow(scenarioOf([linearDoc, logDoc], {}, [
      deepShow(linearDoc, spikeMap(linearDoc, { scale: 'linear', clamp: false }, false)),
      geometry(linearDoc),
      deepShow(logDoc, spikeMap(logDoc, { scale: 'log', clamp: false }, false)),
    ]));
    const boxes = boxesOf(replies[1]!, 'the spike map');
    none([
      ...presentedFailures(replies[0]!, 'the spike map on a linear height scale'),
      ...boxes.failures,
      ...countFailures(boxes, 'the spike map'),
      ...(boxes.keys === null ? [] : tenfoldFailures(boxes.heights)),
      ...logFailures(replies[2]!),
    ], 'spikes on a linear height scale from zero');
  }, TIMEOUT);

  it(`${AC[6]} a clamp at 800 people shows on screen the 2 rows it clips and its bound, and the planted hidden_clamp fails naming the clamp on spikes`, () => {
    none(clampFailures(), 'the clamp at 800 people on the spike map');
    plantedFails(clampFailures('hidden_clamp'), CLAMP, 'hidden_clamp');
  }, TIMEOUT);
});
