// The hub's parser threads: one for small lines from the start, and the one for lines over 1 MB started at the first
// such line, so an idle hub holds one thread fewer (design: Memory, the hub under 150 MB idle). A parser started late
// scrubs by every value the hub holds, as the first does.
import { execFileSync, spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseLine } from '../src/hookmap.js';
import { hookLine, recorded, rows, send, session, withHub } from './hub.js';

/** The hub process's threads, as ps counts them: the main thread, libuv's and V8's, and each worker. */
const threads = (pid: number): number => execFileSync('ps', [process.platform === 'linux' ? '-L' : '-M', '-p', String(pid)], { encoding: 'utf8' }).trim().split('\n').length - 1;
/** The pid of the hub serving `root`, from its lock's record of itself. */
const hubPid = (root: string): number => Number(execFileSync('lsof', ['-t', join(root, 'hub-lock.sqlite')], { encoding: 'utf8' }).trim().split('\n')[0]);
const scrubHelpers = (parent: number): number => execFileSync('ps', ['-axo', 'ppid=,command='], { encoding: 'utf8' }).split('\n')
  .map((row) => row.trim().split(/\s+/)).filter(([ppid, command]) => Number(ppid) === parent && command?.endsWith('/deep-evidence')).length;

describe("a session's first hook", () => {
  const first = hookLine('01K74FKZVK8Q2X5R7M3N9P4TC0', 'SessionStart', { session_id: 'aaaaaaaa-0016-4000-8000-0000000000c1', transcript_path: '/tmp/none.jsonl', cwd: '/tmp', hook_event_name: 'SessionStart', source: 'startup' });

  it('holds no text to scrub, so it is read without waiting for the scrubber to start', () => {
    expect(parseLine(Buffer.from(first), true, [])).toMatchObject({ kind: 'hook', drafts: [{ kind: 'session.start' }] });
    expect(scrubHelpers(process.pid)).toBe(0);
  });

  it('starts the scrubber behind it, for the prompt that follows', async () => {
    await withHub(async (root) => {
      const hub = hubPid(root);
      expect(scrubHelpers(hub), 'a hub no hook has reached').toBe(0);
      expect(await send(join(root, 'hub.sock'), first)).toContain('"ack"');
      await expect.poll(() => scrubHelpers(hub), { timeout: 10_000 }).toBe(1);
    });
  }, 60_000);

  it('is the first a hub restarted over sessions whose agents are gone is waiting for, so it starts no scrubber before that hook', async () => {
    const gone = spawnSync(process.execPath, ['-e', '']).pid;
    await withHub(async (root, home, hub) => {
      const { transcript } = session(home, 'aaaaaaaa-0016-4000-8000-0000000000c2');
      await hub.restart({}, () => writeFileSync(join(root, 'transcripts.json'), JSON.stringify({
        'aaaaaaaa-0016-4000-8000-0000000000c2': { transcript, read: 0, reached: [], watch: { agent: 'claude-code', pid: gone, start: 'Mon Dec 28 00:00:00 2026' } },
        'aaaaaaaa-0016-4000-8000-0000000000c3': { transcript, read: 0, reached: [] },
      })));
      const pid = hubPid(root);
      await new Promise((settled) => setTimeout(settled, 3000));
      expect(scrubHelpers(pid), 'a hub no live session can reach yet').toBe(0);
    });
  }, 60_000);
});

describe('the parser for large lines', () => {
  it('starts at the first line over 1 MB, and scrubs it by the values the hub held from its start', async () => {
    const secret = `held-${'k'.repeat(24)}-value`;
    const heldFile = join('/tmp', `parsers-held-${process.pid}`);
    writeFileSync(heldFile, `${secret}\n`);
    await withHub(async (root, home) => {
      const id = 'aaaaaaaa-0016-4000-8000-0000000000b1';
      const s = session(home, id);
      await send(join(root, 'hub.sock'), hookLine('01K74FKZVK8Q2X5R7M3N9P4TB0', 'SessionStart', s.payload('SessionStart', { source: 'startup' })));
      const pid = hubPid(root);
      const before = threads(pid);
      // A command over 1 MB that names the held value: the large-line parser reads it.
      const command = `echo ${secret} ${'x'.repeat(1_200_000)}`;
      await send(join(root, 'hub.sock'), hookLine('01K74FKZVK8Q2X5R7M3N9P4TB1', 'PreToolUse', s.payload('PreToolUse', { tool_name: 'Bash', tool_input: { command }, tool_use_id: 'toolu_big' })));
      expect(await recorded(root, id, 'tool.before', 1), 'the large call is recorded').toBe(1);
      expect(threads(pid), 'a thread more once a large line arrives: the large-line parser started then').toBeGreaterThan(before);
      const { data } = rows<{ data: string }>(root, "SELECT data FROM events WHERE kind = 'tool.before' AND session_id = ?", id)[0]!;
      expect(data.includes(secret), 'the held value is scrubbed from the large line').toBe(false);
      expect(data, 'the command is kept, scrubbed').toContain('echo ');
    }, { DEEP_HUB_TEST_HELD: heldFile });
  }, 60_000);
});
