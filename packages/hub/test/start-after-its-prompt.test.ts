import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ulid } from '../src/wire.js';
import { hookLine, recorded, reply, send, session as sessionIn, withHub } from './hub.js';
import { idleAgent } from './stand-in.js';

describe('a session whose start reaches the hub after its own prompt', () => {
  it('is judged at a stop after an edit: the start stamped before the prompt resets nothing, so the reply carries the line and the turn makes its claim', async () => {
    const claude = idleAgent();
    const session = '91fc3212-1111-4222-8333-444455556666';
    await withHub(async (root, home) => {
      const { work, transcript, payload } = sessionIn(home, session);
      const stamp = BigInt(Date.now()) * 1_000_000n;
      const hook = (event: string, extra: Record<string, unknown>, at: bigint) => send(join(root, 'hub.sock'), hookLine(ulid(Number(at / 1_000_000n)), event, payload(event, extra), { ppid: claude.pid, seq: String(at) }));
      writeFileSync(transcript, `${JSON.stringify({ type: 'user', promptId: 'p1', sessionId: session, message: { role: 'user', content: 'Fix the header test.' }, origin: { kind: 'human' }, promptSource: 'typed', turnOrigin: 'human' })}\n`, { flag: 'a' });
      await hook('UserPromptSubmit', { prompt: 'Fix the header test.', prompt_id: 'p1' }, stamp + 30_000_000n);
      await hook('SessionStart', { source: 'startup' }, stamp);
      expect(await recorded(root, session, 'session.start', 1), 'the start is in the record after its prompt').toBe(1);
      const edit = { tool_name: 'Edit', tool_input: { file_path: join(work, 'header.test.ts'), old_string: 'a', new_string: 'b' }, tool_use_id: 'toolu_1' };
      await hook('PreToolUse', edit, stamp + 60_000_000n);
      await hook('PostToolUse', { ...edit, tool_response: { filePath: join(work, 'header.test.ts') } }, stamp + 90_000_000n);
      expect(await recorded(root, session, 'tool.after', 1)).toBe(1);
      const stopped = await reply(join(root, 'hub.sock'), hookLine(ulid(Date.now()), 'Stop', payload('Stop', { stop_hook_active: false, last_assistant_message: 'Done.' }), { ppid: claude.pid }));
      expect(stopped.stdout, 'a stop whose turn edited is judged, and its reply carries the line, never nothing').toMatch(/"systemMessage":"says done · next: DeepBuild · session\/[0-9a-f]{8}\/[0-9A-HJKMNP-TV-Z]{26}"/);
      expect(await recorded(root, session, 'claim.made', 1), 'the turn\'s claim is made at that stop').toBe(1);
    });
  }, 60_000);
});
