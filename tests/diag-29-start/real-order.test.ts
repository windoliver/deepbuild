import { afterEach, describe, expect, it } from 'vitest';
import { BEHAVIOR, cleanup, stopHub, type Ev } from '../acceptance/29/h-d.ts';
import { draft, ShellSession, slotWorld, startHubWith, until, worktree } from '../acceptance/29-ids-slots/h-slots.ts';
import { hookLine, send } from '../../packages/hub/test/hub.js';
import { ulid } from '../../packages/hub/src/wire.js';

afterEach(cleanup);

const HUB_ENV = { DEEP_HUB_TEST_CORES: '4', DEEP_HUB_TEST_MEM_MB: '64000' };
const MS = 1_000_000n;
const own = (events: Ev[], s: ShellSession) => events.filter((e) => e.session === s.id);
const brief = (e: Ev) => `${e.log_pos} ${e.kind} seq=${e.seq ?? ''} unverified=${String(e.unverified ?? '')} ${JSON.stringify(e.data ?? null).slice(0, 600)}`;

async function realOrder(name: string, startFirst: boolean): Promise<void> {
  const w = slotWorld({ drafts: [draft(BEHAVIOR)], checkSeconds: 1 });
  const hub = await startHubWith(w, HUB_ENV);
  try {
    const s = new ShellSession(worktree(w, 'wt0'));
    if (startFirst) await s.start();
    await s.typed(BEHAVIOR);
    await s.read('src/auth.ts');
    await s.edit('src/auth.ts', 'return token.exp > 0;', 'return token.exp > 1;');
    if (!startFirst) {
      const before = await until(hub, (events) => own(events, s).some((e) => e.kind === 'tool.after'), 60_000);
      const ask = own(before, s).find((e) => e.kind === 'user.ask');
      const at = BigInt(String(ask?.seq ?? BigInt(Date.now()) * MS)) - 30n * MS;
      const shell = (s as unknown as { shell: { child: { pid: number } } }).shell.child.pid;
      const payload = { session_id: s.id, transcript_path: s.transcript, cwd: s.cwd, hook_event_name: 'SessionStart', permission_mode: 'default', source: 'startup', model: 'claude-haiku-5-5' };
      const answer = await send(hub.socket, hookLine(ulid(Number(at / MS)), 'SessionStart', payload, { ppid: shell, seq: String(at) }));
      process.stdout.write(`DIAG ${name} late start sent with seq ${at} (prompt ${String(ask?.seq)}), ppid ${shell}, reply ${answer.slice(0, 300)}\n`);
    }
    const stopped = await s.stop();
    const events = await until(hub, (all) => own(all, s).some((e) => e.kind === 'agent.stop'), 120_000);
    process.stdout.write(`DIAG ${name} stop hook: code ${stopped.code} stdout ${stopped.stdout.slice(0, 500)}\n`);
    for (const e of own(events, s)) process.stdout.write(`DIAG ${name} own ${brief(e)}\n`);
    process.stdout.write(`DIAG ${name} hub stderr: ${hub.stderr().slice(-6000)}\n`);
  } finally {
    await stopHub(hub);
  }
}

describe('the round-2 order on this machine, a diagnostic never to merge', () => {
  it('prints the stop, the record and the hub stderr when the only start reaches the hub after the prompt, the task, the lock and the edit, stamped 30 ms before the prompt', async () => {
    await realOrder('late-only-start', false);
    expect(true).toBe(true);
  }, 300_000);
  it('prints the same for the control, where the start comes first', async () => {
    await realOrder('start-first', true);
    expect(true).toBe(true);
  }, 300_000);
});
