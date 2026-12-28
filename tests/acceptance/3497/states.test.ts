import { beforeAll, describe, expect, it } from 'vitest';
import { AC1, FLAGS, LANE_WAIT_MS, PLANT, WORDS, failNaming, reached, rowsShowing, run, show, tail, type Run } from './helpers.ts';

let plain: Run;

beforeAll(async () => {
  plain = await run();
  show('dump-by-state-and-flag', plain, ['the lane run with no plant: every state word and every flag with the rows that reached it']);
}, LANE_WAIT_MS); // deadline: one lane run builds the replica and draws its run, and a hang fails here

describe('the plain words lane draws a row in every state and with every flag', () => {
  it(`${AC1}: the dump holds a row on the page for each of the fifteen words, each row showing its word, and the lane passes`, () => {
    const missing = WORDS.filter((word) => rowsShowing(plain.dump, 'states', word, word).length === 0);
    expect(missing, `no row the dump lists for these words shows the word on the page\n${tail(plain.output)}`).toEqual([]);
    expect(plain.status, `the lane failed its own run\n${tail(plain.output)}`).toBe(0);
  });

  it(`${AC1}: the dump holds a row on the page for each of the five flags, each row showing its flag, and the lane passes`, () => {
    const missing = FLAGS.filter((flag) => rowsShowing(plain.dump, 'flags', flag, `${flag}:`).length === 0);
    expect(missing, `no row the dump lists for these flags shows the flag on the page\n${tail(plain.output)}`).toEqual([]);
    expect(plain.status, `the lane failed its own run\n${tail(plain.output)}`).toBe(0);
  });

  it(`${AC1}: a planted run with no INVALID session fails the lane, naming the state`, async () => {
    const planted = await run(PLANT.noInvalid);
    show(PLANT.noInvalid, planted, [`DEEP_HUB_PLANT=${PLANT.noInvalid}`]);
    expect(reached(planted.dump, 'states', 'INVALID'), 'the planted run still holds an INVALID row; the plant was never drawn').toEqual([]);
    expect(planted.status, `the lane passed a run with no INVALID session\n${tail(planted.output)}`).not.toBe(0);
    expect(failNaming(planted.output, 'INVALID'), `no FAIL line names "INVALID"\n${tail(planted.output)}`).not.toEqual([]);
  }, LANE_WAIT_MS); // deadline: one lane run builds the replica and draws its run, and a hang fails here

  it(`${AC1}: a planted run with no unpushed row fails the lane, naming the flag`, async () => {
    const planted = await run(PLANT.noUnpushed);
    show(PLANT.noUnpushed, planted, [`DEEP_HUB_PLANT=${PLANT.noUnpushed}`]);
    expect(reached(planted.dump, 'flags', 'unpushed'), 'the planted run still holds an unpushed row; the plant was never drawn').toEqual([]);
    expect(planted.status, `the lane passed a run with no unpushed row\n${tail(planted.output)}`).not.toBe(0);
    expect(failNaming(planted.output, 'unpushed'), `no FAIL line names "unpushed"\n${tail(planted.output)}`).not.toEqual([]);
  }, LANE_WAIT_MS); // deadline: one lane run builds the replica and draws its run, and a hang fails here
});
