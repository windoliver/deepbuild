import { afterEach, expect, test } from 'vitest';
import { asksRaised, cleanup, itemTask, listed, lockedFor, makeWorld, replyText, requirementsOf, said, Session, settle, sha256, shown, startHub, stopHub, type Reading } from '../322/helpers.ts';
import { heard, needBinaries, prCreate } from './world.ts';

const ID = '#322.5c042dfa';
const UNTRUSTED = "An untrusted repo's spec commands never run";
const COVERAGE = "In this repo, each acceptance criterion's coverage comes from the tests tagged with its ID; a criterion with no tagged test is uncovered and keeps the change at Part of, and no criterion waits on a hand mapping or an approval ask to find its tests";
const UNTAGGED = 'The pull request names the issue it was opened for';
const criterionId = (text: string): string => `#322.${sha256(text.trim().replace(/\s+/g, ' ')).slice(0, 8)}`;
const LINK = 'https://work.test/windoliver/deepbuild/issues/322';
const TRUST_TEST = 'tests/acceptance/322/trust.test.ts';
const COVERAGE_TEST = 'tests/acceptance/322/coverage.test.ts';
const taggedTest = (text: string): string => `import { test } from 'vitest';\n\ntest('${criterionId(text)} ${text.replace(/'/g, "\\'")}', () => {});\n`;
const ISSUE: Reading = {
  source_id: 'windoliver/deepbuild#322', link: LINK, title: 'Done gate core reads',
  body: `The done gate the verdict spine needs.\n\n### Acceptance criteria\n- [ ] ${UNTRUSTED}\n- [ ] ${COVERAGE}\n- [ ] ${UNTAGGED}\n`,
  criteria: [UNTRUSTED, COVERAGE, UNTAGGED], authors: [{ handle: 'maya', role: 'owner' }], updated: '2026-11-30T20:43:10Z',
};

afterEach(cleanup);

test(`${ID} each criterion's coverage comes from the tests tagged with its ID, and one with no tagged test keeps the change at Part of with no hand mapping or ask`, async () => {
  needBinaries();
  expect(criterionId(COVERAGE), `${ID}: the criterion's text is the issue's`).toBe(ID);
  const w = makeWorld({ readings: [ISSUE], files: { [TRUST_TEST]: taggedTest(UNTRUSTED), [COVERAGE_TEST]: taggedTest(COVERAGE) } });
  const hub = await startHub(w);
  try {
    const s = new Session(w);
    heard(await s.start(), 'the session start');
    heard(await s.typed(`Fix ${LINK} and open a pull request`), 'the prompt');
    const events = await settle(hub, (es) => { const ref = itemTask(es, s); return ref !== undefined && lockedFor(es, ref).length > 0; }, 120_000);
    const ref = itemTask(events, s);
    if (ref === undefined) throw Error(`BLOCKED: the prompt naming ${LINK} opened no task under the session's thread: ${listed(events.filter((e) => e.kind === 'task.created'))}`);
    const opened = events.find((e) => e.kind === 'task.created' && e.data.task_ref === ref)!;
    const lock = lockedFor(events, ref)[0];
    expect(lock, `${ID}: with no definition handed, ${ref}'s definition must lock from the issue's criteria and their tagged tests: ${listed(events.filter((e) => e.log_pos > opened.log_pos).slice(-12))}`).toBeDefined();
    expect(asksRaised(events, opened.log_pos), `${ID}: no criterion may wait on an ask to find its tests`).toEqual([]);
    const of = (text: string) => requirementsOf(lock).find((q) => q.text === text);
    for (const [text, file] of [[UNTRUSTED, TRUST_TEST], [COVERAGE, COVERAGE_TEST]] as const) {
      expect(String(of(text)?.check), `${ID}: the criterion ${criterionId(text)}'s check must be ${file}, the test tagged with its ID: ${said(lock)}`).toContain(file);
    }
    expect(of(UNTAGGED), `${ID}: the untagged criterion ${criterionId(UNTAGGED)} must stay in the definition: ${said(lock)}`).toBeDefined();
    expect(of(UNTAGGED)!.check ?? null, `${ID}: the criterion ${criterionId(UNTAGGED)} has no tagged test, so it must be uncovered, with no check: ${said(lock)}`).toBeNull();

    const closes = await s.bash(prCreate('Closes #322'));
    heard(closes.before, 'the PR saying Closes #322');
    expect(closes.allowed, `${ID}: with ${criterionId(UNTAGGED)} uncovered, a PR saying Closes #322 must be refused: ${shown(closes.before)}`).toBe(false);
    const why = replyText(closes.before);
    expect(why.split(COVERAGE).join(''), `${ID}: the refusal must keep the change at "Part of": ${why}`).toMatch(/part of/i);
    expect(why.includes(criterionId(UNTAGGED)) || why.includes(UNTAGGED), `${ID}: the refusal must name the uncovered criterion ${criterionId(UNTAGGED)}: ${why}`).toBe(true);
  } finally {
    await stopHub(hub);
  }
});
