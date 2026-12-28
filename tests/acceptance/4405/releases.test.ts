import { expect, test } from 'vitest';
import { AC, MERGE_RELEASE, PR, TEST_MS, releasesForge } from './helpers.ts';

test(`${AC.releases} Forge.pull reads past the first page of releases: page 1 holds 30 unrelated releases and a rel="next" link, page 2 the release targeting the merge commit, and the merged pull request is released`, async () => {
  const stub = releasesForge();
  const forge = await stub.start();

  const read = await forge.pull(PR);

  expect(read, `Forge.pull must read the pull request; the stub forge was asked ${JSON.stringify(stub.asked)}`).toBeDefined();
  expect(read?.state, `the release ${MERGE_RELEASE.tag_name} on page 2 targets the merge commit, so the pull request is released; the stub forge was asked for releases ${JSON.stringify(stub.askedFor('/releases'))}`).toBe('released');
}, TEST_MS);
