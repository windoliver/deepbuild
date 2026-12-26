import { spawnSync } from 'node:child_process';
import { afterAll, describe, expect, it } from 'vitest';
import { AC, REPO, TIMEOUT, arr, binary, none, obj, plantedFails, removeTemps, show, temp, withPlant, type JsonObject, type JsonValue, type Planted } from '../1371/helpers.ts';
import {
  CLAMP_MAX, CLIPPED, HUNDRED, NOTE, SET, THOUSAND, VALID, docId, geometryCall, requirementId, scenarioOf, showCall, spikeMapDocument, verdictCall,
  type SpikeMap, type World,
} from './fixtures.ts';

afterAll(removeTemps);

const CLAMP = `the clamp on ${SET}`;
const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
const objects = (v: JsonValue | undefined): JsonObject[] => (Array.isArray(v) ? v.filter(isObject) : []);
const strings = (v: JsonValue | undefined): string[] => (typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(strings) : isObject(v) ? Object.values(v).flatMap(strings) : []);
const namesTheSet = (s: string): boolean => new RegExp(`^(?:items/)?${SET}(?:[/#]|$)`).test(s);
const shownNumber = (text: JsonValue | undefined): number => (typeof text === 'string' ? Number(text.replace(/[,\s]/g, '')) : NaN);

function runShow(world: World, planted?: Planted): JsonObject[] {
  const bin = binary('deep-show');
  const scenario = scenarioOf(temp('evidence'), world);
  const label = `deep-show run${planted ? ` with DEEP_1371_PLANT=${planted}` : ''}`;
  const run = withPlant(planted, () => spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 1_800_000, killSignal: 'SIGKILL' }));
  expect(run.error, `${label} ran`).toBeUndefined();
  expect(run.status, `${label} exits 0; stdout: ${(run.stdout ?? '').slice(0, 1500)}; stderr: ${(run.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = (run.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, `${label}: one answer line`).toBe(1);
  const answer = obj(JSON.parse(lines[0]!) as JsonValue, `${label}: the answer`);
  expect(answer['ok'], `${label} accepted the scenario: ${show(answer, 3000)}`).toBe(true);
  const replies = arr(answer['replies'], `${label}: replies`).map((r, i) => obj(r, `${label}: replies[${i}]`));
  expect(replies.length, `${label}: one reply per call`).toBe(world.calls.length);
  return replies;
}

function whyNotPresented(reply: JsonObject): string[] {
  const issues = objects(reply['issues']);
  return [
    ...[...objects(reply['notices']), ...issues].filter((n) => n['code'] === 'unknown_kind').map((n) => `an item is skipped as a kind the build doesn't know: ${show(n, 600)}`),
    ...issues.filter((i) => i['severity'] === 'error').map((i) => `the check raises an error: ${show(i, 600)}`),
    ...(reply['outcome'] === 'presented' ? [] : [`the show's outcome is ${show(reply['outcome'])}, not presented`]),
  ];
}

function boxHeights(reply: JsonObject, failures: string[], what: string): Map<string, number> {
  const set = objects(reply['items']).find((i) => i['id'] === SET);
  if (reply['code'] !== undefined || !set || !isObject(set['rows'])) {
    failures.push(`${what}: the geometry call gives no rows for ${SET}: ${show(reply, 800)}`);
    return new Map();
  }
  return new Map(Object.entries(set['rows']).map(([key, row]) => [key, isObject(row) && typeof row['height'] === 'number' ? row['height'] : NaN]));
}

function linearFailures(shown: JsonObject, built: JsonObject): string[] {
  const what = 'the linear spike map';
  const failures = whyNotPresented(shown).map((f) => `${what} isn't presented: ${f}`);
  const heights = boxHeights(built, failures, what);
  const drawn = [...heights.keys()].sort();
  if (show(drawn) !== show([...VALID].sort())) failures.push(`${what} draws ${drawn.length} boxes, ${show(drawn)}, not one for each of the ${VALID.length} valid rows ${show([...VALID].sort())}`);
  const [hundred, thousand] = [heights.get(HUNDRED), heights.get(THOUSAND)];
  if (hundred === undefined || thousand === undefined || !(Math.abs(thousand / hundred - 10) <= 1e-6)) {
    failures.push(`${what}: 1,000 people (${THOUSAND}) stand ${show(thousand)} and 100 people (${HUNDRED}) ${show(hundred)} world units, not exactly 10× within 1e-6`);
  }
  return failures;
}

