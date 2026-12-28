import { appendFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { helperBuilt } from '@deepbuild/evidence';
import { describe, expect, it } from 'vitest';
import { ulid } from '../src/wire.js';
import { hookLine, recorded, send, session as sessionIn, withHub } from './hub.js';

const ACK_BUDGET_MS = 20;

const listsLive = (root: string, session: string): boolean => {
  try {
    const cursor = (JSON.parse(readFileSync(join(root, 'transcripts.json'), 'utf8')) as Record<string, { ended?: unknown; watch?: unknown }>)[session];
    return cursor !== undefined && !cursor.ended && cursor.watch !== undefined;
  } catch { return false; }
};

describe('a prompt typed into a live session as the first hook a restarted hub reads', () => {
  it("is acknowledged within deep-hook's 20 ms, so it is answered rather than spooled", async () => {
    expect(helperBuilt(), 'deep-evidence is built, so the prompt waits on a scrub').toBe(true);
    const session = '6c7d8e9f-1111-4222-8333-444455556666';
    await withHub(async (root, home, hub) => {
      const { transcript, payload } = sessionIn(home, session);
      const typed = (text: string, id: string) => {
        appendFileSync(transcript, `${JSON.stringify({ type: 'user', promptId: id, sessionId: session, message: { role: 'user', content: text }, origin: { kind: 'human' }, promptSource: 'typed', turnOrigin: 'human' })}\n`);
        return hookLine(ulid(Date.now()), 'UserPromptSubmit', payload('UserPromptSubmit', { prompt: text, prompt_id: id }));
      };
      const socket = join(root, 'hub.sock');
      await send(socket, hookLine(ulid(Date.now()), 'SessionStart', payload('SessionStart', { source: 'startup' })));
      await send(socket, typed('Fix the header test.', 'p1'));
      await recorded(root, session, 'user.ask', 1);
      await hub.restart();
      expect(listsLive(root, session), 'the stopped hub left the session live and its agent watched in transcripts.json').toBe(true);
      const line = typed('all done?', 'p2');
      const started = Date.now();
      expect(await send(socket, line)).toContain('"ack"');
      expect(Date.now() - started).toBeLessThan(ACK_BUDGET_MS);
    });
  }, 120_000);
});
