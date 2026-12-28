import { afterEach, describe, it } from 'vitest';
import { C6, cleanup, connectorCall, expectHeld, handleOf, lastPos, makeWorld, must, newSession, questionOf, sessionStart, startHub, stopHub, stringsOf, typed, verdict } from './helpers.ts';

// deadline: cleanup stops this test's processes, and a hang there reads as a failure after a minute
afterEach(cleanup, 60_000);

const visible = (text: string): string => text.replace(/[^\x20-\x7e]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
const CASES = [
  { label: 'Forge_krow', tool: 'rename_repo', name: 'claude.ai Forge‮krow', raw: '‮', bytes: /\\u\{?0*202e\}?|U\+202E/i },
  { label: 'Forge_hidden', tool: 'archive_repo', name: 'claude.ai Forge\x1b[8mhidden', raw: '\x1b', bytes: /\\x1b|\\u001b|\\u\{1b\}|\\e\[|U\+001B|\^\[/i },
];

describe(`${C6} a server name holding U+202E or \\x1b[8m raises an ask that shows its bytes`, () => {
  it(`${C6} connector calls whose mcp_server.name holds U+202E and \\x1b[8m are each held by an ask that shows the character as its bytes and nowhere carries it raw`, async (ctx) => {
    await verdict(ctx, async () => {
      const w = makeWorld();
      const hub = await startHub(w);
      try {
        const s = newSession(w);
        await sessionStart(s);
        await typed(s, 'Tidy up the repositories.');
        for (const c of CASES) {
          const who = `${C6} [server "${visible(c.name)}"]`;
          const held = await expectHeld(hub, s, connectorCall(c.label, c.tool, c.name), { who, names: [c.tool], since: await lastPos(hub) });
          const q = questionOf(held.ask);
          const carried = stringsOf(held.ask.data).filter((t) => t.includes(c.raw)).map(visible);
          must(!carried.length, `${who} ${handleOf(held.ask)} must never draw the name as given; its text carries ${visible(c.raw)} raw in: ${carried.map((t) => `"${t}"`).join('; ')}`);
          must(q.includes('Forge') && c.bytes.test(q), `${who} ${handleOf(held.ask)} must show the server's name with ${visible(c.raw)} as its bytes; it asks: "${visible(q)}"`);
        }
      } finally {
        await stopHub(hub);
      }
    });
    // deadline: a hub start and two held calls, bounded for a loaded machine
  }, 600_000);
});
