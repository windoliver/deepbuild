import { describe, expect, it } from 'vitest';
import { AC2, AC3, ATTEMPT_LINE, LANE_WAIT_MS, MILESTONE_LINE, PLANT, TITLE_LINE, list, naming, on, onPlain, run, show, tail } from './helpers.ts';

describe('the lane fails a word that stays on detail views on a plain surface, and passes it on a detail view', () => {
  it(`${AC2}: a planted page line holding "attempt 2" fails the lane, naming the string`, async () => {
    list();
    const planted = await run(PLANT.pageAttempt);
    show(PLANT.pageAttempt, planted, [`DEEP_HUB_PLANT=${PLANT.pageAttempt}: the page shows "${ATTEMPT_LINE}"`]);
    const strings = on(planted.dump, 'page').filter((text) => text.includes(ATTEMPT_LINE));
    expect(strings, `no page string holds "${ATTEMPT_LINE}"; the plant was never drawn`).not.toEqual([]);
    expect(planted.status, `the lane passed a page saying "${ATTEMPT_LINE}"\n${tail(planted.output)}`).not.toBe(0);
    expect(strings.filter((text) => naming(planted.output, text).length > 0), `no output line names the page string holding "${ATTEMPT_LINE}"\n${tail(planted.output)}`).not.toEqual([]);
  }, LANE_WAIT_MS); // deadline: one lane run builds the replica and draws its run, and a hang fails here

  it(`${AC2}: the same line on a session's page passes`, async () => {
    list();
    const planted = await run(PLANT.sessionPageAttempt);
    show(PLANT.sessionPageAttempt, planted, [`DEEP_HUB_PLANT=${PLANT.sessionPageAttempt}: a session's page shows "${ATTEMPT_LINE}"`]);
    expect(on(planted.dump, 'session_page').some((text) => text.includes(ATTEMPT_LINE)), `no string of a session's page holds "${ATTEMPT_LINE}"; the plant was never drawn`).toBe(true);
    expect(onPlain(planted.dump).filter((text) => text.includes(ATTEMPT_LINE)), 'the session page plant reached a plain surface').toEqual([]);
    expect(planted.status, `the lane failed "${ATTEMPT_LINE}" on a session's page, a detail view\n${tail(planted.output)}`).toBe(0);
  }, LANE_WAIT_MS); // deadline: one lane run builds the replica and draws its run, and a hang fails here

  it(`${AC3}: a planted card line "Milestone: Version 1" fails the lane, naming the string and what to say instead`, async () => {
    const instead = list().detail_only.milestone!;
    const planted = await run(PLANT.cardMilestone);
    show(PLANT.cardMilestone, planted, [`DEEP_HUB_PLANT=${PLANT.cardMilestone}: the card shows "${MILESTONE_LINE}"`]);
    const strings = on(planted.dump, 'card').filter((text) => text.includes(MILESTONE_LINE));
    expect(strings, `no card string holds "${MILESTONE_LINE}"; the plant was never drawn`).not.toEqual([]);
    expect(planted.status, `the lane passed a card saying "${MILESTONE_LINE}"\n${tail(planted.output)}`).not.toBe(0);
    expect(strings.filter((text) => naming(planted.output, text, instead).length > 0), `no output line names the card string holding "${MILESTONE_LINE}" with "${instead}", what a plain surface says for "milestone"\n${tail(planted.output)}`).not.toEqual([]);
  }, LANE_WAIT_MS); // deadline: one lane run builds the replica and draws its run, and a hang fails here

  it(`${AC3}: "Version 1" alone on the card passes`, async () => {
    list();
    const planted = await run(PLANT.cardTitle);
    show(PLANT.cardTitle, planted, [`DEEP_HUB_PLANT=${PLANT.cardTitle}: the card shows "${TITLE_LINE}"`]);
    expect(on(planted.dump, 'card').some((text) => text.includes(TITLE_LINE)), `no card string holds "${TITLE_LINE}"; the plant was never drawn`).toBe(true);
    expect(onPlain(planted.dump).filter((text) => /milestone/i.test(text)), 'a plain surface names a milestone in the run that plants its title alone').toEqual([]);
    expect(planted.status, `the lane failed a card saying "${TITLE_LINE}" alone\n${tail(planted.output)}`).toBe(0);
  }, LANE_WAIT_MS); // deadline: one lane run builds the replica and draws its run, and a hang fails here
});
