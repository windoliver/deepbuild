import { expect, test } from 'vitest';
import { AC, OWNER, PR, QUOTED, REPO, REVIEWS_PAGE_1, REVIEWS_PAGE_2, TEST_MS, UNQUOTED, VERBS, releasesForge, reviewsAsRead, reviewsForge } from './helpers.ts';

const byTime = (a: { at: number }, b: { at: number }) => a.at - b.at;

test(`${AC.reviews} one forge.ts does what a planted forge.ts that lets unquoted heredocs pass, or reads one page of releases or of reviews, cannot: it refuses every unquoted heredoc, accepts every quoted one, and reads the release and the reviews on page 2`, async () => {
  for (const { verb, name, check, lead } of VERBS) {
    for (const { form, tail } of UNQUOTED) expect(check(`${lead} ${tail}`), `${name}: gh pr ${verb} with ${form} must be refused`).toBe(false);
    for (const { form, tail } of QUOTED) expect(check(`${lead} ${tail}`), `${name}: gh pr ${verb} with a quoted heredoc ${form} must be accepted`).toBe(true);
  }

  const releases = releasesForge();
  const pulled = await (await releases.start()).pull(PR);
  expect(pulled?.state, `the release on page 2 of releases targets the merge commit; the stub forge was asked for releases ${JSON.stringify(releases.askedFor('/releases'))}`).toBe('released');

  const reviews = reviewsForge();
  const merged = await (await reviews.start()).merged(OWNER, REPO);
  const read = merged?.find((p) => p.number === PR.number)?.reviews ?? [];
  expect([...read].sort(byTime), `all 32 reviews on both pages; it read ${read.length}`).toEqual(reviewsAsRead([...REVIEWS_PAGE_1, ...REVIEWS_PAGE_2]).sort(byTime));
}, TEST_MS);
