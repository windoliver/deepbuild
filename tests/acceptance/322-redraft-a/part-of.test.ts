import { afterEach, expect, test } from 'vitest';
import { cleanup, itemTask, replyText, req, settle } from '../322/helpers.ts';
import { CRITERIA, WORK_LINK, workIssue } from '../322/work.ts';
import { AUTH, DONE, R1, TEST_MS, UNDONE, begin, judgedOnce, lockOf, openShop, stopNow, unsettled } from './world.ts';

afterEach(cleanup);

const ISSUE = 7;
const create = (body: string): string => `gh pr create --title "Reject expired tokens" --body "${body}"`;

test('#322.91ab2030 a pull request that says Closes while one acceptance criterion is unproven is refused, and one that says Part of and lists it goes through', async () => {
  const [proven, unproven] = CRITERIA;
  const source_line = (line: number): string => `item-${ISSUE}#L${line}`;
  const shop = await openShop({
    readings: [workIssue(ISSUE)],
    drafts: [{ issue: `item-${ISSUE}`, requirements: [{ ...R1(), text: proven, source_line: source_line(3) }, req('R2', unproven, { source_line: source_line(4) })], deliverables: [AUTH], budget: null }],
  });
  const s = await begin(shop, `Fix ${WORK_LINK(ISSUE)} and open a pull request`);
  const task = itemTask(await settle(shop.hub, (events) => itemTask(events, s) !== undefined), s);
  if (task === undefined) throw unsettled(`the session started from ${WORK_LINK(ISSUE)} opened no task`);
  await lockOf(shop, task);
  await s.edit(AUTH, UNDONE, DONE);
  const { claim } = await stopNow(shop, s, task);
  const judged = await judgedOnce(shop, claim, (j) => j.requirements.R1 === 'PASS');
  if (judged.requirements.R1 !== 'PASS') throw unsettled(`the first criterion must be proven before the pull request: ${judged.text}`);

  const closes = await s.bash(create(`Closes #${ISSUE}`));
  const refusal = replyText(closes.before);
  expect(closes.allowed, `"Closes #${ISSUE}" must be refused while "${unproven}" is unproven`).toBe(false);
  expect(refusal, 'the refusal must keep the pull request at Part of').toContain(`Part of #${ISSUE}`);
  expect(refusal, 'the refusal must name the unproven criterion').toContain(unproven);
  expect(refusal, 'the refusal must not name the proven criterion').not.toContain(proven);

  const part = await s.bash(create(`Part of #${ISSUE}\n\nStill open:\n- R2: ${unproven}`));
  expect(part.allowed, `"Part of #${ISSUE}" that lists what is left must go through: ${replyText(part.before)}`).toBe(true);
}, TEST_MS);
