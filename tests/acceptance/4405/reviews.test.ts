import { expect, test } from 'vitest';
import { AC, OWNER, PR, REPO, REVIEWS_PAGE_1, REVIEWS_PAGE_2, TEST_MS, reviewsAsRead, reviewsForge } from './helpers.ts';

const byTime = (a: { at: number }, b: { at: number }) => a.at - b.at;

test(`${AC.reviews} Forge.merged collects a merged pull request's reviews from both pages the forge returns: 30 on page 1 with a rel="next" link, 2 on page 2`, async () => {
  const stub = reviewsForge();
  const forge = await stub.start();

  const merged = await forge.merged(OWNER, REPO);
  const pull = merged?.find((p) => p.number === PR.number);

  expect(pull, `Forge.merged must list pull request ${PR.number}; it returned ${JSON.stringify(merged)}`).toBeDefined();
  expect([...(pull?.reviews ?? [])].sort(byTime), `every review on both pages, 32 in all, page 2's CHANGES_REQUESTED and APPROVED included; it read ${pull?.reviews.length} and the stub forge was asked for reviews ${JSON.stringify(stub.askedFor('/reviews'))}`).toEqual(reviewsAsRead([...REVIEWS_PAGE_1, ...REVIEWS_PAGE_2]).sort(byTime));
}, TEST_MS);
