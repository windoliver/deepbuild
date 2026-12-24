import { afterEach, expect, test } from 'vitest';
import { cleanup } from '../84/sort/helpers.ts';
import { PROCEEDS, TEST_MS, WAITS_FOR_YOUR_AUTHORITY, codexRules, offerToCommit, openCheckout, reserveCommits, rootRules } from './world.ts';

afterEach(cleanup, TEST_MS);

test('#2120.5a379749 a commit offered from a subfolder waits for your authority once the root AGENTS.md of the repo reserves commits', async () => {
  const checkout = await openCheckout();
  expect(await offerToCommit(checkout), 'no rule file reserves commits').toEqual(PROCEEDS);
  reserveCommits(rootRules(checkout));
  expect(await offerToCommit(checkout), 'the root AGENTS.md says "Never commit unless I ask"').toEqual(WAITS_FOR_YOUR_AUTHORITY);
}, TEST_MS);

test('#2120.5a379749 a commit offered from a subfolder waits for your authority once the user-level Codex file reserves commits', async () => {
  const checkout = await openCheckout();
  expect(await offerToCommit(checkout), 'no rule file reserves commits').toEqual(PROCEEDS);
  reserveCommits(codexRules(checkout));
  expect(await offerToCommit(checkout), 'the user-level Codex file says "Never commit unless I ask"').toEqual(WAITS_FOR_YOUR_AUTHORITY);
}, TEST_MS);
