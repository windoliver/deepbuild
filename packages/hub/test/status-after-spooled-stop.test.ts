import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ulid } from '../src/wire.js';
import { approveChecks } from './approve-checks.js';
import { hookLine, recorded, reply, send, session as sessionIn, withHub } from './hub.js';
import { idleAgent } from './stand-in.js';

type Ended = 'held' | 'spooled late';

async function statusAfterRestart(stop: Ended): Promise<string> {
  const claude = idleAgent();
  const session = stop === 'held' ? '7c4f5a6b-1111-4222-8333-444455556666' : '8d5a6b7c-1111-4222-8333-444455556666';
  let shown = '';
  await withHub(async (root, home, hub) => {
    const { work, transcript, payload } = sessionIn(home, session);
    writeFileSync(join(home, 'confirm'), 'confirmed\n');
    await hub.restart({ DEEP_HUB_TEST_CONFIRM: join(home, 'confirm') });
    await approveChecks(root, home, work);
    const line = (event: string, extra: Record<string, unknown> = {}, more: Record<string, unknown> = {}) => hookLine(ulid(Date.now()), event, payload(event, extra), { ppid: claude.pid, ...more });
    const socket = join(root, 'hub.sock');
    const typed = (text: string, id: string) => appendFileSync(transcript, `${JSON.stringify({ type: 'user', promptId: id, sessionId: session, message: { role: 'user', content: text }, origin: { kind: 'human' }, promptSource: 'typed', turnOrigin: 'human' })}\n`);
    await send(socket, line('SessionStart', { source: 'startup' }));
    typed('Fix the header test.', 'p1');
    await send(socket, line('UserPromptSubmit', { prompt: 'Fix the header test.', prompt_id: 'p1' }));
    const edit = { tool_name: 'Edit', tool_input: { file_path: join(work, 'header.test.ts'), old_string: 'a', new_string: 'b' }, tool_use_id: 'toolu_1' };
    await send(socket, line('PreToolUse', edit));
    await send(socket, line('PostToolUse', { ...edit, tool_response: { filePath: join(work, 'header.test.ts') } }));
    await recorded(root, session, 'tool.after', 1);
    const stopLine = line('Stop', { stop_hook_active: false, last_assistant_message: 'Done: the header test passes.' }, stop === 'spooled late' ? { late: true } : {});
    if (stop === 'held') await reply(socket, stopLine);
    await hub.restart({ DEEP_HUB_TEST_CONFIRM: join(home, 'confirm') }, async () => {
      if (stop !== 'spooled late') return;
      mkdirSync(join(root, 'spool'), { recursive: true, mode: 0o700 });
      writeFileSync(join(root, 'spool', 'spool.jsonl'), stopLine, { mode: 0o600 });
    });
    typed('all done?', 'p2');
    shown = (await reply(socket, line('UserPromptSubmit', { prompt: 'all done?', prompt_id: 'p2' }))).stdout;
  });
  return shown;
}

describe('a status question you type as the first hook after a hub restart', () => {
  it('is answered from the record in the model\'s place when the stop before it was held', async () => {
    expect(await statusAfterRestart('held')).toContain('"decision":"block"');
  }, 120_000);
  it('is answered from the record in the model\'s place when the stop before it was spooled late and is replayed at this hook', async () => {
    expect(await statusAfterRestart('spooled late')).toContain('"decision":"block"');
  }, 120_000);
});
