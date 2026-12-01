import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  BUILD_TIMEOUT, DOC, ID, REPO, Script, TIMEOUT, appendedOf, arr, atSeconds, atStep, binOf, criterion, fmt, inconclusive, isObject, judgeLimit, load, logicOf, median, named, none,
  num, obj, prebuild, presented, runInput, runShowWith, scenario, show, timingProblem, useTemp, validateBudgets, type JsonObject,
} from './helpers.ts';
import { ROWS_SIDE, TEXT_BYTES, lookOnlyDoc, plainDoc, plateDoc, rowCentre, rowsDoc, textDoc } from './fixtures.ts';

const CRITERION = "Budgets, on the reference Mac in the local preflight, compared with the merge base: a point on a 4,097 × 4,097 terrain plate resolves in under 0.1 ms at the gesture; a pick on a set of 10,000 rows in under 0.1 ms; a focus move in under 0.05 ms; filling a read region with a 16 KiB text entry in under 20 µs; and a document without these controls gains no work per frame";
const AC = criterion(7, CRITERION);

prebuild('deep-show', 'deep-input');
const temp = useTemp();

const TASK = { id: 'canvas-game-input', targets: { point_resolve_ms: 0.1, row_pick_ms: 0.1, focus_move_ms: 0.05, text_fill_us: 20, plain_frame_work: 0 } };
const LIMITS = [
  { name: 'a point on the 4,097 × 4,097 terrain plate resolves', key: 'point', limit: TASK.targets.point_resolve_ms * 1e6 },
  { name: 'a pick on the set of 10,000 rows', key: 'pick', limit: TASK.targets.row_pick_ms * 1e6 },
  { name: 'a focus move', key: 'focus', limit: TASK.targets.focus_move_ms * 1e6 },
  { name: 'filling a read region with the 16 KiB text entry', key: 'fill', limit: TASK.targets.text_fill_us * 1e3 },
] as const;
type Key = typeof LIMITS[number]['key'];
const D = DOC(1);
const SECONDS = 10;
const TIMINGS = 'reports the time each input and each read-region fill took, with `timings: true` (README: The surface under test)';

function timing(reply: JsonObject, field: string, what: string): number {
  const t = obj(reply['timings'], `${what}: the reply's timings (${show(reply, 400)})`);
  const ns = num(t[field], `${what}: timings.${field}`);
  expect(ns, `${what}: timings.${field} is the time the work took, above 0 ns`).toBeGreaterThan(0);
  return ns;
}
const timed = (s: Script, event: JsonObject, at: number): number => s.call({ call: 'input', panel: 'p1', event, timings: true }, at);