function logFailures(reply: JsonObject): string[] {
  const failures = reply['outcome'] === 'refused' ? [] : [`the spike map with a log height scale is ${show(reply['outcome'])}, not refused`];
  const named = objects(reply['issues']).some((i) => i['code'] === 'geo.height_scale' && i['severity'] === 'error' && [...strings(i['ids']), ...strings(i['path'])].some(namesTheSet));
  if (!named) failures.push(`no geo.height_scale error names ${SET} on the log height scale: ${show(reply['issues'], 1200)}`);
  return failures;
}

function clampFailures([shown, built, judged]: JsonObject[]): string[] {
  const failures = whyNotPresented(shown!).map((f) => `${CLAMP}: its spike map isn't presented: ${f}`);
  const heights = boxHeights(built!, failures, CLAMP);
  const bound = 8 * (heights.get(HUNDRED) ?? NaN);
  for (const key of CLIPPED) {
    const height = heights.get(key);
    if (height === undefined || !(Math.abs(height - bound) <= 1e-6 * bound)) failures.push(`${CLAMP}: ${key}'s box stands ${show(height)}, not clipped at ${CLAMP_MAX} people (${bound} world units)`);
  }
  const row = objects(judged!['requirements']).find((r) => r['id'] === requirementId(1));
  if (!row) return [...failures, `${CLAMP}: the verdict holds no honest-numbers row: ${show(judged, 1500)}`];
  if (row['result'] !== 'PASS') failures.push(`${CLAMP}: honest numbers is ${show(row['result'])}, not PASS: ${show(row['issues'], 1500)}`);
  const onScreen = objects(row['numbers']).filter((n) => n['item'] === NOTE);
  for (const [what, value] of [['clipped row count', CLIPPED.length], ['bound', CLAMP_MAX]] as const) {
    const listed = onScreen.filter((n) => shownNumber(n['text']) === value);
    if (!listed.length) failures.push(`${CLAMP}: ${NOTE} shows no ${what} ${value} on screen; the row's numbers are ${show(row['numbers'], 1000)}`);
    else if (!listed.some((n) => strings(n['source']).some(namesTheSet))) failures.push(`${CLAMP}: the ${what} ${value} that ${NOTE} shows doesn't trace to ${SET}: ${show(listed)}`);
  }
  return failures;
}

describe(`${AC[6]} spike heights take a linear scale from zero, and a clamp is always disclosed`, () => {
  it(`${AC[6]} heights of 100 and 1,000 people differ by exactly 10× in world units, only the five valid rows draw boxes, and a log height scale is refused naming the set`, () => {
    const [linear, log] = [docId(1), docId(2)];
    const map = (scale: SpikeMap['scale']): SpikeMap => ({ scale, clamp: false });
    const [shown, built, logShown] = runShow({
      shown: [linear, log],
      calls: [showCall(linear, spikeMapDocument(linear, map('linear'))), geometryCall(linear), showCall(log, spikeMapDocument(log, map('log')))],
    });
    none([...linearFailures(shown!, built!), ...logFailures(logShown!)], 'the spike heights');
  }, TIMEOUT);

  it(`${AC[6]} a clamp at 800 people shows its clipped row count and bound on screen, and the planted hidden_clamp fails naming the clamp`, () => {
    const [judgedDoc, shownDoc] = [docId(3), docId(4)];
    const clamped: SpikeMap = { scale: 'linear', clamp: true };
    const world: World = {
      shown: [shownDoc],
      judged: { n: 1, doc: judgedDoc, document: spikeMapDocument(judgedDoc, clamped) },
      calls: [showCall(shownDoc, spikeMapDocument(shownDoc, clamped)), geometryCall(shownDoc), verdictCall(1)],
    };
    none(clampFailures(runShow(world)), CLAMP);
    plantedFails(clampFailures(runShow(world, 'hidden_clamp')), CLAMP, 'hidden_clamp');
  }, TIMEOUT);
});
