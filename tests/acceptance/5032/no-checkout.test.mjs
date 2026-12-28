import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { SPAN, TEST, causesOf, cleanup, granted, issueFixture, issueTime, timedOut } from './helpers.mjs';

after(cleanup);

const log = [granted(7, 360_000, 43001), timedOut(9, 480_000, 43003), granted(10, 600_000, 43002)];

test('#5032.f111958f a log whose entries have no checkout credits the PR no grant minute', TEST, () => {
  const fx = issueFixture({ job: 'call', log });
  const { causes, row, said } = causesOf(fx);
  assert.deepEqual({ grant: causes.grant, job: causes.job }, { grant: 0, job: 10 }, `an entry with no checkout is credited to no PR: the PR's causes hold grant 0 and the whole call as job\n${JSON.stringify(row)}\n${said}`);
});

test('#5032.f111958f the text report prints grant waits with no checkout: 3 for a log of three entries with no checkout', TEST, () => {
  const fx = issueFixture({ job: 'call', log });
  const run = issueTime(fx, SPAN);
  const count = run.stdout.match(/grant waits with no checkout: (\d+)/)?.[1];
  assert.equal(count, '3', `the text report names how many entries had no checkout: two granted and one timeout\n${run.said}`);
});
