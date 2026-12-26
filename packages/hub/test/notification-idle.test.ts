// A Claude Code session idle at its prompt sends a Notification about a minute after its turn ends (#992): it shows
// no turn running, so your answer still wakes the session through its waiter. As in answer-after-restart.test.ts, the
// hub restarts once the ask is open; the Notification then comes from a stand-in agent process, so your answer, from
// this test's own process, is from outside the session.
import { spawn, spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { ulid } from '../src/wire.js';
import { hookLine, reply, session, waiter, withHub } from './hub.js';
import { readyToAsk, roadAsk } from './stream.js';

const CLI = fileURLToPath(new URL('../../cli/dist/main.js', import.meta.url));
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

it('wakes an idle session through its waiter after its idle prompt\'s Notification', async () => {
  const id = '7c4d5e60-1111-4222-8333-44445555a992';
  await withHub(async (root, home, hub) => {
    const env = await readyToAsk(root, home, hub);
    const { work, transcript } = session(home, id);
    const hook = (event: string, extra: Record<string, unknown> = {}) => reply(join(root, 'hub.sock'), hookLine(ulid(Date.now()), event, { session_id: id, transcript_path: transcript, cwd: work, hook_event_name: event, ...extra }, { ppid: process.pid }));
    await hook('SessionStart', { source: 'startup' });
    const ask = await roadAsk(root, home, work);
    await hub.restart(env);
    const handed = waiter(root, id, work);
    await sleep(1000);
    const agent = spawn('sleep', ['120'], { stdio: 'ignore' });
    try {
      await sleep(200);
      await reply(join(root, 'hub.sock'), hookLine(ulid(Date.now()), 'Notification', { session_id: id, transcript_path: transcript, cwd: work, hook_event_name: 'Notification', message: 'Claude is waiting for your input', notification_type: 'idle_prompt' }, { ppid: agent.pid }));
    const done = spawnSync(process.execPath, [CLI, 'inbox', 'answer', `ask:${ask}`, 'first'], { env: { ...process.env, HOME: home }, encoding: 'utf8', timeout: 60_000 });
    expect(done.status, done.stderr).toBe(0);
    const result = await Promise.race([handed, sleep(10_000).then(() => 'not woken')]);
    expect(JSON.stringify(result), 'the answer wakes the idle session').toContain('North');
    } finally {
      agent.kill();
    }
  });
}, 120_000);
