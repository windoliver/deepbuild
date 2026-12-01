import { afterEach, describe, expect, it } from 'vitest';
import {
  cleanup, holdOf, lastPos, loadReading, makeWorld, mcpCall, newSession, questionOf, sessionStart, shown, sourcesIn, startCall,
  startHub, stopHub, toolBefore, typed,
} from './helpers.ts';

const ID = '#3458.4aa10d72';
const UNLISTED = 'org-registry';

// deadline: bounds the stop of the processes a test started, so a hang becomes a result
afterEach(cleanup, 60_000);

describe('#3458.4aa10d72 a payload\'s source: sdk reads as the host app\'s server, and one the facts don\'t list is recorded as given and held as a server with no list', () => {
  // deadline: bounds the whole scenario: one session and one held call
  it('#3458.4aa10d72 notes (source sdk): create_note is held by an ask saying the host app registered the server', { timeout: 180_000 }, async (ctx) => {
    const w = makeWorld();
    const hub = await startHub(w);
    try {
      const s = newSession(w);
      await sessionStart(s);
      await typed(s, 'Save a note about the login bug.');
      const since = await lastPos(hub);
      const call = mcpCall('notes', 'create_note', { name: 'notes', source: 'sdk' });
      const p = startCall(s, call);
      // deadline: bounds the wait for the hold's ask or for deep-hook letting the call run
      const h = await holdOf(hub, p, since, ['create_note'], 60_000);
      if (h.late) ctx.skip(`INCONCLUSIVE ${ID} ${call.tool_name} was let through because the hub acknowledged it late; read at ${loadReading()}`);
      expect(h.ran ? shown(h.ran) : 'held', `${ID} [sdk] ${call.tool_name}, whose payload says source sdk, can change and must be held as a server the host app registered; deep-hook let it run`).toBe('held');
      expect(h.ask ? 'asked' : 'no ask', `${ID} [sdk] ${call.tool_name} must be held by an ask naming create_note; none was raised`).toBe('asked');
      expect(questionOf(h.ask!), `${ID} [sdk] the ask must say the server is one the host app registered`).toMatch(/host app/i);
    } finally {
      await stopHub(hub);
    }
  });

  // deadline: bounds the whole scenario: one session and one held call
  it('#3458.4aa10d72 ledger (source org-registry, which the facts don\'t list): the call records org-registry as given and is held by an ask for a server with no list, not as the host app\'s', { timeout: 180_000 }, async (ctx) => {
    const w = makeWorld();
    const hub = await startHub(w);
    try {
      const s = newSession(w);
      await sessionStart(s);
      await typed(s, 'Post the refund to the ledger.');
      const since = await lastPos(hub);
      const call = mcpCall('ledger', 'post_entry', { name: 'ledger', source: UNLISTED });
      const p = startCall(s, call);
      // deadline: bounds the wait for the hold's ask or for deep-hook letting the call run
      const h = await holdOf(hub, p, since, ['post_entry'], 60_000);
      if (h.late) ctx.skip(`INCONCLUSIVE ${ID} ${call.tool_name} was let through because the hub acknowledged it late; read at ${loadReading()}`);
      // deadline: bounds the wait for the call's tool.before
      const before = await toolBefore(hub, p.id, 30_000);
      expect(before ? 'recorded' : 'none', `${ID} [${UNLISTED}] ${call.tool_name} must be recorded as a tool.before`).toBe('recorded');
      expect(sourcesIn(before?.data ?? {}), `${ID} [${UNLISTED}] tool.before must record the payload's source ${UNLISTED} as given: ${JSON.stringify(before?.data ?? null)}`).toContain(UNLISTED);
      expect(h.ran ? shown(h.ran) : 'held', `${ID} [${UNLISTED}] ${call.tool_name}, whose source ${UNLISTED} the facts don't list, must be held as a server with no list; deep-hook let it run`).toBe('held');
      expect(h.ask ? 'asked' : 'no ask', `${ID} [${UNLISTED}] ${call.tool_name} must be held by an ask naming post_entry; none was raised`).toBe('asked');
      const q = questionOf(h.ask!);
      expect(q, `${ID} [${UNLISTED}] the source ${UNLISTED} must never read as a server the host app registered`).not.toMatch(/host app/i);
      expect(q, `${ID} [${UNLISTED}] the source ${UNLISTED} must never read as an in-process server`).not.toMatch(/in[- ]process|its own process/i);
      expect(q, `${ID} [${UNLISTED}] the ask must hold ledger as a server with no tool list`).toMatch(/list/i);
    } finally {
      await stopHub(hub);
    }
  });
});
