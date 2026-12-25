import { describe, expect, it } from 'vitest';
import { TIMEOUT, logicBin, prebuild } from '../190/helpers.ts';
import { COOLDOWN_S, chattyGraph } from './fixtures.ts';
import { AC, play, startsOf, type Start, type Use } from './helpers.ts';
import type { Act } from './programs.ts';

prebuild(() => { logicBin(); });

const RUNS = 20, SECONDS = 60;
const runs = (rate: number, use: Use): Start[][] => {
  const steps = SECONDS * rate, every = rate / 2;
  const acts = Array.from({ length: steps / every }, (_, i): Act => ({ step: i * every, do: 'situation', kind: 1, speaker: 0 }));
  return play(Array.from({ length: RUNS }, (_, seed) => ({ graph: chattyGraph(), acts, steps, rate, seed, use })), `${RUNS} chatty runs at ${rate} Hz on ${use}`, ['saying', 'said']).map((t) => startsOf(t));
};
const after = (faulty: (last: Start, next: Start) => boolean) => (all: Start[][]): { run: number; speaker: number; step: number }[] =>
  all.flatMap((starts, run) => starts.flatMap((s, i) => (i > 0 && faulty(starts[i - 1]!, s) ? [{ run, speaker: s.speaker, step: s.step }] : [])));
const saidTwice = after((last, next) => last.line === next.line);

describe(`${AC[3]} a bark row keeps its cooldown and its last line`, () => {
  for (const rate of [60, 120]) {
    it(`${AC[3]} at ${rate} Hz, over 20 seeded runs, a row with a 10 s cooldown plays at most once in any ${COOLDOWN_S * rate} steps and never says its last line again`, () => {
      const all = runs(rate, 'reference');
      expect(Math.min(...all.map((s) => s.length)), 'the row plays again in every run').toBeGreaterThan(1);
      expect(after((last, next) => next.step - last.step < COOLDOWN_S * rate)(all), 'no play comes inside the cooldown').toEqual([]);
      expect(saidTwice(all), 'no line is said twice in a row').toEqual([]);
    }, TIMEOUT);
  }

  it(`${AC[3]} a planted library that keeps no last line says one twice in a row and fails, naming the speaker and the step`, () => {
    const [first] = saidTwice(runs(60, 'keepsNoLast'));
    expect(first, 'some run says a line twice in a row').toBeDefined();
    expect([first!.speaker, first!.step % (COOLDOWN_S * 60)], 'the speaker, and a step the row may play at').toEqual([0, 0]);
  }, TIMEOUT);
});
