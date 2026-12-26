import { describe, expect, it } from 'vitest';
import {
  DOC, FUEL_BUDGET, PACER, SESSION, SORTER, SORTING_CLASS, STEP_RATE, TIMEOUT, WINDOW,
  arr, frameCostRead, frameCpuP50, isObject, num, obj, onlyOnTheReferenceMac, presented, rowsOf, runShow, scenario, show, showCall, sortingGame,
  useEvidence, useShowBuild, type JsonObject,
} from './helpers.ts';

const ID = '#5876.3c548282';
useShowBuild();
const evidence = useEvidence();

const CPU_KINDS = ['module', 'logic', 'world'];
const TOP_LEVEL_KINDS = ['pass', 'module', 'logic', 'world'];

interface StepFuel { fuels: number[]; trapped: boolean; ceiling: number }
function sorterStepsAgainstTheirCeiling(ev: string, doc: string, document: JsonObject): StepFuel {
  const steps = Array.from({ length: WINDOW }, (_, k) => k);
  const answer = runShow(scenario(ev, doc, [
    showCall(doc, document),
    { call: 'deep_kinds', op: 'step_ceilings' },
    { call: 'deep_query', session: SESSION, doc, what: 'logic', items: [SORTER], steps },
  ]), 'the sorting game');
  expect(answer.ok, `deep-show run answers the sorting game's presentation and reads: ${answer.text.slice(0, 800)}`).toBe(true);
  presented(answer.replies[0], 'the sorting game');
  const ceilings = obj(answer.replies[1]?.['step_ceilings'], `deep_kinds' step ceilings: ${show(answer.replies[1])}`);
  const ceiling = num(obj(obj(ceilings[String(STEP_RATE)], `the ${STEP_RATE} Hz ceilings`)[SORTING_CLASS], `the ${SORTING_CLASS} ceilings at ${STEP_RATE} Hz`)['app'], 'the app ceiling');
  const read = obj(obj(answer.replies[2]?.['logic'], `the logic read: ${show(answer.replies[2])}`)[SORTER], 'the sorter\'s logic read');
  const fuels = arr(read['steps'], 'the sorter\'s steps').map((s, i) => num(obj(s, `steps[${i}]`)['fuel'], `the sorter's fuel at step ${i}`));
  return { fuels, trapped: isObject(read['trap']), ceiling };
}

describe(`${ID} on a game whose step is over its ceiling because one logic item sorts 10,000 rows every step, the frame_cost read ranks that item first among CPU rows`, () => {
  it(`${ID} the sorter is the first CPU row with its fuel, ahead of a logic item listed before it, and the rows' CPU times sum to the frame's CPU time within 5%`, async () => {
    const ev = evidence();
    const doc = DOC(2);
    const game = sortingGame(ev);
    const steps = sorterStepsAgainstTheirCeiling(ev, doc, game);
    expect(steps.trapped, 'the sorter runs every step within its fuel budget, never trapping').toBe(false);
    expect(steps.fuels.length, `the bake holds the sorter's ${WINDOW} steps of the window`).toBe(WINDOW);
    for (const [k, f] of steps.fuels.entries()) {
      expect(f, `step ${k}'s fuel passes the ${SORTING_CLASS} step ceiling at ${STEP_RATE} Hz (${steps.ceiling})`).toBeGreaterThan(steps.ceiling);
      expect(f, `step ${k}'s fuel is within the sorter's fuel budget`).toBeLessThanOrEqual(FUEL_BUDGET);
    }

    const reply = frameCostRead(ev, doc, game);
    await onlyOnTheReferenceMac(reply);
    const rows = rowsOf(reply);
    const cpuRows = rows.filter((r) => CPU_KINDS.includes(r.kind) && r.cpu_ms !== null);
    expect(cpuRows.length, `the read has CPU rows: ${show(reply['rows'])}`).toBeGreaterThan(0);
    const first = cpuRows[0]!;
    expect({ kind: first.kind, id: first.id }, `the first CPU row is the sorter, not ${first.kind} ${first.id} (the pacer comes before it in the document): ${show(cpuRows.slice(0, 4).map((r) => r.raw))}`)
      .toEqual({ kind: 'logic', id: SORTER });
    expect(cpuRows.some((r) => r.kind === 'logic' && r.id === PACER), `the pacer has a row of its own after the sorter: ${show(cpuRows.map((r) => r.id))}`).toBe(true);
    expect(first.fuel, `the sorter's row carries its fuel a step, the bake's ${steps.fuels[0]}: ${show(first.raw)}`).toBe(steps.fuels[0]);
    expect(reply['next'] ?? null, `the read's rows fit one page, so their sum is the whole frame's: ${show(reply)}`).toBeNull();

    const summed = rows.filter((r) => TOP_LEVEL_KINDS.includes(r.kind)).reduce((s, r) => s + (r.cpu_ms ?? 0), 0);
    const frame = frameCpuP50(reply);
    expect(frame, `the frame's CPU time: ${show(reply['frame'])}`).toBeGreaterThan(0);
    expect(Math.abs(summed - frame) / frame, `the rows' CPU times sum to ${summed} ms against the frame's ${frame} ms: within 5%`).toBeLessThanOrEqual(0.05);
  }, TIMEOUT);
});
