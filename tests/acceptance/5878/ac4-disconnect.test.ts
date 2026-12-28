import { describe, expect, it } from 'vitest';
import { DOC, FLAT_SIZE, GIVEN_UP, GRACE_STEPS, SEAT, flatPiece } from './fixtures.ts';
import { Script, ac, level, logicOf, none, prebuild, presented, runShow, seatOf, useTemp } from './helpers.ts';
import { goEntries, padConnected, padPress } from './surface.ts';

prebuild('deep-show');
const temp = useTemp();

const GONE = 100;
const BACK = 400;
const GONE_AGAIN = 500;
const GIVEN = GONE_AGAIN + GRACE_STEPS;
const STEPS = GIVEN + 120;
const LEAD = 1;

describe(`${ac(4)} a pad that disconnects keeps its seat for 10 s`, () => {
  it(`${ac(4)} its seat reads absent within one step of the seam's report, the same player plays on once it reconnects within 10 s, and after 10 s away the piece's bot plays the seat`, () => {
    const id = DOC(4);
    const piece = flatPiece(id);
    const s = new Script(id);
    const shown = s.present(piece.doc);
    padPress(s, 0, 'start', 20);
    padPress(s, 1, 'start', 30);
    s.input(padConnected(1, false), GONE);
    s.input(padConnected(1, true), BACK);
    padPress(s, 1, 'south', BACK + 20);
    s.input(padConnected(1, false), GONE_AGAIN);
    const logic = s.logic(STEPS);
    const replies = runShow(temp(), s, { size: FLAT_SIZE, programs: [piece.program] }, 'a pad that goes away twice');
    presented(replies[shown]!, 'the piece');
    const run = logicOf(replies[logic]!, 'a pad that goes away twice');

    const spans = [
      { from: 32, to: GONE - 1, reads: SEAT.seated, why: 'before its pad disconnects' },
      { from: GONE + LEAD, to: BACK - 1, reads: SEAT.absent, why: 'while its pad is away for 5 s' },
      { from: BACK + LEAD, to: GONE_AGAIN - 1, reads: SEAT.seated, why: 'once its pad is back' },
      { from: GONE_AGAIN + LEAD, to: GIVEN - 1, reads: SEAT.absent, why: 'for the 10 s its pad is away again' },
      { from: GIVEN + 2 * LEAD, to: STEPS - 1, reads: GIVEN_UP, why: 'after those 10 s' },
    ];
    none(spans.flatMap((span) => {
      const off = run.steps.find((k) => k.step >= span.from && k.step <= span.to && seatOf(k.arrays, 2) !== span.reads);
      return off ? [`${span.why}, seat 2 reads ${seatOf(off.arrays, 2)} at step ${off.step}, not ${span.reads}`] : [];
    }), 'local.seats over the session');
    expect(goEntries(run.track).map((e) => e.player), 'the reconnected pad is player 2 again, with no second join').toEqual([2]);

    expect(level(run, GIVEN - 1, 'bots'), 'no bot plays while either seat is kept').toEqual([0, 0, 0, 0]);
    expect(level(run, STEPS - 1, 'bots')[1], 'the piece\'s bot plays seat 2 once it is given up').toBeGreaterThan(0);
    expect(level(run, STEPS - 1, 'at')[1], 'the bot moves player 2\'s runner on').toBeGreaterThan(level(run, GIVEN - 1, 'at')[1]!);
    expect(level(run, STEPS - 1, 'bots')[0], 'player 1\'s seat stays player 1\'s').toBe(0);
  });
});
