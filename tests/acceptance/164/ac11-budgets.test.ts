import { readFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CHART, CRITERIA, REPO, SPEED, STEP, Script, TIMEOUT, arr, brief, docId, inconclusive, isObject, keptOf, labDoc, none, num, obj, presented, runShow, sceneOf, useBins,
  useFolders, type JsonObject, type JsonValue,
} from './helpers.ts';
import { budgetsText } from '../../../scripts/budget-tasks.mjs';

const ID = CRITERIA[11];
const bin = useBins(['deep-show']);
const folder = useFolders();
const [LAB, CHARTED] = [docId(1), docId(2)];
const LIMIT_MS = 1;
const TASK = 'physics-labs';
const TARGETS = { derive: 'derive_1000_entries_ms', chart: 'chart_row_at_1000_ms' } as const;
const ROWS = 1000;
const FIRST_MARKER = 30;

function track(): JsonObject[] {
  const entries: JsonObject[] = [];
  const add = (control: string, value: JsonValue, t: number): void => { entries.push({ t, seq: entries.length, control, value, writer: 'you', player: 1 }); };
  for (let i = 0; i < 250; i++) { add('angle', 30 + (i % 31), 4 * i * STEP + 1); add('speed', SPEED - (i % 5), 4 * i * STEP + 2); }
  for (let i = 0; i < 500; i++) add('fire', true, (2 * i + 8) * STEP + 3);
  return entries.sort((a, b) => (a['t'] as number) - (b['t'] as number)).map((e, seq) => ({ ...e, seq }));
}
function chartedDoc(): JsonObject {
  const markers = Object.fromEntries(Array.from({ length: ROWS }, (_, k) => [`m${String(k).padStart(4, '0')}`, { kind: 'cue', t: `${FIRST_MARKER + k}f`, payload: { v: k % 97 } }]));
  const chart: JsonObject = { kind: 'marks@1', params: { mark: 'point', rows: { from: { list: 'markers.cue' } }, encode: { x: { column: 'v' }, y: 50 }, paint: { fill: { role: 'ink' } } } };
  const cam: JsonObject = { kind: 'camera@1', params: { projection: 'perspective', position: [0, 2, 8], target: [0, 0, 0], fov: 40 } };
  return sceneOf('A chart of 1,000 occurrence rows', 20, { cam, [CHART]: chart }, { markers });
}
interface Readings { derive: number; kept: number; chart: number; rows: number }
function readings(): Readings {
  const s = new Script();
  const lab = s.present(LAB, labDoc({ title: 'The launch lab under a long track', span: 12 }));
  const charted = s.present(CHARTED, chartedDoc());
  const bake = s.bake(LAB, track());
  const frames = s.frames(CHARTED, FIRST_MARKER + ROWS - 3, 4);
  const r = runShow(bin('deep-show'), folder(), { docs: [LAB, CHARTED] }, s.calls);
  presented(r[lab]!, 'the launch lab');
  presented(r[charted]!, 'the chart fed by 1,000 occurrences');
  const kept = keptOf(r[bake]!, 'the bake on a track of 1,000 control entries').filter((k) => k.kind === 'launch').length;
  const derive = num(r[bake]!['derive_ms'], `physics_bake's derive_ms, the time deriving the world's inputs took: ${brief(Object.keys(r[bake]!))}`);
  const drawn = arr(r[frames]!['frames'], `the frames call's frames: ${brief(r[frames], 600)}`).map((f, i) => obj(f, `frames[${i}]`));
  const at = drawn[2];
  expect(at, 'the frame at which the 1,000th row appears is in the reply').toBeDefined();
  const remap = (Array.isArray(at!['remaps']) ? at!['remaps'] : []).filter(isObject).find((m) => m['set'] === CHART);
  expect(remap, `that frame's remaps hold the chart's update: ${brief(at!['remaps'] ?? null, 600)}`).toBeDefined();
  return { derive, kept, chart: num(remap!['ms'], 'the chart\'s update time, ms'), rows: num(remap!['rows'], 'the rows the chart\'s update added') };
}
function recordFailures(budgets: JsonObject): string[] {
  const tasks = Array.isArray(budgets['tasks']) ? budgets['tasks'].filter(isObject) : [];
  const task = tasks.find((t) => Array.isArray(t['criteria']) && t['criteria'].includes(ID));
  if (!task) return [`benchmarks/budgets.json holds no task whose criteria name ${ID}`];
  const targets = isObject(task['targets']) ? task['targets'] : {};
  const failures: string[] = [];
  if (task['id'] !== TASK) failures.push(`the task naming ${ID} is ${String(task['id'])}, not ${TASK}`);
  for (const name of Object.values(TARGETS)) if (!(typeof targets[name] === 'number' && targets[name] > 0 && targets[name] <= LIMIT_MS)) failures.push(`the task's target ${name} is ${JSON.stringify(targets[name] ?? null)}, not ${LIMIT_MS} ms or under`);
  if (typeof task['initialReason'] !== 'string' || !/merge base/.test(task['initialReason'])) failures.push('the task\'s initialReason doesn\'t say how it compares with the merge base');
  return failures;
}

describe(`${ID} budgets: deriving a 1,000-entry track's inputs and updating a 1,000-row chart, each under 1 ms`, () => {
  it(`${ID} the readings are taken from deep-show, the budget record names the criterion, and on a reference Mac at rest each reading is under 1 ms; anywhere else the run is INCONCLUSIVE with the load`, async () => {
    const before = loadavg()[0]!;
    const got = readings();
    expect(got.kept, 'the fixture: the track\'s 500 presses among its 1,000 entries derive 500 launches').toBe(500);
    expect(got.rows, 'the fixture: the frame adds the one row that appears, the 1,000th').toBe(1);
    const after = loadavg()[0]!;
    console.log(`${ID} a reading, not a result: deriving ${got.derive.toFixed(4)} ms, the chart's row ${got.chart.toFixed(4)} ms, at a one-minute load of ${before.toFixed(1)} to ${after.toFixed(1)}`);
    const budgets = JSON.parse(budgetsText(join(REPO, 'benchmarks', 'budgets.json'))) as JsonObject;
    none(recordFailures(budgets), `the record a budget window judges this criterion by, benchmarks/budgets.json's task ${TASK}`);
    const bench = await import(join(REPO, 'scripts', 'benchmark.mjs')) as { judgeLimit: (o: object) => { status: string; reason?: string }; fingerprint: () => object; validateBudgets: (a: object, b: object) => void };
    expect(() => bench.validateBudgets(budgets, { tasks: [] }), 'the perf lane\'s validator takes benchmarks/budgets.json').not.toThrow();
    const loads = [{ start: before, end: after }];
    for (const [name, ms] of [[TARGETS.derive, got.derive], [TARGETS.chart, got.chart]] as const) {
      const judged = bench.judgeLimit({ limit: LIMIT_MS / 1000, runs: [ms / 1000], fingerprint: bench.fingerprint(), loads });
      const reading = `${name}: ${ms.toFixed(4)} ms against ${LIMIT_MS} ms at a one-minute load of ${before.toFixed(1)} to ${after.toFixed(1)}: ${judged.status}${judged.reason ? ` (${judged.reason})` : ''}`;
      console.log(`${ID} ${reading}`);
      expect(judged.status, reading).not.toBe('FAIL');
      if (judged.status !== 'PASS') inconclusive(reading);
    }
  }, TIMEOUT);
});
