import { describe, expect, it } from 'vitest';
import { AC, TAIL_MOVE, TIMEOUT, arr, blurRampFixture, drawsOnBase, linearOf, namedColumn, num, obj, readTail, relationsOf, requireMetal, useBinary, useDir } from './helpers.ts';

const bin = useBinary();
const dir = useDir();

describe('#5815 criterion 1: the blur\'s faint tail moves evenly along the ramp', () => {
  it(`${AC[1]}: along the ramp the rows where each column first reaches 1% and 5% of its step move by at most 3 rows between neighbouring columns`, () => {
    requireMetal();
    const out = dir();
    const f = blurRampFixture(true);
    drawsOnBase(bin(), out, f);
    const [h] = relationsOf(bin(), out, f, ['blur-tail']);
    const reading = readTail(linearOf(out, h!, f));
    expect(reading.moves.map((m) => `column ${m.column}: the ${m.share * 100}% row moves ${m.rows} rows`), `rows that move more than ${TAIL_MOVE} rows`).toEqual([]);
    for (const [field, rows] of [['rows1', reading.rows[0.01]], ['rows5', reading.rows[0.05]]] as const) {
      const lane = arr(h!.reply[field], field).map((r, x) => num(r, `${field}[${x}]`));
      expect(lane, `the lane's ${field} are the rows this file reads`).toEqual(rows);
    }
    expect(h!.result, `the lane holds blur-tail: ${h!.reason}`).toBe('PASS');
  }, TIMEOUT);

  it(`${AC[1]}: a planted blur that reads the nearest level instead of blending two moves the 1% and 5% rows by more than 3 rows and fails, naming the column`, () => {
    requireMetal();
    const out = dir();
    const f = blurRampFixture(true);
    drawsOnBase(bin(), out, f);
    const [h] = relationsOf(bin(), out, f, ['blur-tail'], 'transmission_nearest_level');
    const reading = readTail(linearOf(out, h!, f));
    const moved = (share: number): number[] => reading.moves.filter((m) => m.share === share).map((m) => m.column);
    expect(moved(0.01).length, 'the 1% row moves more than 3 rows at a column').toBeGreaterThan(0);
    expect(moved(0.05).length, 'the 5% row moves more than 3 rows at a column').toBeGreaterThan(0);
    expect(h!.result, 'the lane fails blur-tail on the planted blur').toBe('FAIL');
    const column = namedColumn(h!);
    const share = num(obj(h!.first ?? undefined, 'first')['share'], 'first.share');
    expect([0.01, 0.05], 'first.share is 0.01 or 0.05').toContain(share);
    expect(moved(share), `the column the lane names, ${column}, is one where this file finds the ${share * 100}% row moving more than 3 rows`).toContain(column);
  }, TIMEOUT);
});
