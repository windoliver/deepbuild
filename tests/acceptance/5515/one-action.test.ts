import { describe, expect, it } from 'vitest';
import { STEP, prebuild, same, useTemp } from '../541/helpers.ts';
import { useWeb } from '../541/web.ts';
import { A, asRead, down, oneContext, playWeb, readText, southPads, up, wanted, written, type Run, type Want } from './helpers.ts';

const AC3 = '#5515.6a3ac8b4';

prebuild('deep-show');
const temp = useTemp();
const web = useWeb();

const WHAT = 'two standard pads on A in one context, repeats off: pad 0 presses south at step 10 and lets go at 30, pad 1 presses at 20 and lets go at 40';
let live: Promise<Run> | null = null;
const theRun = (): Promise<Run> => (live ??= playWeb(web, temp, 'one-context', oneContext(), southPads([10, 20], [30, 40]), [], WHAT));

describe(`${AC3} two pads on one action`, () => {
  it(`${AC3} the two presses give two entries and each release exactly one entry at its own step`, async () => {
    const r = await theRun();
    const want: Want[] = [{ value: down(A), step: 10 }, { value: down(A), step: 20 }, { value: up(A), step: 30 }, { value: up(A), step: 40 }];
    const matches = r.moves.length === want.length && r.moves.every((e, i) => e.t === want[i]!.step * STEP && same(e.value, want[i]!.value));
    expect(matches, `the entries of moves are ${written(r.moves)}; want ${wanted(want)}`).toBe(true);
  });

  it(`${AC3} the recorded track replayed in the web player with the pads absent gives the recorded sequence of actions`, async () => {
    const r = await theRun();
    expect(r.recorded.length, `the run recorded entries of moves to replay: ${written(r.moves)}`).toBeGreaterThan(0);
    const again = await playWeb(web, temp, 'one-context', oneContext(), [], r.recorded, 'the recorded track, replayed with no pad connected');
    const recorded = r.moves.map((e) => ({ step: e.t / STEP, value: e.value }));
    const replayed = again.moves.map((e) => ({ step: e.t / STEP, value: e.value }));
    expect(replayed, `the replay's track holds ${written(again.moves)}; the run recorded ${written(r.moves)}`).toEqual(recorded);
    const sequence = r.moves.map(asRead);
    const observed = again.reads.map(({ tag, of, repeat }) => ({ tag, of, repeat }));
    expect(observed, `on replay the logic item reads ${again.reads.map(readText).join('; ') || 'nothing'}; the recorded sequence is ${sequence.map(readText).join('; ')}`).toEqual(sequence);
    expect(again.reads, `on replay the logic item reads ${again.reads.map(readText).join('; ') || 'nothing'}; in the run it read ${r.reads.map(readText).join('; ') || 'nothing'}`).toEqual(r.reads);
  });
});
