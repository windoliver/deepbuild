import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ulid } from '../src/wire.js';
import { approveChecks } from './approve-checks.js';
import { hookLine, recorded, reply, rows, send, session as sessionIn, withHub } from './hub.js';
import { idleAgent } from './stand-in.js';

async function recordHolds(root: string, kind: string, within: number): Promise<boolean> {
  for (const until = Date.now() + within; Date.now() < until; await new Promise((r) => setTimeout(r, 100))) {
    if (rows(root, 'SELECT 1 FROM events WHERE kind = ? LIMIT 1', kind).length) return true;
  }
  return false;
}

type Ended = 'held' | 'spooled late' | 'cut by the restart';

async function statusAfterRestart(stop: Ended): Promise<string> {
  const claude = idleAgent();
  const session = { held: '7c4f5a6b-1111-4222-8333-444455556666', 'spooled late': '8d5a6b7c-1111-4222-8333-444455556666', 'cut by the restart': '9e6b7c8d-1111-4222-8333-444455556666' }[stop];
  let shown = '';
  await withHub(async (root, home, hub) => {
    const { work, transcript, payload } = sessionIn(home, session);
    writeFileSync(join(home, 'confirm'), 'confirmed\n');
    await hub.restart({ DEEP_HUB_TEST_CONFIRM: join(home, 'confirm') });
    writeFileSync(join(home, '.claude.json'), JSON.stringify({ projects: { [work]: { hasTrustDialogAccepted: true } } }));
    writeFileSync(join(work, 'header.mjs'), 'export const header = "a";\n');
    if (stop === 'cut by the restart') writeFileSync(join(work, 'slow.mjs'), 'setTimeout(() => {}, 20_000);\n');
    await approveChecks(root, home, work, stop === 'cut by the restart' ? { slow: 'node slow.mjs' } : {});
    execFileSync('git', ['-c', 'core.hooksPath=/dev/null', 'checkout', '-q', '-b', 'fix'], { cwd: work });
    const line = (event: string, extra: Record<string, unknown> = {}, more: Record<string, unknown> = {}) => hookLine(ulid(Date.now()), event, payload(event, extra), { ppid: claude.pid, ...more });
    const socket = join(root, 'hub.sock');
    const typed = (text: string, id: string) => appendFileSync(transcript, `${JSON.stringify({ type: 'user', promptId: id, sessionId: session, message: { role: 'user', content: text }, origin: { kind: 'human' }, promptSource: 'typed', turnOrigin: 'human' })}\n`);
    await send(socket, line('SessionStart', { source: 'startup' }));
    typed('Fix the header test.', 'p1');
    await send(socket, line('UserPromptSubmit', { prompt: 'Fix the header test.', prompt_id: 'p1' }));
    const edit = { tool_name: 'Edit', tool_input: { file_path: join(work, 'header.mjs'), old_string: 'a', new_string: 'b' }, tool_use_id: 'toolu_1' };
    await send(socket, line('PreToolUse', edit));
    writeFileSync(join(work, 'header.mjs'), 'export const header = "b";\n');
    await send(socket, line('PostToolUse', { ...edit, tool_response: { filePath: join(work, 'header.mjs') } }));
    await recorded(root, session, 'tool.after', 1);
    const stopLine = line('Stop', { stop_hook_active: false, last_assistant_message: 'Done: the header test passes.' }, stop === 'held' ? {} : { late: true });
    if (stop === 'held') await reply(socket, stopLine);
    if (stop === 'cut by the restart') {
      reply(socket, stopLine).catch(() => undefined);
      expect(await recordHolds(root, 'run.started', 30_000), 'the slow check runs when the hub restarts').toBe(true);
    }
    await hub.restart({ DEEP_HUB_TEST_CONFIRM: join(home, 'confirm') }, async () => {
      if (stop === 'held') return;
      mkdirSync(join(root, 'spool'), { recursive: true, mode: 0o700 });
      writeFileSync(join(root, 'spool', 'spool.jsonl'), stopLine, { mode: 0o600 });
    });
    if (stop === 'cut by the restart') expect(await recordHolds(root, 'verdict.made', 60_000), 'the cut claim has its verdict before the question').toBe(true);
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
  it('is answered from the record in the model\'s place, reading INCONCLUSIVE, when the restart cut the stop\'s check short', async () => {
    const shown = await statusAfterRestart('cut by the restart');
    expect(shown).toContain('"decision":"block"');
    expect(shown).toContain('INCONCLUSIVE');
  }, 180_000);
});
