import { describe, expect, it } from 'vitest';
import { AC2, AC3, DEEP, DEEP_STATUS, LANE_WAIT_MS, OLD_HEADINGS, PR_LINE, lane, linesNaming, linesOn, tail, words } from './helpers.ts';

describe('the plain words lane judges planted lines of deep', () => {
  it(`${AC2}: a planted bare deep line holding "PR" fails the lane, naming the string and its plain word`, async () => {
    const list = words();
    const run = await lane('deep-line-pr');
    expect(linesOn(run.dump, DEEP), `the dump's "${DEEP}" holds no "${PR_LINE}"; the plant was never drawn`).toContain(PR_LINE);
    expect(run.status, `the lane passed a bare deep line "${PR_LINE}"\n${tail(run.output)}`).not.toBe(0);
    expect(linesNaming(run.output, PR_LINE, list.PR!), `no output line names "${PR_LINE}" with its plain word "${list.PR}"\n${tail(run.output)}`).not.toEqual([]);
  }, LANE_WAIT_MS); // deadline: one lane run builds the replica and draws its fixture run, and a hang fails here

  it(`${AC2}: the same "PR" line in what deep status prints passes the lane`, async () => {
    words();
    const run = await lane('status-line-pr');
    expect(linesOn(run.dump, DEEP_STATUS), `the dump's "${DEEP_STATUS}" holds no "${PR_LINE}"; the plant was never drawn`).toContain(PR_LINE);
    expect(linesOn(run.dump, DEEP), `the deep status plant reached bare deep`).not.toContain(PR_LINE);
    expect(run.status, `the lane failed "${PR_LINE}" in deep status, a detail view\n${tail(run.output)}`).toBe(0);
  }, LANE_WAIT_MS); // deadline: one lane run builds the replica and draws its fixture run, and a hang fails here

  it(`${AC3}: the merge base's headings "no repo" and "quiet, by repo" on bare deep fail the lane, each named with "project"`, async () => {
    words();
    const run = await lane('deep-repo-headings');
    const deep = linesOn(run.dump, DEEP);
    expect(deep, `the dump's "${DEEP}" holds no "no repo" heading; the plant was never drawn`).toContain('no repo');
    expect(deep.filter((line) => /^\d+ quiet, by repo: \S/.test(line)), `the dump's "${DEEP}" holds no "quiet, by repo" line; the plant was never drawn`).toHaveLength(1);
    expect(run.status, `the lane passed bare deep's old headings\n${tail(run.output)}`).not.toBe(0);
    for (const heading of OLD_HEADINGS) {
      expect(linesNaming(run.output, heading, 'project'), `no output line names "${heading}" with "project"\n${tail(run.output)}`).not.toEqual([]);
    }
  }, LANE_WAIT_MS); // deadline: one lane run builds the replica and draws its fixture run, and a hang fails here
});
