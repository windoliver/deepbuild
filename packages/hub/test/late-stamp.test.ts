import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ulid } from '../src/wire.js';
import { hookLine, mcp, recorded, send, withHub } from './hub.js';

describe('a deep_* call whose PreToolUse deep-hook let through late and spooled', () => {
  it('binds by that spooled PreToolUse in a process that serves two sessions, before the next hook or beat replays the spool', async () => {
    await withHub(async (root, home) => {
      const work = join(home, 'work');
      const projects = join(home, '.claude', 'projects', work.replace(/[^a-zA-Z0-9]/g, '-'));
      mkdirSync(work, { recursive: true });
      mkdirSync(projects, { recursive: true });
      const [a, b] = ['1689eeee-0000-4000-8000-000000000001', '1689eeee-0000-4000-8000-000000000002'];
      const line = (session: string, event: string, extra: Record<string, unknown> = {}, more: Record<string, unknown> = {}) => {
        const transcript = join(projects, `${session}.jsonl`);
        writeFileSync(transcript, '', { flag: 'a' });
        return hookLine(ulid(Date.now()), event, { session_id: session, transcript_path: transcript, cwd: work, hook_event_name: event, ...extra }, { ppid: process.pid, ...more });
      };
      await send(join(root, 'hub.sock'), line(a, 'SessionStart', { source: 'startup' }));
      await send(join(root, 'hub.sock'), line(b, 'SessionStart', { source: 'startup' }));
      const client = mcp(home, work, false);
      try {
        await client.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '0' } });
        expect((await client.call('deep_status', {})).value?.session, 'two sessions in one process: the deep mcp binds to neither at its hello').toBeNull();
        const args = { task_ref: 'task:01K74G0A1B2C3D4E5F6G7H8J9K', attempt: 1, commit: '0'.repeat(40), scope: 'session', predictions: null };
        mkdirSync(join(root, 'spool'), { recursive: true, mode: 0o700 });
        writeFileSync(join(root, 'spool', 'spool.jsonl'), line(a, 'PreToolUse', { tool_name: 'mcp__deep__deep_claim', tool_input: args, tool_use_id: 'toolu_1' }, { late: true }), { mode: 0o600 });
        const claimed = await client.call('deep_claim', args);
        expect(claimed.isError, JSON.stringify(claimed.value)).toBe(false);
        expect(await recorded(root, a, 'claim.made', 1), 'the claim is A\'s').toBe(1);
      } finally {
        client.close();
      }
    });
  }, 60_000);
});
