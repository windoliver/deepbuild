import { expect, it } from 'vitest';
import { canonical, heldOutSeeds, holdToInput, mislisted, runSeed, unplayed, type Played, type Running } from '../src/plays.js';

const bundle = { export: { target: 'web', fallback: 'tour_only' } };
const refusal = (what: string): string => `deep.canvas.play: the ${what} isn't the one test/player's check input gives`;

it('a play\'s subject and play interface are the ones its check\'s input gives, or the play is refused, naming which', () => {
  expect(() => holdToInput('test/player', { subject: { export: { fallback: 'tour_only', target: 'web' } }, play: { turn: 'maze.turn' } }, { subject: bundle, play: { turn: 'maze.turn' } })).not.toThrow();
  expect(() => holdToInput('test/player', { subject: bundle }, {})).toThrow(refusal('subject'));
  expect(() => holdToInput('test/player', { subject: { export: { target: 'web', fallback: 'page' } } }, { subject: bundle })).toThrow(refusal('subject'));
  expect(() => holdToInput('test/player', { play: { turn: 'maze.turns' } }, { play: { turn: 'maze.turn' } })).toThrow(refusal('play interface'));
});

const bot = { policy: { keys: {} } };
const input = { seed: 7, runs: 1, held_out: 2, bots: [bot] };
const heldOut = heldOutSeeds(59, input);
const playOf = (seed: number): Played => ({ seed, bot: canonical(bot), track: `track ${seed}`, values: true, from: undefined, first: 0 });
const running: Running = { input, heldOut, tracks: new Set(), played: [runSeed(7, 0), ...heldOut].map(playOf) };
const listing = (seeds: number[]) => ({
  outcome: 'passed' as const, testsRun: 3, failures: [], evidence: running.played.map((p) => p.track), read: [], mask: null,
  held_out: seeds.map((seed, i) => ({ bot: 0, seed, track: `track ${heldOut[i]}` })),
});

it('a gate run\'s list names each held-out seed with the track that seed played, or it fails playtest.replay, naming the run', () => {
  expect(mislisted(running, listing(heldOut))).toEqual([]);
  expect(mislisted(running, listing([heldOut[0]!, heldOut[0]!]))).toEqual([{ test: 'bot 0 held-out run 1', message: expect.stringMatching(new RegExp(`^playtest\\.replay: bot 0 held-out run 1: its result lists seed ${heldOut[0]}, .*seed ${heldOut[1]}$`)) }]);
});

it('a pass that leaves a held-out run out of its list is refused, naming the run', () => {
  expect(unplayed(running, listing(heldOut))).toEqual([]);
  expect(unplayed(running, listing(heldOut.slice(0, 1)))).toEqual([`bot 0 held-out run 1 (seed ${heldOut[1]}) in its held_out list`]);
});
