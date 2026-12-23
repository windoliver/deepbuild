import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { recorded, rows, send, session, withHub } from './hub.js';
import { lineOf } from './typed-session.js';

it('a stop replayed late while its monitor still watches is judged once the watch ends', async () => {
  const id = '9972eeee-0000-4000-8000-000000000001', prompt = 'Why does the build log stop there?';
  await withHub(async (root, home) => {
    const spool = join(root, 'spool');
    const hook = (event: string, fields: Record<string, unknown>) => send(join(root, 'hub.sock'), lineOf(home, id, event, fields));
    await hook('SessionStart', { source: 'startup' });
    writeFileSync(session(home, id).transcript, `${JSON.stringify({ type: 'user', promptId: 'p1', sessionId: id, message: { role: 'user', content: prompt }, origin: { kind: 'human' }, promptSource: 'typed', turnOrigin: 'human' })}\n`);
    await hook('UserPromptSubmit', { prompt, prompt_id: 'p1' });
    await hook('PostToolUse', { tool_name: 'Monitor', tool_input: { command: 'tail -F build.log', description: 'the build log', timeout_ms: 1_800_000 }, tool_use_id: 'toolu_1', tool_response: { taskId: 'bw997e4k2', timeoutMs: 1_800_000, persistent: false } });
    expect(await recorded(root, id, 'tool.after', 1)).toBe(1);
    mkdirSync(spool, { recursive: true, mode: 0o700 });
    writeFileSync(join(spool, 'spool.jsonl'), lineOf(home, id, 'Stop', { stop_hook_active: false, last_assistant_message: 'I armed a monitor on the build log.' }, { late: true }), { mode: 0o600 });
    await expect.poll(() => readdirSync(spool), { timeout: 20_000 }).toEqual([]);
    await hook('SessionEnd', { reason: 'prompt_input_exit' });
    await expect.poll(() => rows<{ kind: string }>(root, "SELECT kind FROM events WHERE session_id = ? AND kind IN ('agent.stop', 'session.end', 'claim.made') ORDER BY log_pos", id).map((r) => r.kind), { timeout: 20_000 }).toEqual(['agent.stop', 'session.end', 'claim.made']);
  });
}, 60_000);
