import { afterEach, it } from 'vitest';
import { allEvents, cleanup, stopHub } from '../../../tests/acceptance/29/h-d.ts';
import { PASSING, secondAskOnTheSameTree } from './carry-two-asks.js';

afterEach(cleanup);

it('prints every event of the two-asks scene with the same bytes', async () => {
  const r = await secondAskOnTheSameTree(PASSING);
  try {
    for (const e of await allEvents(r.hub)) console.log(`DIAG ${e.log_pos} ${e.kind} ${e.subject ?? ''} ${e.session ?? ''} ${JSON.stringify(e.data).slice(0, 2500)}`);
    console.log(`DIAG result ${JSON.stringify({ runs: r.runs, outcome: r.outcome, first: r.firstOutcome })}`);
  } finally { await stopHub(r.hub); }
}, 8 * 60_000);
