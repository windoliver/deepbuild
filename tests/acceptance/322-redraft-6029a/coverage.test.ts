import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, expect, test } from 'vitest';
import { REPO, asksRaised, decision, listed, lockedFor, replyText, requirementsOf, sha256, type Answer } from '../322/helpers.ts';
import { finish, kinds, loaded, mentions, openItem, pullRequest, unsettled } from './helpers.ts';

afterEach(finish);

const ISSUE = 322;
const TAGGED = [
  'An unproven acceptance criterion keeps the PR at "Part of"',
  "In this repo, each acceptance criterion's coverage comes from the tests tagged with its ID; a criterion with no tagged test is uncovered and keeps the change at Part of, and no criterion waits on a hand mapping or an approval ask to find its tests",
];
const UNTAGGED = "Each claim's page lists the tests that cover each of its criteria";
const idOf = (text: string): string => `#${ISSUE}.${sha256(text.trim().replace(/\s+/g, ' ')).slice(0, 8)}`;

const LINK = `https://github.com/windoliver/deepbuild/issues/${ISSUE}`;
const API = '/repos/windoliver/deepbuild';
const OWNER = { login: 'windoliver', type: 'User' };
const BODY = ['The done gate the verdict spine needs.', '', '### Acceptance criteria', ...[...TAGGED, UNTAGGED].map((c) => `- [ ] ${c}`), ''].join('\n');
const ANSWERS: Answer[] = [
  { path: API, status: 200, body: { name: 'deepbuild', full_name: 'windoliver/deepbuild', owner: OWNER, html_url: 'https://github.com/windoliver/deepbuild', default_branch: 'main' } },
  { path: `${API}/issues/${ISSUE}`, status: 200, body: { number: ISSUE, title: 'Done gate core reads', body: BODY, state: 'open', user: OWNER, author_association: 'OWNER', html_url: LINK, updated_at: '2026-11-30T20:43:10Z' } },
  { path: `${API}/issues/${ISSUE}/comments`, status: 200, body: [] },
  { path: `${API}/collaborators`, page: 1, status: 200, body: [{ ...OWNER, role_name: 'admin', permissions: { admin: true, push: true, pull: true } }] },
];

function thisRepo(): Record<string, string> {
  const here = dirname(fileURLToPath(import.meta.url));
  const tests = readdirSync(here).filter((file) => file.endsWith('.test.ts')).map((file) => [`tests/acceptance/${ISSUE}/${file}`, readFileSync(join(here, file), 'utf8')] as const);
  const carrying = (id: string) => tests.filter(([, text]) => text.includes(id)).length;
  if (TAGGED.some((c) => carrying(idOf(c)) === 0) || carrying(idOf(UNTAGGED)) > 0) {
    throw Error(`BLOCKED: this suite's tests must carry the tags of ${TAGGED.map(idOf).join(' and ')} and never ${idOf(UNTAGGED)}: ${tests.map(([path]) => path).join(', ')}`);
  }
  return { 'package.json': readFileSync(join(REPO, 'package.json'), 'utf8'), ...Object.fromEntries(tests) };
}

test('#322.5c042dfa in this repo a criterion takes its coverage from the tests tagged with its ID with no hand mapping or ask, and one with no tagged test is uncovered and keeps the pull request at Part of', async () => {
  const files = thisRepo();
  const { w, s, since, task, events } = await openItem({ answers: ANSWERS, drafts: [], spec: readFileSync(join(REPO, '.deepbuild/done.yaml'), 'utf8'), files }, LINK, 'https://github.com/windoliver/deepbuild.git');
  const lock = lockedFor(events, task)[0];
  const asked = asksRaised(events, since).filter((e) => lock === undefined || e.log_pos < lock.log_pos);
  expect(asked, `no criterion of ${task} may wait on an ask to find its tests, yet before any lock the hub raised ${listed(asked)}`).toEqual([]);
  if (!lock && loaded()) throw unsettled(`${task}'s definition didn't lock within the wait: since the prompt the record holds ${kinds(events, since)}`);
  expect(lock, `${task}'s definition must lock from the issue's criteria with no definition handed and no ask: since the prompt the record holds ${kinds(events, since)}`).toBeDefined();

  const requirements = requirementsOf(lock);
  for (const text of TAGGED) {
    const q = requirements.find((r) => String(r.text).includes(text));
    const file = /tests\/acceptance\/322\/[\w.-]+\.test\.ts/.exec(String(q?.check ?? ''))?.[0];
    const carries = file !== undefined && file in files && readFileSync(join(w.repo, file), 'utf8').includes(idOf(text));
    expect(carries, `the requirement quoting ${idOf(text)} must take as its check the test in tests/acceptance/${ISSUE}/ tagged with that ID: ${JSON.stringify(q ?? requirements).slice(0, 900)}`).toBe(true);
  }
  const planted = requirements.find((r) => String(r.text).includes(UNTAGGED));
  expect(planted, `${idOf(UNTAGGED)}, which no test is tagged with, must stay in the definition: ${JSON.stringify(requirements).slice(0, 900)}`).toBeDefined();
  expect(planted?.check ?? null, `${idOf(UNTAGGED)} has no tagged test, so it must be uncovered: ${JSON.stringify(planted)}`).toBeFalsy();

  const closes = await pullRequest(s, `Closes #${ISSUE}`);
  const said = replyText(closes);
  expect(decision(closes), `gh pr create saying "Closes #${ISSUE}" while ${idOf(UNTAGGED)} is uncovered must be refused: deep-hook said ${JSON.stringify(said)}`).toBe('deny');
  expect(said, 'the refusal must keep the pull request at "Part of"').toMatch(/\bpart of\b/i);
  expect(mentions(said, idOf(UNTAGGED), UNTAGGED), `the refusal must name the uncovered criterion ${idOf(UNTAGGED)}: it said ${JSON.stringify(said)}`).toBe(true);
});
