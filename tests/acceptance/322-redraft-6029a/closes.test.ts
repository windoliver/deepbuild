import { afterEach, expect, test } from 'vitest';
import { CHECK_FILE, decision, listed, lockedFor, replyText, requirementsOf } from '../322/helpers.ts';
import { CRITERIA, WORK_LINK, workDraft, workIssue } from '../322/work.ts';
import { finish, kinds, mentions, openItem, pullRequest, unsettled } from './helpers.ts';

afterEach(finish);

const LEFT = [['R1', CRITERIA[0]], ['R2', CRITERIA[1]]] as const;

test('#322.91ab2030 a pull request saying Closes while a criterion is unproven is refused, naming Part of and each unproven criterion, and the same pull request saying Part of goes ahead', async () => {
  const { s, since, task, events } = await openItem({ readings: [workIssue(7)], drafts: [workDraft(7)] }, WORK_LINK(7));
  const lock = lockedFor(events, task)[0];
  if (!lock) throw unsettled(`${task}'s handed definition never locked: since the prompt the record holds ${kinds(events, since)}`);
  const r1 = requirementsOf(lock).find((q) => q.id === 'R1');
  if (r1?.check !== CHECK_FILE) throw Error(`BLOCKED: R1 must lock with its drafted check ${CHECK_FILE}, so it is a criterion with a check that no verdict has passed: ${listed([lock])}`);

  const closes = await pullRequest(s, 'Closes #7');
  const said = replyText(closes);
  expect(decision(closes), `gh pr create saying "Closes #7" while R1 and R2 are unproven must be refused: deep-hook said ${JSON.stringify(said)}`).toBe('deny');
  expect(said, 'the refusal must keep the pull request at "Part of"').toMatch(/\bpart of\b/i);
  for (const [id, text] of LEFT) expect(mentions(said, id, text), `the refusal must name ${id} ("${text}"), which no verdict has proven: it said ${JSON.stringify(said)}`).toBe(true);

  const partOf = await pullRequest(s, `Part of #7. Still open: R1 (${CRITERIA[0]}); R2 (${CRITERIA[1]})`);
  expect(decision(partOf), `the same pull request saying "Part of #7" and listing R1 and R2 must go ahead: deep-hook said ${JSON.stringify(replyText(partOf))}`).toBe('allow');
});
