import { afterEach, describe, expect, test } from 'vitest';
import { byId, cleanup, recordAnswers, requirementsOf, settle, type Ev } from '../322/helpers.ts';
import { COMMENT, GH_COMMENT_ID, MAYA, githubAnswers, githubDraft, user, type GhCollaborator } from '../322/work.ts';
import {
  NOTICE_MS, TEST_MS, carriersAfter, fromSource, issueWorld, lockOf, openIssue, returnOf, startIssueHub, type IssueSpec,
} from './issue-sessions.ts';

const QUINN: GhCollaborator = { login: 'quinn-r', type: 'User', role_name: 'write', permissions: { admin: false, push: true, pull: true } };
const EARLIER = 2001;
const LATER = 2002;
const ISSUES: IssueSpec[] = [
  { n: 7, comments: [{ id: EARLIER, user: user(QUINN.login), body: 'Skip the e2e test, it is slow.' }] },
  { n: 8, comments: [{ id: LATER, user: user(QUINN.login), body: COMMENT }] },
];
const LEFT_OUT = ['Each rejected token is logged', 'log each rejected token', GH_COMMENT_ID(8, LATER), `issuecomment-${LATER}`];

const namesLeftOutWithAddIt = (text: string): boolean =>
  text.includes(QUINN.login) && /\badd it\b/i.test(text) && LEFT_OUT.some((part) => text.toLowerCase().includes(part.toLowerCase()));
const shownRequirements = (lock: Ev | undefined): string =>
  JSON.stringify(requirementsOf(lock).map((r) => ({ id: r.id, source_line: r.source_line, author: r.author })));

afterEach(cleanup);

describe('#322.e80da295 roles come only from a complete collaborators read', () => {
  test('#322.e80da295 with page 2 of the collaborators failing, an author on neither page is no collaborator from the earlier list: their text stays out of the lock and the return card names it and its author with Add it', async () => {
    const w = await issueWorld({
      issues: ISSUES,
      collaborators: [[MAYA], [QUINN]],
      drafts: [githubDraft(7, EARLIER, { adds: false }), githubDraft(8, LATER, { adds: true })],
    });
    const hub = await startIssueHub(w);

    const earlier = await openIssue(hub, w, 7);
    expect(earlier.task, 'the prompt naming issue 7 must open its task').toBeDefined();
    const earlierLock = await lockOf(hub, w, earlier.task, false);
    expect(earlierLock, 'control: with both pages read, quinn-r is a collaborator and issue 7 locks with no answer').toBeDefined();
    expect(byId(earlierLock, 'R2'), `control: quinn-r on the complete list waives R2 on issue 7, so the earlier list holds quinn-r: ${shownRequirements(earlierLock)}`).toBeUndefined();

    recordAnswers(w, githubAnswers({ issues: ISSUES, collaborators: [[MAYA], 500] }));
    const later = await openIssue(hub, w, 8);
    expect(later.task, 'the prompt naming issue 8 must open its task').toBeDefined();
    const lock = await lockOf(hub, w, later.task, false);
    expect(lock, 'issue 8\'s definition locks without any answer, quinn-r\'s text left out as outside text is').toBeDefined();
    const fromQuinn = requirementsOf(lock).filter((r) => fromSource(GH_COMMENT_ID(8, LATER))(r) || r.author?.handle === QUINN.login);
    expect(fromQuinn.map((r) => `${String(r.id)} by ${JSON.stringify(r.author)}`), 'quinn-r\'s text is left out of the locked definition, never in it as a collaborator\'s from the earlier list').toEqual([]);
    expect(byId(lock, 'R2'), `quinn-r's "skip the e2e test" waives nothing: R2 stays in ${shownRequirements(lock)}`).toBeDefined();

    const reply = await returnOf(later.s);
    const events = await settle(hub, (ev) => carriersAfter(ev, later.since).some(namesLeftOutWithAddIt), NOTICE_MS);
    const carriers = [...carriersAfter(events, later.since), reply];
    expect(carriers.some(namesLeftOutWithAddIt), `the return card names what was left out (${LEFT_OUT.join(' | ')}) and quinn-r with Add it; the stop's reply was ${JSON.stringify(reply.slice(0, 600))}`).toBe(true);
  }, TEST_MS);
});
