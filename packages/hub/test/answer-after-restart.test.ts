// A Claude Code session idle across a hub restart sends no hook, so the hub doesn't know it: its waiter asks again,
// and your answer still wakes it through that waiter.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { ulid } from '../src/wire.js';
import { client, hookLine, recorded, reply, session, waiter, withHub } from './hub.js';
import { readyToAsk, roadAsk } from './stream.js';

const CLI = fileURLToPath(new URL('../../cli/dist/main.js', import.meta.url));
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

it('wakes an idle session the restarted hub has not heard from', async () => {
  const id = '7c4d5e60-1111-4222-8333-444455558888';
  await withHub(async (root, home, hub) => {
    const env = await readyToAsk(root, home, hub);
    const { work, transcript } = session(home, id);
    await reply(join(root, 'hub.sock'), hookLine(ulid(Date.now()), 'SessionStart', { session_id: id, transcript_path: transcript, cwd: work, hook_event_name: 'SessionStart', source: 'startup' }, { ppid: process.pid }));
    const ask = await roadAsk(root, home, work);
    await hub.restart(env);
    const handed = waiter(root, id, work);
    await sleep(1000);
    const done = spawnSync(process.execPath, [CLI, 'inbox', 'answer', `ask:${ask}`, 'first'], { env: { ...process.env, HOME: home }, encoding: 'utf8', timeout: 60_000 });
    expect(done.status, done.stderr).toBe(0);
    const result = await Promise.race([handed, sleep(10_000).then(() => 'not woken')]);
    expect(JSON.stringify(result)).toContain('North');
  });
}, 120_000);

it('holds the stop of a session resumed after it ended, with the answer it missed (#824)', async () => {
  const id = '7c4d5e60-1111-4222-8333-44445555999a';
  await withHub(async (root, home, hub) => {
    await readyToAsk(root, home, hub);
    const { work, transcript } = session(home, id);
    const hook = (event: string, extra: Record<string, unknown> = {}) => reply(join(root, 'hub.sock'), hookLine(ulid(Date.now()), event, { session_id: id, transcript_path: transcript, cwd: work, hook_event_name: event, ...extra }, { ppid: process.pid }));
    await hook('SessionStart', { source: 'startup' });
    const ask = await roadAsk(root, home, work);
    await hook('SessionEnd', { reason: 'prompt_input_exit' });
    expect(await recorded(root, id, 'session.end', 1)).toBe(1);
    // Answered while the session is gone: only a stop of it, once it comes back, can carry the answer.
    const cli = await client(join(root, 'hub.sock'), readFileSync(join(root, 'control.token'), 'utf8').trim());
    await cli('ask.answer', { ask: `ask:${ask}`, option: 'first' });
    await hook('SessionStart', { source: 'resume' });
    expect(await recorded(root, id, 'session.start', 2)).toBe(2);
    await sleep(500);
    const stop = await hook('Stop', { stop_hook_active: false, last_assistant_message: 'Done.' });
    expect(JSON.stringify(stop)).toContain('North');
  });
}, 120_000);
