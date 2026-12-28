import { describe, expect, it } from 'vitest';
import { AC, RUNS, SEED, STRONG, WEAK, WIN, WIN_BAND, fighter, waveArena, type Arena } from './fixtures.ts';
import { TIMEOUT, botEntries, fighterRuns, isFire, keep, locked, logicBin, playtest, prebuild, shown, stage, won, word, type Stage } from './helpers.ts';

prebuild(() => { logicBin(); });

const SPAN = 30 * 60;
const BOTS = [fighter(STRONG, { share: { win: [...WIN_BAND] } }), fighter(WEAK, { expect: { win: 'miss' } })];

async function waves(s: Stage, arena: Arena) {
  const { at, b } = await keep(arena);
  const from = s.plays.length;
  const r = await playtest(s, { piece: at, bots: BOTS, runs: RUNS, seed: SEED, span: { steps: SPAN }, goals: WIN, play: await locked(b) });
  const [strong, weak] = [fighterRuns(s, at, from, RUNS, Number(STRONG['reaction'])), fighterRuns(s, at, from, RUNS, Number(WEAK['reaction']))];
  expect([strong.length, weak.length], `the replica played 20 runs of each fighter: ${shown(r)}`).toEqual([RUNS, RUNS]);
  return { r, strong: strong.map((x) => won(x.run.reply)), weak: weak.map((x) => won(x.run.reply)), fired: strong.map((x) => botEntries(x.run.reply).some(isFire)) };
}

describe(`${AC[4]} a strong fighter's share and a weak one's expectation show the wave arena can be won and lost`, () => {
  it(`${AC[4]} over 3 waves of 4, 6 and 8 enemies, the fighter with reaction 0.25 s and error 1.5° reaches wave >= 3 && enemies_alive == 0 in at least 14 of 20 runs, and the one with reaction 1.0 s and error 10° misses it in all 20, so both its band and its expectation hold`, async () => {
    const { r, strong, weak } = await waves(await stage(), waveArena());
    expect(strong.filter(Boolean).length, `the strong fighter wins at least 14 of its first 20 runs: ${JSON.stringify(strong)}`).toBeGreaterThanOrEqual(14);
    expect(weak.filter(Boolean).length, `the weak fighter wins none of its 20 runs: ${JSON.stringify(weak)}`).toBe(0);
    expect([r.outcome, r.failures.map((f) => f.message)], `the playtest holds share {win: [0.7, 1.0]} and expect {win: miss}: ${shown(r)}`).toEqual(['passed', []]);
  }, TIMEOUT);

  it(`${AC[4]} a planted piece whose fire action does nothing fails the strong fighter's share, naming the band`, async () => {
    const { r, strong, fired } = await waves(await stage(), waveArena({ damage: 0 }));
    expect([fired.every(Boolean), strong.filter(Boolean).length], 'the strong fighter fires in each run and, with fire doing nothing, wins none').toEqual([true, 0]);
    const band = r.failures.find((f) => f.test === 'bot 0' && f.message.startsWith('playtest.band'));
    expect(band && word('win').test(band.message) && band.message.includes(`[${WIN_BAND[0]}, ${WIN_BAND[1]}]`), `the playtest fails playtest.band on bot 0, naming the band win [0.7, 1]: ${shown(r)}`).toBe(true);
  }, TIMEOUT);

  it(`${AC[4]} a planted piece whose player never loses hp fails the weak fighter's expectation, naming the first run that reached the goal`, async () => {
    const { r, weak } = await waves(await stage(), waveArena({ hurts: false }));
    const first = weak.indexOf(true);
    expect(first, `with no hp lost the weak fighter wins some run: ${JSON.stringify(weak)}`).toBeGreaterThanOrEqual(0);
    const expectation = r.failures.find((f) => f.message.startsWith('playtest.expect'));
    expect(expectation && [expectation.test, word(`bot 1 run ${first}`).test(expectation.message)], `the playtest's first playtest.expect failure names bot 1's run ${first}: ${shown(r)}`).toEqual([`bot 1 run ${first}`, true]);
  }, TIMEOUT);
});
