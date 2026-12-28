import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { hookLine, recorded, send, session, withHub } from './hub.js';

const hubPid = (root: string): number => Number(execFileSync('lsof', ['-t', join(root, 'hub-lock.sqlite')], { encoding: 'utf8' }).trim().split('\n')[0]);
const scrubHelpers = (parent: number): number => execFileSync('ps', ['-axo', 'ppid=,command='], { encoding: 'utf8' }).split('\n')
  .map((row) => row.trim().split(/\s+/)).filter(([ppid, command]) => Number(ppid) === parent && command?.endsWith('/deep-evidence')).length;

describe('a hub restarted under a session still open', () => {
  it('has its scrubber running when it reports ready, so the session\'s next prompt is acknowledged without waiting for it to start', async () => {
    await withHub(async (root, home, hub) => {
      const id = 'aaaaaaaa-0018-4000-8000-00000000ac15';
      const s = session(home, id);
      expect(await send(join(root, 'hub.sock'), hookLine('01K74FKZVK8Q2X5R7M3N9P4AC1', 'SessionStart', s.payload('SessionStart', { source: 'startup' })))).toContain('"ack"');
      expect(await recorded(root, id, 'session.start', 1), 'the session is open in the record before the restart').toBe(1);
      await hub.restart();
      expect(scrubHelpers(hubPid(root)), 'the scrubber of a hub that reported ready under an open session').toBe(1);
    });
  }, 60_000);

  it('keeps the lazy start once the session ended', async () => {
    await withHub(async (root, home, hub) => {
      const id = 'aaaaaaaa-0018-4000-8000-00000000ac16';
      const s = session(home, id);
      const socket = join(root, 'hub.sock');
      expect(await send(socket, hookLine('01K74FKZVK8Q2X5R7M3N9P4AC2', 'SessionStart', s.payload('SessionStart', { source: 'startup' })))).toContain('"ack"');
      expect(await send(socket, hookLine('01K74FKZVK8Q2X5R7M3N9P4AC3', 'SessionEnd', s.payload('SessionEnd', { reason: 'prompt_input_exit' })))).toContain('"ack"');
      expect(await recorded(root, id, 'session.end', 1), 'the session ended in the record before the restart').toBe(1);
      await hub.restart();
      expect(scrubHelpers(hubPid(root)), 'a hub that reported ready with no session open').toBe(0);
    });
  }, 60_000);
});
