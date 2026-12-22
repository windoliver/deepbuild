import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import {
  CRITERION, HUNG_TEST_MS, RECORDING, WEB_PASSES_FROM_FUEL, bakedFuels, budgetVerdicts, busiest, figureCeilingsWithRoomBetween, fittingPieceProblems,
  heaviestShareWithin, pieceOf, platform, sharesWith, stepBetweenProblems, type Busiest, type Ceilings, type Failure, type FuelByStep,
} from './driver.ts';
import { type JsonObject } from './programs.ts';

interface Sized { ceilings: Ceilings; piece: JsonObject; fuel: FuelByStep; heavy: Busiest }
const sized: Partial<Record<'between' | 'fitting', Sized>> = {};

function pieceSizedTo(which: 'between' | 'fitting'): Sized {
  const kept = sized[which];
  if (kept !== undefined) return kept;
  const ceilings = figureCeilingsWithRoomBetween();
  const target = which === 'between' ? Math.floor((ceilings.web + ceilings.app) / 2) : ceilings.web;
  const piece = pieceOf(sharesWith(heaviestShareWithin(target, ceilings.hz)), ceilings.hz);
  const [fuel] = bakedFuels([piece]) as [FuelByStep];
  return (sized[which] = { ceilings, piece, fuel, heavy: busiest(fuel) });
}

function expectNoProblems(problems: readonly string[], what: string): void {
  expect(problems, `${what}: ${problems.length} found\n  ${problems.join('\n  ')}\n`).toEqual([]);
}

it(`${CRITERION} with on [app, web], a figure's step whose bake fuel lies between the web and app step ceilings deep_kinds publishes passes on the app and fails on the web alone, naming the step, the host web and the ceiling`, () => {
  const { ceilings, piece, fuel, heavy } = pieceSizedTo('between');
  expect(heavy.fuel, `the bake's busiest step, ${heavy.step}, lies above the web ceiling at ${ceilings.hz} Hz`).toBeGreaterThan(ceilings.web);
  expect(heavy.fuel, `the bake's busiest step, ${heavy.step}, lies within the app ceiling at ${ceilings.hz} Hz`).toBeLessThanOrEqual(ceilings.app);
  const others = Object.entries(fuel).filter(([step, f]) => Number(step) !== heavy.step && f > ceilings.web);
  expect(others, 'every other step of the bake fits the web ceiling').toEqual([]);
  const [app, both] = budgetVerdicts(piece, [['app'], ['app', 'web']]);
  expectNoProblems(stepBetweenProblems(app!, both!, heavy, ceilings), 'logic.budget of the step between the ceilings');
}, HUNG_TEST_MS);

it(`${CRITERION} the bake's fuel and the web failure are the same on macOS and Linux: both equal the recording made on Linux at #5771's load units`, () => {
  const recorded = JSON.parse(readFileSync(RECORDING, 'utf8')) as { commit: string; platform: { os: string; arch: string }; hz: number; shares: number[]; fuel: FuelByStep; failures: Failure[] };
  const here = platform();
  const piece = pieceOf(recorded.shares, recorded.hz);
  const [fuel] = bakedFuels([piece]);
  const said = `on ${here.os} ${here.arch}, against the recording made on ${recorded.platform.os} ${recorded.platform.arch} at ${recorded.commit.slice(0, 10)}`;
  expect(fuel, `the bake's fuel a step ${said}`).toEqual(recorded.fuel);
  const [both] = budgetVerdicts(piece, [['app', 'web']]);
  expect(both!.verdict, `logic.budget on [app, web] ${said}`).toBe('FAIL');
  expect(both!.failures, `logic.budget's failures on [app, web] ${said}`).toEqual(recorded.failures);
  expect(recorded.failures.map((f) => f.host), 'the recording holds the one web failure').toEqual(['web']);
}, HUNG_TEST_MS);

it(`${CRITERION} a figure whose steps all fit both ceilings, its busiest sized to the web ceiling, passes on the app and reads BLOCKED on the web with one ask, never PASS from fuel alone`, () => {
  const { ceilings, piece, heavy } = pieceSizedTo('fitting');
  expect(heavy.fuel, `the bake's busiest step, ${heavy.step}, fits the web ceiling at ${ceilings.hz} Hz`).toBeLessThanOrEqual(ceilings.web);
  expect(ceilings.web, 'and so fits the app ceiling').toBeLessThan(ceilings.app);
  const [app, both] = budgetVerdicts(piece, [['app'], ['app', 'web']]);
  expectNoProblems(fittingPieceProblems(app!, both!), 'logic.budget of the piece whose steps all fit');
}, HUNG_TEST_MS);

it(`${CRITERION} the planted logic.budget that passes the web part from fuel alone reads PASS on the piece that fits, and fails this criterion, naming the host web`, () => {
  const { piece } = pieceSizedTo('fitting');
  const [app, both] = budgetVerdicts(piece, [['app'], ['app', 'web']], WEB_PASSES_FROM_FUEL);
  expect(both!.verdict, `--planted ${WEB_PASSES_FROM_FUEL} on [app, web]`).toBe('PASS');
  const problems = fittingPieceProblems(app!, both!);
  expect(problems.some((p) => p.includes('reads PASS on the host web')), `the judge that passes the work fails the planted one, naming the host web; it found:\n  ${problems.join('\n  ')}\n`).toBe(true);
}, HUNG_TEST_MS);
