import { describe, expect, it } from 'vitest';
import { canon } from '../184/helpers.ts';
import { AC, CORRIDOR, RATE, RUNS, SEED, regionGoals, walker } from './fixtures.ts';
import {
  DRIVE_PLANTS, TIMEOUT, botEntries, fuelDiffering, fuelTotals, keep, locked, logicBin, none, ownPlay, planted, playtest, policyOf, prebuild, runsOf, shown, stage, word,
  type Obj, type RunPlay, type Stage,
} from './helpers.ts';

prebuild(() => { logicBin(); });

const SPAN = 20 * RATE;
const inputOf = (at: string, play: object, runs: number) => ({ piece: at, bots: [walker(['end'])], runs, seed: SEED, span: { steps: SPAN }, goals: regionGoals(['end']), play });
const sameEntries = (a: Obj[], b: Obj[]): string[] => {
  const shownOf = (e: Obj): string => canon({ t: e['t'], control: e['control'], value: e['value'], writer: e['writer'] });
  const [x, y] = [a.map(shownOf), b.map(shownOf)];
  const k = x.findIndex((v, i) => v !== y[i]);
  return x.length === y.length && k < 0 ? [] : [`entry ${k < 0 ? Math.min(x.length, y.length) : k}: ${x[k] ?? 'none'}, where the policy bot's play holds ${y[k] ?? 'none'}`];
};
const policyPlay = (s: Stage, at: string, x: RunPlay): Promise<Obj> =>
  ownPlay(s.pool, at, { seed: x.seed, span: { steps: SPAN }, bot: policyOf(botEntries(x.run.reply)), values: [], frames: [], play: x.run.call['play'] });

describe(`${AC[6]} every walker run replays from its track alone and its search costs the piece no fuel`, () => {
  it(`${AC[6]} every walker run replays without the bot to the same full-state hashes at every checkpoint and at the end, and the logic fuel at each step equals that of a policy bot sending the same entries`, async () => {
    const s = await stage();
    const { at, g } = await keep(CORRIDOR);
    const from = s.plays.length;
    const r = await playtest(s, inputOf(at, await locked(g), RUNS));
    const runs = runsOf(s, at, from, RUNS);
    expect(runs.filter((x) => botEntries(x.run.reply).length > 0).map((x) => x.i), `each of the ${RUNS} runs holds the walker's entries: ${shown(r)}`).toEqual(Array.from({ length: RUNS }, (_, i) => i));
    expect([r.testsRun, r.failures.filter((f) => f.message.startsWith('playtest.replay')).map((f) => f.message)], `the playtest counts ${RUNS} runs and no replay differs: ${shown(r)}`).toEqual([RUNS, []]);
    for (const x of runs) {
      expect(x.replay && x.replay.call['bot'], `run ${x.i} is played again from its track with no bot`).toBeUndefined();
      const [ours, theirs] = [x.run.reply['checkpoints'] as Obj[], x.replay!.reply['checkpoints'] as Obj[]];
      expect(ours.length, `run ${x.i} records checkpoints`).toBeGreaterThan(0);
      expect([canon(theirs), x.replay!.reply['final']], `run ${x.i}'s replay reaches the same full-state hash at every checkpoint and at the end`).toEqual([canon(ours), x.run.reply['final']]);
      const policy = await policyPlay(s, at, x);
      none(sameEntries(botEntries(x.run.reply), botEntries(policy)), `run ${x.i}: the policy bot sends the walker's entries`);
      none(fuelDiffering(x.run.reply['fuel'], policy['fuel']), `run ${x.i}: the logic fuel at each step equals the policy bot's`);
    }
  }, TIMEOUT);

  it(`${AC[6]} a planted walker hosted inside the piece's logic item charges its search to the piece and fails, naming the first step whose fuel differs`, async () => {
    const s = await stage();
    const p = await planted(DRIVE_PLANTS.inPiece);
    const { at, g } = await keep(CORRIDOR);
    const from = p.plays.length;
    const r = await playtest(p, inputOf(at, await locked(g), 1));
    const [x] = runsOf(p, at, from, 1);
    expect(x && botEntries(x.run.reply).length, `the planted walker plays its run: ${shown(r)}`).toBeGreaterThan(0);
    const policy = await policyPlay(s, at, x!);
    none(sameEntries(botEntries(x!.run.reply), botEntries(policy)), 'the policy bot sends the planted walker\'s entries');
    const [ran, sent] = [fuelTotals(x!.run.reply['fuel']), fuelTotals(policy['fuel'])];
    const k = ran.findIndex((v, i) => v !== sent[i]);
    expect(k, 'the planted walker\'s run takes other logic fuel than the policy bot\'s at some step').toBeGreaterThanOrEqual(0);
    expect(ran[k]!, `at step ${k} the piece is charged the search: more fuel than the policy bot's`).toBeGreaterThan(sent[k]!);
    const said = fuelDiffering(x!.run.reply['fuel'], policy['fuel']);
    expect([said.length, word(`step ${k}`).test(said.join(''))], `the judge fails it, naming step ${k}: ${said.join(' | ')}`).toEqual([1, true]);
  }, TIMEOUT);
});
