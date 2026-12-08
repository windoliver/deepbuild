import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { BLUE, GREEN, TEST, causesOf, cleanup, granted, issueFixture, turn } from './helpers.mjs';

after(cleanup);

const greenWaits = granted(10, 600_000, 42002, GREEN);

test('#5032.8f90829e a call 12:00-12:10 with a ~/work/blue request asked 12:01 and granted 12:07 reads grant 6 and job 4', TEST, () => {
  const fx = issueFixture({ job: 'call', log: [granted(7, 360_000, 42001, BLUE), greenWaits] });
  const { causes, row, said } = causesOf(fx);
  assert.deepEqual({ grant: causes.grant, job: causes.job }, { grant: 6, job: 4 }, `the PR's causes read the six minutes ~/work/blue waited for its grant as grant, the rest of the call as job, and ~/work/green's wait as nothing of this PR's\n${JSON.stringify(row)}\n${said}`);
});

test('#5032.c2c97e9b a background job from a turn ending 12:00 to its notice at 12:10 with the same waits reads grant 6 and job 4', TEST, () => {
  const fx = issueFixture({ job: 'background', log: [granted(7, 360_000, 42001, BLUE), greenWaits] });
  const { causes, row, said } = causesOf(fx);
  assert.deepEqual({ grant: causes.grant, job: causes.job }, { grant: 6, job: 4 }, `a turn's end until a background job's notice is a job span, so the six minutes ~/work/blue waited in it read as grant\n${JSON.stringify(row)}\n${said}`);
});

test('#5032.b2c5154c a ~/work/blue turn entry waited 180000 with its turn at 12:05 in place of the grant reads grant 3 and job 7', TEST, () => {
  const fx = issueFixture({ job: 'call', log: [turn(5, 180_000, 42001, BLUE), greenWaits] });
  const { causes, row, said } = causesOf(fx);
  assert.deepEqual({ grant: causes.grant, job: causes.job }, { grant: 3, job: 7 }, `a turn entry's wait runs from its ask (at - waited, 12:02) to its turn (12:05), three minutes of grant\n${JSON.stringify(row)}\n${said}`);
});
