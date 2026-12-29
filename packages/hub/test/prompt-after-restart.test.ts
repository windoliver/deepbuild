import { spawnSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { helperBuilt } from '@deepbuild/evidence';
import { describe, expect, it } from 'vitest';
import { recorded, session as sessionIn, withHub } from './hub.js';

const DEEP_HOOK = fileURLToPath(new URL('../../../target/debug/deep-hook', import.meta.url));

const listsLive = (root: string, session: string): boolean => {
  try {
    const cursor = (JSON.parse(readFileSync(join(root, 'transcripts.json'), 'utf8')) as Record<string, { ended?: unknown; watch?: unknown }>)[session];
    return cursor !== undefined && !cursor.ended && cursor.watch !== undefined;
  } catch { return false; }
};

describe('a status question typed into a live session as the first hook a restarted hub reads', () => {
  it("reaches the hub within deep-hook's 20 ms and is answered from the record, not spooled and let through empty", async () => {
    expect(helperBuilt(), 'deep-evidence is built, so the prompt waits on a scrub').toBe(true);
    const session = '6c7d8e9f-1111-4222-8333-444455556666';
    await withHub(async (root, home, hub) => {
      const { work, transcript, payload } = sessionIn(home, session);
      const hook = (event: string, extra: Record<string, unknown>) => spawnSync(DEEP_HOOK, ['claude-code', event], { cwd: work, input: JSON.stringify(payload(event, extra)), env: { ...process.env, HOME: home }, encoding: 'utf8' });
      const typed = (text: string, id: string) => {
        appendFileSync(transcript, `${JSON.stringify({ type: 'user', promptId: id, sessionId: session, message: { role: 'user', content: text }, origin: { kind: 'human' }, promptSource: 'typed', turnOrigin: 'human' })}\n`);
        return hook('UserPromptSubmit', { prompt: text, prompt_id: id });
      };
      expect(hook('SessionStart', { source: 'startup' }).status).toBe(0);
      expect(typed('Fix the header test.', 'p1').status).toBe(0);
      await recorded(root, session, 'user.ask', 1);
      await hub.restart();
      expect(listsLive(root, session), 'the stopped hub left the session live and its agent watched in transcripts.json').toBe(true);
      const asked = typed('all done?', 'p2');
      expect(asked.stdout, `deep-hook's stderr: ${asked.stderr}`).toContain('"decision":"block"');
    });
  }, 120_000);
});
