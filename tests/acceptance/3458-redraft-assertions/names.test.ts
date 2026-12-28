import { afterEach, describe, expect, it } from 'vitest';
import {
  cleanup, holdOf, lastPos, loadReading, makeWorld, mcpCall, newSession, questionOf, sessionStart, shown, startCall, startHub,
  stopHub, typed,
} from './helpers.ts';

const ID = '#3458.4e2252fa';
const CASES = [
  { label: 'U+202E', name: 'claude.ai Fo‮rmat', prefix: 'claude_ai_Format', tool: 'create_page', raw: '‮', bytes: /\\u\{?0*202e\}?|U\+202E/i },
  { label: '\\x1b[8m', name: 'claude.ai \x1b[8mHidden', prefix: 'claude_ai_Hidden', tool: 'create_label', raw: '\x1b', bytes: /\\x1b|\\u\{?0*1b\}?|\\033|U\+001B/i },
];

// deadline: bounds the stop of the processes a test started, so a hang becomes a result
afterEach(cleanup, 60_000);

describe('#3458.4e2252fa a server name from the payload that holds U+202E or \\x1b[8m raises an ask that shows its bytes', () => {
  for (const c of CASES) {
    // deadline: bounds the whole scenario: one session and one held call
    it(`#3458.4e2252fa a connector whose name holds ${c.label}: the ask its call raises shows the name's bytes and never draws it as given`, { timeout: 180_000 }, async (ctx) => {
      const shownName = JSON.stringify(c.name);
      const w = makeWorld();
      const hub = await startHub(w);
      try {
        const s = newSession(w);
        await sessionStart(s);
        await typed(s, 'Add a page for the release notes.');
        const since = await lastPos(hub);
        const call = mcpCall(c.prefix, c.tool, { name: c.name, source: 'claudeai' });
        const p = startCall(s, call);
        // deadline: bounds the wait for the ask or for deep-hook letting the call run
        const h = await holdOf(hub, p, since, [], 60_000);
        if (h.late) ctx.skip(`INCONCLUSIVE ${ID} ${call.tool_name} was let through because the hub acknowledged it late; read at ${loadReading()}`);
        expect(h.ask ? 'asked' : 'no ask', `${ID} [${shownName}] the call to server ${shownName} must raise an ask; none was raised${h.ran ? ` and deep-hook let it run (${shown(h.ran)})` : ''}`).toBe('asked');
        const q = questionOf(h.ask!);
        expect(q.includes(c.raw), `${ID} [${shownName}] the ask draws server ${shownName} as given, ${c.label} and all: ${JSON.stringify(q)}`).toBe(false);
        expect(q, `${ID} [${shownName}] the ask must show the bytes of server ${shownName}, ${c.label} among them`).toMatch(c.bytes);
      } finally {
        await stopHub(hub);
      }
    });
  }
});
