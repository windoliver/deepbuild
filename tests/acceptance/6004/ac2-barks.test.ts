import { describe, expect, it } from 'vitest';
import { TIMEOUT, logicBin, prebuild } from '../190/helpers.ts';
import { SPEECH, interruptedGraph, sixteenLineGraph } from './fixtures.ts';
import { AC, droppedAt, play, startsOf, type Trace, type Use } from './helpers.ts';
import type { Act } from './programs.ts';

prebuild(() => { logicBin(); });

const at = (seconds: number, rate: number): number => Math.round(seconds * rate);
const interrupted = (rate: number, use: Use): Trace => play([{
  graph: interruptedGraph(), rate, steps: at(6, rate), use,
  acts: [
    { step: 0, do: 'talk', node: 0 },
    { step: at(1, rate), do: 'situation', kind: SPEECH.urgentKind, speaker: 0 },
    { step: at(1, rate), do: 'situation', kind: SPEECH.idleKind, speaker: 0 },
  ],
}], `the interrupted line at ${rate} Hz on ${use}`)[0]!;
const cuts = (t: Trace): { speaker: number; step: number }[] => startsOf(t).filter((s, i, all) => i > 0 && s.step < all[i - 1]!.end).map(({ speaker, step }) => ({ speaker, step }));

const POSTS = 8, GAP = 120, POSTED_STEPS = POSTS * GAP + 60;
const posted = (late: number, seed: number, use: Use): Trace => {
  const acts = Array.from({ length: POSTS }, (_, i): Act => ({ step: 10 + GAP * i + late, do: 'situation', kind: 1, speaker: 0 }));
  return play([{ graph: sixteenLineGraph(), acts, steps: POSTED_STEPS, seed, use }], `${POSTS} situations posted ${late} steps late on ${use}`)[0]!;
};
const linesOf = (t: Trace): number[] => startsOf(t).map((s) => s.line);
const moved = (onTime: number[], late: number[]): number[] => onTime.flatMap((line, situation) => (late[situation] === line ? [] : [situation]));

describe(`${AC[2]} a speaker's lines wait for one another, and a situation's line is its own`, () => {
  for (const rate of [60, 120]) {
    it(`${AC[2]} at ${rate} Hz the priority-200 line starts at 4.0 s, step ${4 * rate}, and the priority-50 one is dropped at 2.0 s and counted once`, () => {
      const t = interrupted(rate, 'reference');
      expect(startsOf(t).map(({ step, line }) => ({ step, line })), 'the speaker\'s lines and the steps they start').toEqual([{ step: 0, line: SPEECH.line }, { step: 4 * rate, line: SPEECH.urgent }]);
      expect(cuts(t), 'no line starts over an unfinished one').toEqual([]);
      const counts = t.head.map((_, step) => droppedAt(t, step));
      expect([counts.indexOf(1), Math.max(...counts), counts.at(-1)], 'the step the drop is counted, and the count to the end').toEqual([2 * rate, 1, 1]);
    }, TIMEOUT);
  }

  it(`${AC[2]} a planted library that cuts the playing line starts the new one at 1.0 s and fails, naming the speaker and the step`, () => {
    expect(cuts(interrupted(60, 'cutsLine'))[0], 'the first line started over another').toEqual({ speaker: 0, step: 60 });
  }, TIMEOUT);

  it(`${AC[2]} a situation posted one step later picks the same line, and another run's seed picks others`, () => {
    const lines = linesOf(posted(0, 1, 'reference'));
    expect(lines.length, 'every situation is said').toBe(POSTS);
    expect(moved(lines, linesOf(posted(1, 1, 'reference'))), 'no situation picks another line').toEqual([]);
    expect(moved(lines, linesOf(posted(0, 2, 'reference'))).length, 'the pick follows the run\'s seed').toBeGreaterThan(0);
  }, TIMEOUT);

  it(`${AC[2]} a planted pick from the step's seed picks another line one step later and fails, naming the situation`, () => {
    const lines = linesOf(posted(0, 1, 'picksByStep'));
    expect(lines.length, 'every situation is said').toBe(POSTS);
    const named = moved(lines, linesOf(posted(1, 1, 'picksByStep')));
    expect(named.length, `the situations whose line moved: ${JSON.stringify(named)}`).toBeGreaterThan(0);
  }, TIMEOUT);
});
