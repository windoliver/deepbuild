import { join } from 'node:path';
import { afterAll, expect, test } from 'vitest';
import { openRecord, ulid } from '../../../packages/record/src/index.ts';
import { cleanup, deep, eventMatching, rootOf, startHub, stopHub, type Line } from '../26/helpers.ts';
import { openTaskOf, typedWorld, UNKNOWN, unknownRef } from './helpers.ts';

const C2 = '#5146.3abc8a15';

afterAll(cleanup, 30_000); // deadline: every hub and agent this suite started is stopped by PID before the run ends

test(`${C2} a claim the record holds for a task_ref no task names says in deep status what it waits on`, async () => {
  const w = await typedWorld();
  const opened = await openTaskOf(w);
  const session = opened.session ?? w.session.id;
  const unknown = unknownRef(w);
  await stopHub(w.hub);
  const record = await openRecord({ path: join(rootOf(w.home), 'ledger.db'), now: Date.now });
  try {
    const ts = Date.now();
    await record.append({ writer: 'core', actor: 'you', scope: 'you', session, agent: 'claude-code' }, { v: 2, id: ulid(ts), kind: 'claim.made', ts, data: { task_ref: unknown, attempt: 1, commit: w.wt.commit, scope: 'session', predictions: [] } });
  } finally {
    await record.close();
  }
  const hub = await startHub(w.home);
  const made = await eventMatching(hub, (e) => e.kind === 'claim.made' && e.data?.task_ref === unknown, 30_000); // deadline: the restarted hub reads the claim the record holds
  if (!made) throw Error(`BLOCKED: the record holds no claim.made for ${unknown} after the restart`);
  let row: Line | undefined;
  let last = '';
  for (let tries = 0; !row && tries < 20; tries += 1) { // deadline: twenty reads of deep status while the restarted hub settles
    const read = await deep(w.home, ['status', '--json']);
    last = `exit ${String(read.code)}: ${read.stdout}${read.stderr}`;
    let parsed: Line | undefined;
    try { parsed = JSON.parse(read.stdout) as Line; } catch { parsed = undefined; }
    const rows = Array.isArray(parsed?.rows) ? parsed.rows as Line[] : [];
    row = rows.find((r) => r.session === session || r.id === `session:${session}` || r.id === `session:${w.session.id}`);
  }
  if (!row) throw Error(`BLOCKED: deep status --json lists no row for session ${session}: ${last.slice(0, 2000)}`);
  expect(row.word, `the session's row reads its unjudged claim: ${JSON.stringify(row)}`).not.toBe('PASS');
  expect(`${String(row.why)} ${String(row.waits_on)} ${JSON.stringify(row.flag ?? null)}`, `deep status says what the claim on ${unknown} waits on, naming its task_ref, not only that its checks have given no result yet: ${JSON.stringify(row)}`).toContain(UNKNOWN);
}, 300_000); // deadline: two hub starts, the session's hooks and the status reads
