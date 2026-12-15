import { beforeAll, describe, expect, it } from 'vitest';
import { AC1, AC3, COUNT, DEEP, LANE_WAIT_MS, OLD_HEADINGS, lane, linesOn, tail, words } from './helpers.ts';

type Run = Awaited<ReturnType<typeof lane>>;
let run: Run;

beforeAll(async () => {
  words();
  run = await lane();
}, LANE_WAIT_MS); // deadline: one lane run builds the replica and draws its fixture run, and a hang fails here

describe('the plain words lane reads what deep with no arguments prints', () => {
  it(`${AC1}: the dump holds each line bare deep prints on its fixture run, on the surface deep, and the lane passes`, () => {
    const deep = linesOn(run.dump, DEEP);
    expect(deep, `the dump holds no string on the surface "${DEEP}"\n${tail(run.output)}`).not.toEqual([]);
    expect(deep.filter((line) => COUNT.test(line)), `no "${DEEP}" line is the count bare deep ends on\n${deep.join('\n')}`).toHaveLength(1);
    expect(run.status, `the lane failed its own fixture run\n${tail(run.output)}`).toBe(0);
  });

  it(`${AC3}: bare deep's headings say project where the merge base says repo, and the lane passes them`, () => {
    const deep = linesOn(run.dump, DEEP);
    expect(deep.filter((line) => OLD_HEADINGS.some((heading) => line.includes(heading))), `a "${DEEP}" line still holds an old heading`).toEqual([]);
    expect(deep, `no "${DEEP}" line is the heading over rows with no project\n${deep.join('\n')}`).toContain('no project');
    expect(deep.filter((line) => /^\d+ quiet, by project: \S/.test(line)), `no "${DEEP}" line counts the quiet rows by project\n${deep.join('\n')}`).toHaveLength(1);
    expect(run.status, `the lane failed its own fixture run\n${tail(run.output)}`).toBe(0);
  });
});
