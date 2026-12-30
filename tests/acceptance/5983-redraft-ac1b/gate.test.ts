import { describe, expect, it } from 'vitest';
import {
  TIMEOUT, baseDrive, baseStage, canon, driveBin, keepPiece, lockPlay, logicBin, playtestSpec, prebuild, runCheck, runsOf, shown, stage, stepped, word,
  type Obj, type Result, type Stage,
} from '../6001/stage.ts';
import { NAME, PLANT, PLANT_RUNS, RUNS, SEED, WRONG_ARRAYS, checksThatReadSelf, ifaceWithSelf, jumperInput, pieceWhoseLastUnitPlays } from './fixtures.ts';

prebuild(() => { logicBin(); driveBin('debug'); baseDrive(); });

const oneUnit = (): string => keepPiece('one unit', () => pieceWhoseLastUnitPlays(1));
const secondOfTwo = (): string => keepPiece('the second of two units', () => pieceWhoseLastUnitPlays(2));
const playtestOf = async (at: string, self: number | string, runs: number): Promise<Obj> =>
  playtestSpec(jumperInput(at, await lockPlay(ifaceWithSelf(self)), runs));

function gateFailures(r: Result, playsThatStepped: number, path: string, is: string): string[] {
  const named = r.failures.some((f) => f.message.startsWith('play.missing') && (word(NAME).test(f.message) || word(path).test(f.message)));
  return [
    ...(r.outcome === 'passed' ? [`${NAME} names ${path}, ${is}, and the check passed`] : []),
    ...(named ? [] : [`${NAME} names ${path}, ${is}, and no play.missing failure names it: ${shown(r)}`]),
    ...(r.testsRun === 0 && playsThatStepped === 0 ? [] : [`${NAME} names ${path}, ${is}, and runs started: ${r.testsRun} counted, ${playsThatStepped} plays stepped`]),
  ];
}

async function playedTracks(s: Stage, at: string, spec: Obj): Promise<{ r: Result; tracks: { seed: number; track: unknown; entries: string; wrote: boolean }[] }> {
  const from = s.pool.log.length;
  const r = await runCheck(s.hub, spec);
  const tracks = runsOf(s, at, from, RUNS, SEED).map(({ seed, run }) => ({
    seed, track: run['track'], entries: canon(run['entries'] ?? null), wrote: Array.isArray(run['entries']) && run['entries'].length > 0,
  }));
  return { r, tracks };
}

describe('#5983.e2fb74e3 the side form takes self as a number or as an i32 array of count 1', () => {
  it('#5983.e2fb74e3 a self that names an f64 array, or an i32 array of count 2, fails the playtest, side.feel and controls.agree with play.missing before any run, naming the name, and a self of the number 1 plays the jumper\'s gap course with the merge base\'s tracks', async () => {
    const head = await stage();
    for (const { path, is } of WRONG_ARRAYS) {
      for (const spec of checksThatReadSelf(await playtestOf(oneUnit(), path, RUNS))) {
        const from = head.pool.log.length;
        const r = await runCheck(head.hub, spec);
        expect(gateFailures(r, stepped(head, from).length, path, is), `${String(spec['kind'])} is refused before any run`).toEqual([]);
      }
    }
    const at = secondOfTwo();
    const spec = await playtestOf(at, 1, RUNS);
    const now = await playedTracks(head, at, spec);
    const then = await playedTracks(await baseStage(), at, spec);
    expect([now.r.outcome, now.r.testsRun, now.tracks.length], `with self 1 the jumper takes unit 1 through the gap course in ${RUNS} runs: ${shown(now.r)}`).toEqual(['passed', RUNS, RUNS]);
    expect(now.tracks.every((t) => t.wrote), 'every run holds the jumper\'s entries, so the tracks compared are not empty').toBe(true);
    expect(now.tracks, `the tracks are the merge base's: ${shown(then.r)}`).toEqual(then.tracks);
  }, TIMEOUT);

  it(`#5983.e2fb74e3 planted side-self-takes-any-number: a gate that takes any number array and reads its first element lets the runs start, and the gate's judge fails it, naming the name`, async () => {
    const planted = await stage(PLANT);
    for (const { path, is } of WRONG_ARRAYS) {
      const from = planted.pool.log.length;
      const r = await runCheck(planted.hub, await playtestOf(oneUnit(), path, PLANT_RUNS));
      const started = stepped(planted, from).length;
      expect(started, `the planted gate takes ${path}, ${is}, and lets the runs start: ${shown(r)}`).toBeGreaterThan(0);
      expect(gateFailures(r, started, path, is).join(' | '), 'the judge fails the planted gate, naming the name').toMatch(word(NAME));
    }
  }, TIMEOUT);
});