function readings(bin: string): Record<Key, number> {
  const plateAt = temp();
  const p = new Script();
  const plate = p.present(D, plateDoc());
  const press = timed(p, { type: 'down', pos: [240, 120], button: 'primary' }, atSeconds(1));
  const r1 = runShowWith(bin, scenario(plateAt, [{ doc: D }], p.calls), 'a press on the 4,097 × 4,097 terrain plate', TIMINGS);
  presented(r1[plate]!, 'the terrain plate under a point control');
  const placed = appendedOf(r1[press]!, 'the press on the plate');
  const ground = isObject(placed[0]?.value) ? (placed[0]!.value as JsonObject)['ground'] : null;
  expect(placed.length === 1 && Array.isArray(ground) && ground.every((x) => typeof x === 'number' && Math.abs(x) < 0.01), `the press at the view's centre writes one entry whose ground point is the plate's origin, where the camera looks: ${placed.map(named).join('; ') || 'none'}`).toBe(true);

  const rowsAt = temp();
  const q = new Script();
  const rows = q.present(D, rowsDoc(rowsAt));
  const cell: [number, number] = [37, 61];
  const pick = timed(q, { type: 'down', pos: rowCentre(cell), button: 'primary' }, atSeconds(1));
  const letGo = timed(q, { type: 'up', pos: rowCentre(cell), button: 'primary' }, atSeconds(1) + 1);
  timed(q, { type: 'key', key: 'Tab' }, atSeconds(2));
  const move = timed(q, { type: 'key', key: 'ArrowRight' }, atSeconds(3));
  const r2 = runShowWith(bin, scenario(rowsAt, [{ doc: D }], q.calls, { panels: { p1: [0, 0, 400, 400] } }), `a pick and a focus move on a set of ${ROWS_SIDE * ROWS_SIDE} rows`, TIMINGS);
  presented(r2[rows]!, 'the set of 10,000 rows under a pick control');
  const picked = [pick, letGo].filter((i) => appendedOf(r2[i]!, 'the click on a row').length === 1);
  expect(picked.length, `the click on row (${cell.join(', ')}) writes one pick entry`).toBe(1);
  const focused = obj(r2[move]!['state'], 'the focus move\'s state')['focus'];
  expect(typeof focused === 'string' && focused.startsWith('board#'), `Right moves the focus onto a row of the set, got ${show(focused)}`).toBe(true);

  const textAt = temp();
  const t = new Script();
  const text = t.present(D, textDoc(textAt));
  t.input({ type: 'key', key: 'Tab' }, atSeconds(1));
  t.input({ type: 'paste', text: 'a'.repeat(TEXT_BYTES) }, atSeconds(1.5));
  const commit = t.input({ type: 'key', key: 'Enter', mods: ['cmd'] }, atSeconds(2));
  const logic = t.logic(D, 200, { timings: true });
  const r3 = runShowWith(bin, scenario(textAt, [{ doc: D }], t.calls), 'a 16 KiB text entry read by a logic item', TIMINGS);
  presented(r3[text]!, 'the text control read by a logic item');
  const entry = appendedOf(r3[commit]!, 'the commit');
  expect(entry.length === 1 && typeof entry[0]!.value === 'string' && Buffer.byteLength(entry[0]!.value) === TEXT_BYTES, `the commit writes one text entry of ${TEXT_BYTES} bytes: ${show(r3[commit], 300)}`).toBe(true);
  const steps = logicOf(r3[logic]!, 'the logic run');
  const reading = steps.filter((st) => (st.arrays['rules.count']?.[0] ?? 0) !== 0);
  expect(reading.length, `one step reads the text entry (steps ${reading.map((st) => st.step).join(', ') || 'none'})`).toBe(1);
  const raw = arr(r3[logic]!['steps'], 'steps').filter(isObject).find((st) => st['step'] === reading[0]!.step)!;
  const fill = num(raw['fill_ns'], `step ${reading[0]!.step}: fill_ns, the time its read region's fill took (${show(Object.keys(raw))})`);
  expect(fill, 'the fill of the 16 KiB entry took above 0 ns').toBeGreaterThan(0);

  return { point: timing(r1[press]!, 'point_ns', 'the press on the plate'), pick: timing(r2[picked[0]!]!, 'pick_ns', 'the click on a row'), focus: timing(r2[move]!, 'focus_ns', 'the focus move'), fill };
}

