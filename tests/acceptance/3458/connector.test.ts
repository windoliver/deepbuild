import { afterEach, describe, it } from 'vitest';
import {
  C4, approve, asksNaming, cleanup, connectorCall, expectHeld, expectRuns, handleOf, lastPos, makeWorld, must, newSession, questionOf, sessionStart, startHub, stopHub,
  typed, verdict,
} from './helpers.ts';

// deadline: cleanup stops this test's processes, and a hang there reads as a failure after a minute
afterEach(cleanup, 60_000);

describe(`${C4} a call to a claude.ai connector is held with one ask that says what it is, and a tool name not seen before is held again`, () => {
  it(`${C4} create_issue on the connector "claude.ai Forge" (source claudeai) is held by one ask saying it is a connector from your Claude account whose tools can't be listed from this machine; after your yes it runs, and update_issue, never seen before, is held again`, async (ctx) => {
    await verdict(ctx, async () => {
      const w = makeWorld();
      const hub = await startHub(w);
      const who = `${C4} [connector "claude.ai Forge"]`;
      try {
        const s = newSession(w);
        await sessionStart(s);
        await typed(s, 'File an issue for the login bug, then update it.');
        const since = await lastPos(hub);
        const first = await expectHeld(hub, s, connectorCall('Forge', 'create_issue'), { who: `${who} [create_issue]`, names: ['create_issue'], since });
        const asks = await asksNaming(hub, since, ['create_issue']);
        must(asks.length === 1, `${who} create_issue must be held with one ask; ${asks.length} asks name it: ${asks.map(handleOf).join(', ')}`);
        const q = questionOf(first.ask);
        must(/connector/i.test(q) && /claude account/i.test(q), `${who} ${handleOf(first.ask)} must say the server is a connector from your Claude account; it asks: "${q}"`);
        must(/\blist/i.test(q) && /this machine/i.test(q), `${who} ${handleOf(first.ask)} must say its tools can't be listed from this machine; it asks: "${q}"`);
        await expectRuns(hub, first, await approve(w, hub, first));

        const later = await lastPos(hub);
        await expectHeld(hub, s, connectorCall('Forge', 'update_issue'), { who: `${who} [update_issue, a tool name first seen after your yes]`, names: ['update_issue'], since: later });
      } finally {
        await stopHub(hub);
      }
    });
    // deadline: a hub start, two held calls and your answer, bounded for a loaded machine
  }, 600_000);
});
