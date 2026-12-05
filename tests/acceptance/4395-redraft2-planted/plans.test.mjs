import assert from 'node:assert/strict';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { remove, sqlite, tempHome, unbuilt } from './hub.mjs';
import { asksStatusDeadlineIndexes, checkLedger, monthOfReads, plantedCopy, verdictOf } from './plans.mjs';

describe('#4395 criterion 1: query plans on a 30-day record', { timeout: 1_800_000 }, () => {
  it('every SQL read inbox.read, sessions.read, status.read, ask.card, changes.read and the due-ask lookup run SEARCHes a 30-day fixture table and none scans one', async () => {
    const blocked = unbuilt();
    if (blocked) assert.fail(blocked);
    const home = tempHome();
    try {
      const { ledger, windows } = await monthOfReads(home);
      const problems = verdictOf(checkLedger(ledger, windows));
      assert.deepEqual(problems, [], `the query-plan check failed on the 30-day record:\n  ${problems.join('\n  ')}`);
    } finally {
      remove(home);
    }
  });

  it('the same query-plan check fails on a copy of the 30-day record whose asks(status, deadline) index is dropped', async () => {
    const blocked = unbuilt();
    if (blocked) assert.fail(blocked);
    const home = tempHome();
    try {
      const { ledger, windows } = await monthOfReads(home);
      const db = sqlite(ledger);
      let indexes;
      try {
        indexes = asksStatusDeadlineIndexes(db);
      } finally {
        db.close();
      }
      assert.ok(indexes.length > 0, 'the record has no index on asks led by status that holds deadline, so there is no asks(status, deadline) index for the planted schema to omit');
      const planted = plantedCopy(ledger, join(home, 'planted'));
      assert.deepEqual(planted.left, [], `the planted copy still holds ${planted.left.join(', ')}`);
      const problems = verdictOf(checkLedger(planted.file, windows));
      const asksScans = problems.filter((p) => / scans a 30-day fixture table:/.test(p) && /\(asks\)$/m.test(p));
      assert.ok(asksScans.length > 0, `with ${planted.dropped.join(', ')} dropped, the query-plan check reads no SCAN of asks:\n  ${problems.join('\n  ') || 'it passed'}`);
    } finally {
      remove(home);
    }
  });
});
