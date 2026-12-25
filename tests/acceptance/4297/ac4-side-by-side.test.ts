import { describe, expect, it } from 'vitest';
import { GOAL } from './maze.ts';
import { AC, DOC, TIMEOUT, frameBot, macOnly, openHub, playtest, show, textsNamed, told, valuesBot, walkingBot, wayOutStep, type Hub, type Obj, type Result } from './helpers.ts';

const RUNS = 5;
const SEED = 4298;
const OPEN_STARTS = 3;

const NOT_THE_REPORT = ['outcome', 'testsRun', 'failures', 'evidence', 'read', 'mask', 'runs', 'held_out', 'at_once', 'at_once_why'];
function reportsOf(hub: Hub, result: Result): string[] {
  const own = Object.entries(result).filter(([field]) => !NOT_THE_REPORT.includes(field))
    .map(([field, v]) => (field === 'readout' ? (v as string[]).join('\n') : JSON.stringify({ [field]: v })));
  return [...own, ...textsNamed(hub, result).map(({ text }) => text)].filter((text) => text.includes(GOAL.name)).map((text) => text.replace(/\b(none|no|zero)\b/gi, '0'));
}

const LABEL = { values: '(?<![a-z])values(?![a-z])|(?<![a-z])bot\\W{0,3}1(?!\\d)', frame: '(?<![a-z])frames?(?![a-z])|(?<![a-z])bot\\W{0,3}2(?!\\d)' };
const labels = new RegExp(`${LABEL.values}|${LABEL.frame}`, 'gi');
const BESIDE = 'and|beside|against|versus|vs|while|but';
const CUTS = [new RegExp(`(?=${LABEL.values}|${LABEL.frame})`, 'i'), new RegExp(`[;\\n|}]|\\b(?:${BESIDE})\\b`, 'i'), new RegExp(`[,;\\n|}]|\\b(?:${BESIDE})\\b`, 'i')];
const numbersIn = (text: string): number[] => [...text.replace(labels, ' ').matchAll(/(?<![\w.])\d+(?![\w.]*\w)/g)].map(([n]) => Number(n));
const countsBy = (bot: 'values' | 'frame', text: string, cut: RegExp): number[] => {
  const other = bot === 'values' ? 'frame' : 'values';
  return text.split(cut).filter((part) => new RegExp(LABEL[bot], 'i').test(part) && !new RegExp(LABEL[other], 'i').test(part)).flatMap(numbersIn);
};
const holdsBoth = (text: string, values: number, frame: number): boolean => (text.match(labels)
  ? CUTS.some((cut) => countsBy('values', text, cut).includes(values) && countsBy('frame', text, cut).includes(frame))
  : String(numbersIn(text).filter((n) => n !== RUNS).slice(-2)) === String([values, frame]));

const wayOuts = ({ runs }: Result, bots: number): number[] => Array.from({ length: bots }, (_, b) => runs.filter((run) => String(run['test']).startsWith(`bot ${b} `) && wayOutStep(run) !== undefined).length);

describe(`${AC[4]} a frame bot beside a values bot`, () => {
  it(`${AC[4]} on the twin whose exit has the floor's color the values bot gets out as before and the frame bot doesn't, the report holds both counts, and the outcome is the one without the frame bot`, async () => {
    macOnly();
    const hub = await openHub();
    const play = async (doc: string, bots: Obj[]): Promise<Result> => (await hub.check(playtest(bots, { piece: `${doc}@1`, runs: RUNS, seed: SEED, piece_seed: 'run' }))).result;
    const both = [walkingBot, valuesBot(), frameBot()];
    const [clean, twin, without] = [await play(DOC.clean, both), await play(DOC.twin, both), await play(DOC.twin, both.slice(0, 2))];
    expect(wayOuts(clean, 3), `on the fixture each bot gets out of each open start: ${told(clean)}`).toEqual([OPEN_STARTS, OPEN_STARTS, OPEN_STARTS]);
    expect(wayOuts(twin, 3), `on the twin only the frame bot doesn't: ${told(twin)}`).toEqual([OPEN_STARTS, OPEN_STARTS, 0]);
    for (const { what, result, frame } of [{ what: 'the fixture', result: clean, frame: OPEN_STARTS }, { what: 'the twin', result: twin, frame: 0 }]) {
      const reports = reportsOf(hub, result);
      expect(reports.some((text) => holdsBoth(text, OPEN_STARTS, frame)), `${what}'s report holds the values bot's ${OPEN_STARTS} and the frame bot's ${frame} for ${GOAL.name}: ${show(reports)}`).toBe(true);
    }
    expect([twin.outcome, twin.failures], 'the check with the frame bot').toEqual([without.outcome, without.failures]);
    expect(without.outcome, told(without)).toBe('passed');
    expect(hub.refused, 'no other call').toEqual([]);
  }, TIMEOUT);
});
