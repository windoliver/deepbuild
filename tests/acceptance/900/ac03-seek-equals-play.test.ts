import { describe, expect, it } from 'vitest';
import { TYPED, findDoc } from './fixtures.ts';
import {
  AC, DOC, STEP, TIMEOUT, Script, binOf, none, prebuild, presented, rankFailures, rankedAtEntries, rowsOf, runShow, scenario, show, textEntry, useTemp,
  type JsonObject, type JsonValue,
} from './helpers.ts';

prebuild();
const temp = useTemp();
const THIRD = TYPED[2]!;
const PLAY_EVERY = 6;

interface Evaluated { rows: JsonValue; dataHash: JsonValue }
function evaluatedOf(reply: JsonObject, what: string): Evaluated {
  return { rows: rowsOf(reply, 'places', what).map((r) => ({ key: r.key, ...r.values })), dataHash: reply['data_hash'] ?? null };
}
function runTo(steps: number[], what: string): Evaluated[] {
  const s = new Script();
  const shown = s.present(DOC(3), findDoc('typed'));
  s.track(DOC(3), TYPED.map((e, i) => textEntry(e.step * STEP, i, e.query)));
  const evals = steps.map((k) => s.eval(DOC(3), k * STEP, { rows: { places: ['rank'] }, dataHash: true }));
  const r = runShow(binOf(), scenario(temp(), [DOC(3)], s.calls), what);
  presented(r[shown]!, what);
  return evals.map((i, n) => evaluatedOf(r[i]!, `${what}, at step ${steps[n]}`));
}
function playedToThird(): Evaluated {
  const steps = [...new Set([...Array.from({ length: THIRD.step / PLAY_EVERY + 1 }, (_, k) => k * PLAY_EVERY), THIRD.step])].sort((a, b) => a - b);
  return runTo(steps, 'AC3 played from 0 to the third entry').at(-1)!;
}

describe(`${AC[3]} five typed entries rank at their flicks, and a seek gives what playing gives`, () => {
  it(`${AC[3]} the rank column at each of "c", "ch", "cha", "chan" and "chang"'s flick equals the fixture's`, () => {
    const ranked = rankedAtEntries(binOf(), temp(), DOC(3), findDoc('typed'), TYPED, 'AC3 the five entries of q');
    none(ranked.flatMap((r, i) => rankFailures(r, TYPED[i]!.ranked, `AC3 at step ${TYPED[i]!.step}`)), 'AC3 the five entries');
  }, TIMEOUT);

  it(`${AC[3]} seeking to the third entry, from the fifth, gives the same evaluated data as playing to it`, () => {
    const [, sought] = runTo([TYPED[4]!.step, THIRD.step], 'AC3 a seek from the fifth entry back to the third');
    const play = playedToThird();
    expect(Array.isArray(play.rows) && play.rows.length > 0, `AC3 playing to "cha" draws its matches: ${show(play.rows)}`).toBe(true);
    expect(sought!.rows, 'AC3 the rows and rank column sought at "cha" equal those played to it').toEqual(play.rows);
    expect(sought!.dataHash, 'AC3 the evaluated-data hash sought at "cha" equals the one played to it').toEqual(play.dataHash);
  }, TIMEOUT);
});
