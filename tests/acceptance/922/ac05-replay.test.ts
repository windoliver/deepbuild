import { describe, expect, it } from 'vitest';
import { canon } from '../184/helpers.ts';
import { AC, RUNS, SEED, STRONG, UNLISTED, WIN, fighter, rangeArena, waveArena } from './fixtures.ts';
import {
  DRIVE_PLANTS, TIMEOUT, botEntries, fighterRuns, isFire, fireStamps, firesStampedIn, fuelDiffering, keep, locked, logicBin, none, ownPlay, planted, playtest, policyOf, prebuild, shown, stage, word,
  type Obj, type Stage,
} from './helpers.ts';

prebuild(() => { logicBin(); });

const RATE = 60;
const SPAN = 15 * RATE;
const [FROM, TO] = [UNLISTED[0] + 1, UNLISTED[1] + 1];
const sent = (e: Obj): string => canon({ t: e['t'], control: e['control'], value: e['value'], writer: e['writer'] });

async function listing(s: Stage) {
  const { at, b } = await keep(rangeArena({ unlisted: UNLISTED }));
  const from = s.plays.length;
  const r = await playtest(s, { piece: at, bots: [fighter()], runs: 2, seed: SEED, span: { steps: 8 * RATE }, play: await locked(b) });
  const runs = fighterRuns(s, at, from, 2);
  expect(runs.length, `the replica played both runs of the fighter: ${shown(r)}`).toBe(2);
  return runs;
}

describe(`${AC[5]} every fighter run replays from its track alone, costs the piece no fuel and fires only while the piece lists fire`, () => {
  it(`${AC[5]} every fighter run replays without the bot to the same full-state hashes at every checkpoint, and its logic fuel at each step equals that of a policy bot sending the same entries`, async () => {
    const s = await stage();
    const { at, b } = await keep(waveArena());
    const from = s.plays.length;
    const r = await playtest(s, { piece: at, bots: [fighter(STRONG)], runs: RUNS, seed: SEED, span: { steps: SPAN }, goals: WIN, play: await locked(b) });
    const runs = fighterRuns(s, at, from, RUNS);
    expect(runs.filter((x) => botEntries(x.run.reply).some(isFire)).map((x) => x.i), `each of the ${RUNS} runs holds the fighter's fire entries: ${shown(r)}`).toEqual(Array.from({ length: RUNS }, (_, i) => i));
    expect([r.testsRun, r.failures.filter((f) => f.message.startsWith('playtest.replay')).map((f) => f.message)], `the playtest counts ${RUNS} runs and no replay differs: ${shown(r)}`).toEqual([RUNS, []]);
    for (const x of runs) {
      expect(x.replay && x.replay.call['bot'], `run ${x.i} is played again from its track with no bot`).toBeUndefined();
      const [ours, theirs] = [x.run.reply['checkpoints'] as Obj[], x.replay!.reply['checkpoints'] as Obj[]];
      expect(ours.length, `run ${x.i} records checkpoints`).toBeGreaterThan(0);
      expect([canon(theirs), x.replay!.reply['final']], `run ${x.i}'s replay reaches the same full-state hash at every checkpoint and at the end`).toEqual([canon(ours), x.run.reply['final']]);
      const policy = await ownPlay(s.pool, at, { seed: x.seed, span: { steps: SPAN }, bot: policyOf(botEntries(x.run.reply)), values: [], frames: [], play: x.run.call['play'] });
      expect(botEntries(policy).map(sent), `run ${x.i}: the policy bot sends the fighter's entries`).toEqual(botEntries(x.run.reply).map(sent));
      none(fuelDiffering(x.run.reply['fuel'], policy['fuel']), `run ${x.i}: the logic fuel at each step equals the policy bot's`);
    }
  }, TIMEOUT);

  it(`${AC[5]} in a piece that lists its fire action at every step but 200 to 260, the track holds no fire entry stamped at steps 201 to 261`, async () => {
    for (const x of await listing(await stage())) {
      const fires = fireStamps(x.run.reply, RATE);
      expect([fires.some((k) => k < FROM), fires.some((k) => k > TO)], `run ${x.i}: the fighter fires before step ${FROM} and after step ${TO}`).toEqual([true, true]);
      none(firesStampedIn(x.run.reply, RATE, FROM, TO), `run ${x.i}: no fire entry is stamped at steps ${FROM} to ${TO}`);
    }
  }, TIMEOUT);

  it(`${AC[5]} a planted fighter that ignores the listing writes a fire entry stamped in those steps and fails, naming the entry`, async () => {
    const [x] = await listing(await planted(DRIVE_PLANTS.ignoresListing));
    const said = firesStampedIn(x!.run.reply, RATE, FROM, TO);
    expect(said.length, `the judge finds a fire entry stamped at steps ${FROM} to ${TO}`).toBeGreaterThan(0);
    const first = fireStamps(x!.run.reply, RATE).find((k) => k >= FROM && k <= TO)!;
    expect(word(`step ${first}`).test(said[0]!), `it names the entry by its step: ${said[0]}`).toBe(true);
  }, TIMEOUT);
});
