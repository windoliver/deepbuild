import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, bakeCall, bakeOf, bins, entryAt, exampleOf, failsNaming, none, onMac, pieceOf, prebuild, type Example } from './helpers.ts';
import { CELLS, CENTRE_VALUE, cellName, claimedOf, discOf, doneStep, gridAt, orderProblems, ringOrder, rowOrder, shareOf } from './stamp.ts';

prebuild(() => { bins(); });

const PLANTED = 'example_stamp_row_order';
const AT = 10;
const RUNS = [{ hz: 60, at: AT }, { hz: 120, at: AT }, { hz: 60, at: AT + 1 }] as const;

function stamped(ex: Example): { problems: string[]; grids: number[][] } {
  const share = shareOf(ex.source);
  const steps = AT + 1 + Math.ceil(CELLS / share) + 4;
  const replies = onMac(RUNS.map((r) => bakeCall(pieceOf(ex, { id: 'stamp', params: { step_rate: r.hz } }), { steps, track: [entryAt('stamp', r.at, r.hz, CENTRE_VALUE)] as never })));
  const problems: string[] = [];
  const grids: number[][] = [];
  RUNS.forEach((r, i) => {
    const what = `at ${r.hz} Hz with its entry at step ${r.at}`;
    const b = bakeOf(replies[i]!, `the stamp's bake ${what}`);
    expect(b.traps, `the stamp doesn't trap ${what}`).toEqual([]);
    problems.push(...orderProblems(b, r.at, share, what));
    const end = doneStep(b);
    grids.push(end === undefined ? [] : gridAt(b, end));
  });
  return { problems, grids };
}

describe(`${AC[4]} the paint stamp claims its cells nearest the centre first, ties by row then column`, () => {
  it(`${AC[4]} the stamp claims its cells in the spec's order, cell by cell, at 60 and at 120 Hz and with its entry stamped one step later`, () => {
    const { problems, grids } = stamped(exampleOf('stamp'));
    none(problems, 'the stamp\'s claims against the spec\'s order');
    expect(grids[1], 'at 120 Hz it claims the same cells in the same order as at 60 Hz').toEqual(grids[0]);
    expect(grids[2], 'with its entry one step later it claims the same cells in the same order').toEqual(grids[0]);
  }, TIMEOUT);

  it(`${AC[4]} ${PLANTED}'s stamp, which claims its cells in row order, fails naming the first cell out of order`, () => {
    const ex = exampleOf('stamp', PLANTED);
    const { problems, grids } = stamped(ex);
    const claimed = claimedOf(grids[0]!);
    expect(claimed.length, `${PLANTED}'s stamp claims cells`).toBeGreaterThan(0);
    const disc = discOf(claimed);
    const [rows, rings] = [rowOrder(disc), ringOrder(disc)];
    const first = rows.findIndex((c, i) => c.x !== rings[i]!.x || c.y !== rings[i]!.y);
    failsNaming(problems, [`claim ${first + 1} is cell ${cellName(rows[first]!)}`], PLANTED);
  }, TIMEOUT);
});