describe(`${AC} the task's budgets`, () => {
  it(`${AC} a document without these controls gains no work per frame`, () => {
    const frames = { op: 'advance', t: atSeconds(SECONDS) };
    const [plain] = runInput(plainDoc(), [60], [frames], 'a document with a slider and a toggle and none of the controls this task adds');
    const looking = Array.from({ length: 60 }, (_, k) => [{ op: 'look', delta: [1, 0], t: atStep(60 + k + 0.5) }, { op: 'advance', t: atStep(60 + k + 1) }]).flat();
    const [look] = runInput(lookOnlyDoc(), [60], looking, 'a document with a look control, a motion a step for a second, each step played before the next');
    const failures: string[] = [];
    const count = (r: JsonObject | undefined, field: string): number => (typeof r?.[field] === 'number' ? r[field] : NaN);
    if (!look!.results.some((r) => count(r, 'input_work') > 0)) failures.push(`the counter counts: 60 frames that each write a step's look entry show no input_work (${show(look!.results.slice(0, 2))}), though they wrote ${look!.track.length} entries`);
    if (look!.track.length !== 60) failures.push(`the 60 motions of (1, 0) px, one a step, write ${look!.track.length} look entries, want 60`);
    if (count(plain!.results[0], 'frames') !== SECONDS * 60) failures.push(`the plain document plays ${show(plain!.results[0])} over ${SECONDS} s at 60 frames a second, want ${SECONDS * 60} frames`);
    if (count(plain!.results[0], 'input_work') !== 0) failures.push(`a document without these controls does ${show(plain!.results[0]?.['input_work'])} units of input work over ${SECONDS * 60} frames, want 0: it gains no work per frame`);
    none(failures, 'the input module\'s work per frame');
  }, TIMEOUT);

  it(`${AC} a point on a 4,097 × 4,097 terrain plate resolves in under 0.1 ms, a pick on 10,000 rows in under 0.1 ms, a focus move in under 0.05 ms and a 16 KiB text entry fills a read region in under 20 µs, recorded against the merge base and judged on the reference Mac`, async () => {
    const current = JSON.parse(readFileSync(join(REPO, 'benchmarks', 'budgets.json'), 'utf8')) as JsonObject;
    const task = arr(current['tasks'], 'budgets.json: tasks').filter(isObject).find((t) => t['id'] === TASK.id);
    expect(task, `benchmarks/budgets.json has the task ${TASK.id}`).toBeDefined();
    expect(task!['targets'], `${TASK.id} holds this criterion's targets`).toEqual(TASK.targets);
    expect(task!['margin'], `${TASK.id} compares with the merge base at the lane's margin`).toBe(0.5);
    expect(task!['criteria'], `${TASK.id} names this criterion, so the budget window measures it`).toContain(ID[7]);
    expect(String(task!['initialReason']), `${TASK.id} says why, naming #543`).toMatch(/#543\b/);
    const mergeBase = spawnSync('git', ['merge-base', 'HEAD', 'origin/main'], { cwd: REPO, encoding: 'utf8' });
    expect(mergeBase.status, `git merge-base HEAD origin/main: ${mergeBase.stderr}`).toBe(0);
    const base = spawnSync('git', ['show', `${mergeBase.stdout.trim()}:benchmarks/budgets.json`], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    expect(base.status, `the merge base's benchmarks/budgets.json: ${base.stderr}`).toBe(0);
    await expect(validateBudgets(current, JSON.parse(base.stdout) as JsonObject), 'the lane\'s validator accepts budgets.json against the merge base\'s').resolves.toBeUndefined();

    const reading = readings(binOf('deep-show'));
    const once = LIMITS.map((l) => `${l.name} in ${fmt(reading[l.key] / 1000)} µs (limit ${fmt(l.limit / 1000)} µs)`).join('; ');
    const problem = await timingProblem();
    if (problem) inconclusive(`one reading, debug build, load ${fmt(load())}: ${once}; a timing is judged only on a reference Mac at rest: ${problem}`);
    const release = binOf('deep-show', true);
    readings(release);
    const runs: Record<Key, number>[] = [];
    const loads: { start: number; end: number }[] = [];
    for (let k = 0; k < 5; k++) {
      const start = load();
      runs.push(readings(release));
      loads.push({ start, end: load() });
    }
    const open: string[] = [];
    for (const l of LIMITS) {
      const values = runs.map((r) => r[l.key]);
      console.log(`${ID[7]} ${l.name}, five release runs: ${values.map((v) => fmt(v / 1000)).join(', ')} µs (median ${fmt(median(values) / 1000)}, limit ${fmt(l.limit / 1000)})`);
      const verdict = await judgeLimit(l.limit, values, loads);
      expect(verdict['status'], `${l.name} against ${fmt(l.limit / 1000)} µs: ${JSON.stringify(verdict)}`).not.toBe('FAIL');
      if (verdict['status'] !== 'PASS') open.push(`${l.name}: ${JSON.stringify(verdict)}`);
    }
    if (open.length) inconclusive(`the five runs at loads ${JSON.stringify(loads)}: ${open.join('; ')}`);
  }, BUILD_TIMEOUT);
});
