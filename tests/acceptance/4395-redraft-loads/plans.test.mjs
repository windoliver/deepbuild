import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { AC1, connectedHub, plansOf, sizeOf, statementsRun, thirtyDayRecord, unintendedScans } from './helpers.mjs';

test(`AC1 ${AC1}: on the 30-day record, inbox.read, sessions.read, status.read, ask.card and the claim and verdict lookups they run plan every hot-table read as a SEARCH or an index, with zero full-table SCAN, and the open-asks read searches asks by status`, { timeout: 1_800_000 }, async (t) => {
  const { home, openAsk } = await thirtyDayRecord(t);
  const statements = join(home, 'statements.jsonl');
  const { hub, request } = await connectedHub(t, home, statements);
  const surfaces = [
    ['inbox.read', {}],
    ['sessions.read', {}],
    ['status.read', {}],
    ['ask.card', { ask: `ask:${openAsk}` }],
  ];
  const plans = {};
  for (const [method, params] of surfaces) {
    const from = sizeOf(statements);
    await request(method, params);
    plans[method] = plansOf(join(hub.root, 'ledger.db'), statementsRun(statements, from, sizeOf(statements)));
  }
  const ran = Object.entries(plans).filter(([, list]) => !list.some((plan) => plan.read.length)).map(([method]) => method);
  assert.deepEqual(ran, [], `these reads ran no statement over a hot table, so nothing of theirs was planned: ${ran.join(', ')}`);
  const every = Object.values(plans).flat();
  const unplanned = every.filter((plan) => plan.lines.some((line) => line.startsWith('UNPLANNED'))).map((plan) => `${plan.lines.join(' | ')} for ${plan.sql.slice(0, 200)}`);
  assert.deepEqual(unplanned, [], 'a statement the reads ran could not be planned');
  const claimsAndVerdicts = every.filter((plan) => plan.read.some(({ table }) => table === 'claims' || table === 'verdicts'));
  assert.ok(claimsAndVerdicts.length > 0, 'no claim or verdict lookup ran under these reads, so none was planned');
  const scans = Object.entries(plans).flatMap(([method, list]) => unintendedScans(list).map((line) => `${method}: ${line}`));
  assert.deepEqual(scans, [], `full-table SCANs on the 30-day record:\n${scans.join('\n')}`);
  const asksByStatus = plans['inbox.read'].filter((plan) => /\bstatus\b/i.test(plan.sql) && plan.read.some(({ table, how }) => table === 'asks' && how === 'SEARCH'));
  assert.ok(asksByStatus.length > 0, `inbox.read read asks by status with no SEARCH of asks: ${JSON.stringify(plans['inbox.read'].filter((plan) => plan.read.some(({ table }) => table === 'asks')).map((plan) => [plan.sql.slice(0, 200), plan.lines]))}`);
});
