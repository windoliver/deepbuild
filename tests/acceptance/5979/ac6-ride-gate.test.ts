import { describe, expect, it } from 'vitest';
import { AC, ANCHORS, DRIVE_PLANTS, GOALS, HERO, BESIDE_LEFT, PAD_INDEX, PARKED, RUNS, SEED, SPAN, STUCK, VAN, carBody, lab, rideIface, walkerBot } from './fixtures.ts';
import {
  TIMEOUT, bakeCall, board, botEntries, failureNaming, isPressOf, keep, lockPlay, logicBin, planted, playtest, prebuild, prebuildLogic, refusedBeforeAnyRun,
  rowOf, rowsOf, run, runSeed, runsOf, seatedSeries, show, stage, word, type Obj,
} from './helpers.ts';

prebuild(['shipped']);
prebuildLogic(() => { logicBin(); });

const SEEDS = Array.from({ length: RUNS }, (_, i) => runSeed(SEED, i));
const inputOf = (at: string, play: Obj): Obj => ({ piece: at, bots: [walkerBot(VAN)], runs: RUNS, seed: SEED, span: SPAN, stuck: STUCK, goals: GOALS, play });
const { seat: _seat, ...EXITS } = ANCHORS;

describe(`${AC[6]} a ride part needs a seat on the body it names`, () => {
  it(`${AC[6]} a ride part naming a body with no seat anchor fails play.missing before any run, naming the body; a vehicle form beside a space form still fails play.missing`, async () => {
    const s = await stage();
    const k = await keep({ vehicle: VAN, seatless: true });
    let from = s.plays.length;
    const seatless = await playtest(s, inputOf(k.at, await lockPlay(rideIface({ graphSha: k.graphSha, vehicle: VAN }))));
    refusedBeforeAnyRun(seatless, s, from, 'the ride part naming a seatless body');
    failureNaming(seatless, 'play.missing', undefined, [word(VAN)], 'the ride part naming a seatless body');

    from = s.plays.length;
    const beside = await playtest(s, inputOf(k.at, await lockPlay(rideIface({ graphSha: k.graphSha, vehicle: VAN, beside: true }))));
    refusedBeforeAnyRun(beside, s, from, 'a vehicle form beside a space form');
    failureNaming(beside, 'play.missing', undefined, [word('vehicle'), word('space')], 'a vehicle form beside a space form');
  }, TIMEOUT);

  it(`${AC[6]} a planted gate that takes it (DEEP_DRIVE_PLANT=${DRIVE_PLANTS.gateSkipsSeat}) lets the runs start, every board is refused no_seat and the check fails, naming the body`, async () => {
    const [reply] = run([bakeCall(lab({ riders: { [HERO]: BESIDE_LEFT }, carId: VAN, car: carBody(PARKED, { anchors: EXITS, sleep: false }) }), 30, [board(0, HERO, VAN)], [HERO, VAN])]);
    const rows = rowsOf(reply!, 'a board onto the seatless body');
    expect(rowOf(rows, 'board_refused', HERO, VAN)?.raw['why'], `a board onto a body with no seat is refused no_seat: ${show(rows.filter((r) => r.kind.startsWith('board')).map((r) => r.raw))}`).toBe('no_seat');

    const s = await planted(DRIVE_PLANTS.gateSkipsSeat);
    const k = await keep({ vehicle: VAN, seatless: true });
    const from = s.plays.length;
    const r = await playtest(s, inputOf(k.at, await lockPlay(rideIface({ graphSha: k.graphSha, vehicle: VAN }))));
    expect(r.outcome, `the check fails: ${r.failures.map((f) => f.message).join(' | ')}`).toBe('failed');
    const runs = runsOf(s, k.at, from, SEEDS);
    expect(runs.length, `the runs start: all ${RUNS} are played`).toBe(RUNS);
    for (const x of runs) {
      expect(botEntries(x.run.reply).some(isPressOf(PAD_INDEX.board)), `run ${x.i}: the bot presses board`).toBe(true);
      const seated = seatedSeries(x.run.reply);
      expect(seated.length > 0 && seated.every((v) => v === 0), `run ${x.i}: every board is refused, so the unit is never seated`).toBe(true);
    }
    expect(r.failures.some((f) => word(VAN).test(f.message)), `a failure names ${VAN}: ${r.failures.map((f) => f.message).join(' | ')}`).toBe(true);
  }, TIMEOUT);
});
