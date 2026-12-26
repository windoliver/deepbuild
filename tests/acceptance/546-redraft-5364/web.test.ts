import { existsSync, readFileSync } from 'node:fs';
import { arch, platform } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import {
  APP_120_4MS, TEST_MS, WEB_120_4MS, bakeRows, blocked, brief, budgetCall, budgetOf, ceilingFailures, countFor, expectNoProblems, expectProblemNaming,
  fuelPerLoop, isObject, logicAnswers, loopParams, loops, pieceOf, stepCeilings, type Budget,
} from './deep.ts';

const ID = '#546.73b1f110';
const RECORDED = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'linux-arm64.json');

function webProblems(b: Budget): string[] {
  const out: string[] = [];
  if (b.verdict === 'PASS') out.push(`logic.budget reads PASS on host web from the bake's fuel alone, before the web player's timed run`);
  if (b.verdict !== 'BLOCKED') out.push(`logic.budget reads ${b.verdict} for steps that fit both ceilings; host web stays BLOCKED until the player's timed run`);
  if (!b.blocked.some((x) => x['host'] === 'web')) out.push(`logic.budget names no ask for host web: ${brief(b.blocked)}`);
  if (b.failures.length) out.push(`logic.budget fails steps that fit both ceilings: ${brief(b.failures)}`);
  return out;
}

function figureAt120(stepFuel: number): ReturnType<typeof pieceOf> {
  const cal = fuelPerLoop();
  return pieceOf({ heavy: { program: loops({ step: [1_000, countFor(stepFuel, cal), 1_000] }), params: loopParams(120) } }, { seed: 5364, class: 'figure' });
}

it(`${ID} with on [app, web], a figure step at 120 Hz whose fuel lies between the web and app step ceilings passes on the app and fails on the web, naming the step, the host web and the ceiling, as the Linux recording holds`, () => {
  const table = stepCeilings();
  expect(table['120']?.['figure'], 'the figure class\'s 120 Hz ceilings are the formula\'s 7,614,213 in the app and 7,537,688 on the web').toEqual({ app: APP_120_4MS, web: WEB_120_4MS });
  const piece = figureAt120(Math.floor((WEB_120_4MS + APP_120_4MS) / 2));
  const [baked, both, appOnly] = logicAnswers([{ call: 'bake', piece, track: [], steps: 3 }, budgetCall(piece, 3, ['app', 'web']), budgetCall(piece, 3, ['app'])]);
  const fuel = bakeRows(baked!, 'heavy', 'the figure bake').find((r) => r.step === 1)!.fuel;
  expect(fuel > WEB_120_4MS && fuel <= APP_120_4MS, `step 1's fuel ${fuel} lies between the web's and the app's ceilings`).toBe(true);
  const b = budgetOf(both!, 'logic.budget on [app, web]');
  expect(b.verdict, 'logic.budget on [app, web] reads FAIL').toBe('FAIL');
  const failures = ceilingFailures(b);
  expect(failures, 'its one ceiling failure names the step, the host web and the web\'s ceiling').toEqual([{ item: 'heavy', step: 1, host: 'web', fuel, ceiling: WEB_120_4MS }]);
  expect(budgetOf(appOnly!, 'logic.budget on [app]').verdict, 'the same bake passes on the app').toBe('PASS');
  if (!existsSync(RECORDED)) blocked(`no recording at ${RECORDED} to compare with; this run's failures on ${platform()}/${arch()}: ${JSON.stringify(failures)}`);
  const recorded = JSON.parse(readFileSync(RECORDED, 'utf8')) as unknown;
  expect(isObject(recorded) && recorded['failures'], `the failures equal the ones recorded on Linux arm64 from the bake's fuel alone (this run: ${platform()}/${arch()})`).toEqual(failures);
}, TEST_MS);

it(`${ID} a piece whose steps fit both ceilings reads BLOCKED on the web until the player's timed run, and a logic.budget that passes the web from fuel alone fails naming the host`, () => {
  const piece = figureAt120(7_000_000);
  const [both] = logicAnswers([budgetCall(piece, 3, ['app', 'web'])]);
  const b = budgetOf(both!, 'logic.budget on [app, web] of steps that fit');
  expectNoProblems(webProblems(b), 'logic.budget of steps under both ceilings');
  expectProblemNaming(webProblems({ ...b, verdict: 'PASS', blocked: [] }), ['host web'], 'a planted logic.budget that passes the web part from fuel alone');
}, TEST_MS);
