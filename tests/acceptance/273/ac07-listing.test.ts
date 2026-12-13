import { describe, expect, it } from 'vitest';
import { AC, LANES, RATE, SEED, UNLISTED, regionGoals, walker } from './fixtures.ts';
import { DRIVE_PLANTS, TIMEOUT, botEntries, entriesStampedIn, isMove, keep, locked, logicBin, none, planted, playtest, prebuild, runsOf, shown, stage, stepOfEntry, word } from './helpers.ts';

prebuild(() => { logicBin(); });

const [FROM, TO] = [UNLISTED[0] + 1, UNLISTED[1] + 1];
const inputOf = (at: string, play: object) => ({ piece: at, bots: [walker(['east'])], runs: 2, seed: SEED, span: { steps: 60 * RATE }, goals: regionGoals(['east']), play });

describe(`${AC[7]} the walker sends a move entry only while the piece lists its move action`, () => {
  it(`${AC[7]} in a piece that lists its move action at every step but 200 to 260, the run's track holds no move entry from the walker stamped at steps 201 to 261`, async () => {
    const s = await stage();
    const { at, g } = await keep(LANES, { unlisted: UNLISTED });
    const from = s.plays.length;
    const r = await playtest(s, inputOf(at, await locked(g)));
    const runs = runsOf(s, at, from, 2);
    expect(runs.length, `the replica played both runs of the walker: ${shown(r)}`).toBe(2);
    for (const x of runs) {
      const moves = botEntries(x.run.reply).filter(isMove).map(stepOfEntry);
      expect([moves.some((k) => k < FROM), moves.some((k) => k > TO)], `run ${x.i}: the walker writes move entries before step ${FROM} and after step ${TO}`).toEqual([true, true]);
      none(entriesStampedIn(botEntries(x.run.reply), FROM, TO, isMove), `run ${x.i}: no move entry of the walker is stamped at steps ${FROM} to ${TO}`);
    }
  }, TIMEOUT);

  it(`${AC[7]} a planted walker that ignores the listing writes a move entry stamped in those steps and fails, naming the entry`, async () => {
    const p = await planted(DRIVE_PLANTS.ignoresListing);
    const { at, g } = await keep(LANES, { unlisted: UNLISTED });
    const from = p.plays.length;
    const r = await playtest(p, inputOf(at, await locked(g)));
    const [x] = runsOf(p, at, from, 1);
    expect(x, `the planted walker plays its runs: ${shown(r)}`).toBeDefined();
    const said = entriesStampedIn(botEntries(x!.run.reply), FROM, TO, isMove);
    expect(said.length, `the judge finds a move entry stamped at steps ${FROM} to ${TO}`).toBeGreaterThan(0);
    const first = botEntries(x!.run.reply).find((e) => isMove(e) && stepOfEntry(e) >= FROM && stepOfEntry(e) <= TO)!;
    expect(word(`step ${stepOfEntry(first)}`).test(said[0]!), `it names the entry by its step: ${said[0]}`).toBe(true);
  }, TIMEOUT);
});
