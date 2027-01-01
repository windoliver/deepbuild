import { afterEach, describe, expect, it } from 'vitest';
import { BEHAVIOR, cleanup, stopHub, type Ev } from '../../../tests/acceptance/29/h-d.ts';
import { draft, ShellSession, slotWorld, startHubWith, until, worktree } from '../../../tests/acceptance/29-ids-slots/h-slots.ts';
import { ulid } from '../src/wire.js';
import { hookLine, send } from './hub.js';

afterEach(cleanup);

const HUB_ENV = { DEEP_HUB_TEST_CORES: '4', DEEP_HUB_TEST_MEM_MB: '64000' };
const MS = 1_000_000n;
const own = (events: Ev[], s: ShellSession) => events.filter((e) => e.session === s.id);
const shellOf = (s: ShellSession) => (s as unknown as { shell: { child: { pid: number } } }).shell.child.pid;

describe('a session whose only start reaches the hub after its prompt, its task and its edit, through the real deep-hook', () => {
  it('is judged at its stop when that start is stamped before the prompt: the stop is told its verdict and the turn makes its claim', async () => {
    const w = slotWorld({ drafts: [draft(BEHAVIOR)], checkSeconds: 1 });
    const hub = await startHubWith(w, HUB_ENV);
    try {
      const s = new ShellSession(worktree(w, 'wt0'));
      await s.typed(BEHAVIOR);
      await s.read('src/auth.ts');
      await s.edit('src/auth.ts', 'return token.exp > 0;', 'return token.exp > 1;');
      const edited = await until(hub, (events) => own(events, s).some((e) => e.kind === 'tool.after'), 60_000);
      const ask = own(edited, s).find((e) => e.kind === 'user.ask');
      expect(ask?.seq, 'the prompt is in the record with its stamp before the start is sent').toBeDefined();
      const at = BigInt(String(ask!.seq)) - 30n * MS;
      const payload = { session_id: s.id, transcript_path: s.transcript, cwd: s.cwd, hook_event_name: 'SessionStart', permission_mode: 'default', source: 'startup', model: 'claude-haiku-5-5' };
      await send(hub.socket, hookLine(ulid(Number(at / MS)), 'SessionStart', payload, { ppid: shellOf(s), seq: String(at) }));
      const started = await until(hub, (events) => own(events, s).some((e) => e.kind === 'session.start'), 60_000);
      expect(own(started, s).filter((e) => e.kind === 'session.start').length, 'the late start is in the record after the prompt and the edit, as the session\'s only start').toBe(1);
      const stopped = await s.stop();
      const events = await until(hub, (all) => own(all, s).some((e) => e.kind === 'agent.stop') && own(all, s).some((e) => e.kind === 'claim.made'), 120_000);
      const stop = own(events, s).find((e) => e.kind === 'agent.stop');
      expect(stopped.stdout, 'the stop of a turn that edited is judged, and its reply carries its verdict, never nothing').toMatch(/"systemMessage":"PASS 1\/1 · /);
      expect([stop?.data.did_work, stop?.data.claim, own(events, s).filter((e) => e.kind === 'claim.made').length], 'the late start resets nothing: the stop did work, reads as a claim, and the turn\'s claim is made').toEqual([true, true, 1]);
    } finally {
      await stopHub(hub);
    }
  }, 300_000);
});
