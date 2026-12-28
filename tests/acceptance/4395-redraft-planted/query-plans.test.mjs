import assert from 'node:assert/strict';
import { test } from 'node:test';
import { asksIndexesLedByStatusDeadline, describeFindings, dropIndexes, queryPlanCheck, runReadsOnSeededHub, scratchHome } from './helpers.mjs';

const READ_NAMES = ['inbox.read', 'sessions.read', 'status.read', 'ask.card', 'changes.read'];

test('#4395.951dacbc the SQL inbox.read, sessions.read, status.read, ask.card and the claim and verdict lookup run on a 30-day record plans each read with SEARCH and no unintended SCAN of a fixture table', { timeout: 1_800_000 }, async (t) => {
  const { ledger, ran } = await runReadsOnSeededHub(scratchHome(t));
  for (const name of READ_NAMES) assert.ok(ran[name]?.length > 0, `BLOCKED: no SQL was captured for ${name}`);
  const check = queryPlanCheck(ledger, ran);
  const unsearched = READ_NAMES.filter((name) => check.searched[name] === 0);
  assert.deepEqual(
    { unintendedScans: check.findings.length, readsWithoutSearch: unsearched },
    { unintendedScans: 0, readsWithoutSearch: [] },
    `on the fixture tables ${check.tables.join(', ')}:\n${describeFindings(check.findings)}`,
  );
});

test('#4395.951dacbc the query-plan check fails a planted schema that drops the asks index led by (status, deadline), naming a SCAN of asks', { timeout: 1_800_000 }, async (t) => {
  const { ledger, ran } = await runReadsOnSeededHub(scratchHome(t));
  const planted = asksIndexesLedByStatusDeadline(ledger);
  assert.ok(planted.length > 0, 'the record has no asks index led by (status, deadline), so there is nothing for the planted schema to omit');
  dropIndexes(ledger, planted);
  assert.deepEqual(asksIndexesLedByStatusDeadline(ledger), [], 'the planted schema still holds an asks index led by (status, deadline)');
  const check = queryPlanCheck(ledger, ran);
  const asksScans = check.findings.filter((f) => f.table === 'asks');
  assert.ok(asksScans.length > 0, `with ${planted.join(', ')} dropped the check found no unintended SCAN of asks; its findings:\n${describeFindings(check.findings) || '  none'}`);
});
