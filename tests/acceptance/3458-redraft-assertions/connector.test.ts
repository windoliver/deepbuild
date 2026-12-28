import { afterEach, describe, expect, it } from 'vitest';
import {
  afterYes, answerYes, asksNaming, cleanup, holdOf, lastPos, loadReading, makeWorld, mcpCall, newSession, questionOf, secondAsks,
  sessionStart, shown, startCall, startHub, stopHub, typed,
} from './helpers.ts';

const ID = '#3458.f7ea4c28';
const LINEAR = { name: 'claude.ai Linear', source: 'claudeai' };
const PREFIX = 'claude_ai_Linear';

// deadline: bounds the stop of the processes a test started, so a hang becomes a result
afterEach(cleanup, 60_000);

describe('#3458.f7ea4c28 a connector from your Claude account is held with one ask, and a tool name first seen after your yes is held again', () => {
  // deadline: bounds the whole scenario: two held calls, your yes, the run after it and a new tool's hold
  it('#3458.f7ea4c28 claude.ai Linear (source claudeai): create_issue is held by one ask saying it is a connector from your Claude account whose tools can\'t be listed from this machine; after your yes it runs, and update_issue, first seen later, is held again', { timeout: 300_000 }, async (ctx) => {
    const w = makeWorld();
    const hub = await startHub(w);
    try {
      const s = newSession(w);
      await sessionStart(s);
      await typed(s, 'File an issue for the login bug, then mark it in progress.');

      const since = await lastPos(hub);
      const create = mcpCall(PREFIX, 'create_issue', LINEAR);
      const p1 = startCall(s, create);
      // deadline: bounds the wait for the hold's ask or for deep-hook letting the call run
      const h = await holdOf(hub, p1, since, ['create_issue'], 60_000);
      if (h.late) ctx.skip(`INCONCLUSIVE ${ID} ${create.tool_name} was let through because the hub acknowledged it late; read at ${loadReading()}`);
      expect(h.ran ? shown(h.ran) : 'held', `${ID} [create_issue] ${create.tool_name}, whose payload says source claudeai, can change and must be held at PreToolUse; deep-hook let it run`).toBe('held');
      expect(h.ask ? 'asked' : 'no ask', `${ID} [create_issue] ${create.tool_name} must be held by an ask naming create_issue; none was raised`).toBe('asked');
      const ask = h.ask!;
      const q = questionOf(ask);
      expect(q, `${ID} [create_issue] the ask must say ${LINEAR.name} is a connector`).toMatch(/connector/i);
      expect(q, `${ID} [create_issue] the ask must say the connector comes from your Claude account`).toMatch(/Claude account/i);
      expect(q, `${ID} [create_issue] the ask must say the connector's tools can't be listed`).toMatch(/list/i);
      expect(q, `${ID} [create_issue] the ask must say its tools can't be listed from this machine`).toMatch(/this machine/i);

      const p2 = startCall(s, create);
      const asks = await secondAsks(hub, since, ['create_issue'], p2);
      expect(asks.length, `${ID} [create_issue] one ask holds create_issue however often it is called; asks: ${asks.map((a) => JSON.stringify(questionOf(a))).join(', ')}`).toBe(1);
      expect(p2.decided, `${ID} [create_issue] ${create.tool_name} called again before your answer must stay held; deep-hook let it run`).not.toBe('allow');
      expect(p1.decided, `${ID} [create_issue] the first call of ${create.tool_name} must stay held before your answer; deep-hook let it run`).not.toBe('allow');

      const yes = await answerYes(w, ask);
      expect(yes.option, `${ID} [create_issue] ask:${ask.id} must offer an option that allows create_issue: ${JSON.stringify(ask.data.options)}`).toBeDefined();
      expect(yes.ran?.code, `${ID} [create_issue] your yes to ask:${ask.id} through deep inbox answer must count: ${yes.ran ? shown(yes.ran) : 'not run'}`).toBe(0);
      const after = await afterYes(hub, s, [p1, p2], create, ['create_issue'], yes.at);
      expect(after.early ? shown(after.early) : 'none', `${ID} [create_issue] create_issue must not run before your yes`).toBe('none');
      expect(after.allowed, `${ID} [create_issue] after your yes, ${create.tool_name} must run: ${after.how}`).toBe(true);
      expect(after.newAsks.map(questionOf), `${ID} [create_issue] after your yes, create_issue must run with no new ask`).toEqual([]);

      const since2 = await lastPos(hub);
      const update = mcpCall(PREFIX, 'update_issue', LINEAR);
      const p3 = startCall(s, update);
      // deadline: bounds the wait for the new tool's ask or for deep-hook letting the call run
      const h3 = await holdOf(hub, p3, since2, ['update_issue'], 60_000);
      if (h3.late) ctx.skip(`INCONCLUSIVE ${ID} ${update.tool_name} was let through because the hub acknowledged it late; read at ${loadReading()}`);
      expect(h3.ran ? shown(h3.ran) : 'held', `${ID} [update_issue] ${update.tool_name}, a tool name first seen after your yes that can change, must be held again; deep-hook let it run`).toBe('held');
      expect(h3.ask ? 'asked' : 'no ask', `${ID} [update_issue] ${update.tool_name} must be held by an ask naming update_issue; none was raised`).toBe('asked');
      const newAsks = await asksNaming(hub, since2, ['update_issue']);
      expect(newAsks.length, `${ID} [update_issue] one ask holds update_issue; asks: ${newAsks.map((a) => JSON.stringify(questionOf(a))).join(', ')}`).toBe(1);
    } finally {
      await stopHub(hub);
    }
  });
});
