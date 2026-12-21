import { describe, expect, it } from 'vitest';

const PAGE = 'doneright/oracles/issues/2038.md in DeepBuildAI/deepbuild, branch doneright';

describe('#2038.7d380e5b the upstream oracle', () => {
  it('#2038.7d380e5b the upstream tests the oracle page pins by commit run against our output', () => {
    expect.fail(`BLOCKED: the oracle page ${PAGE} answered 404 to this account when the suite was drafted, so neither the upstream tests nor their commit are known and none can run against our output; this is not a pass. Unblock: give this account read access to that page (or paste it), so a blind redraft can add the pinned tests and their runner`);
  });
});
