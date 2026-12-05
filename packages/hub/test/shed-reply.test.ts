import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { ulid } from '../src/wire.js';
import { hookLine, reply, send, withHub } from './hub.js';

const procs: ChildProcess[] = [];
afterAll(() => { for (const p of procs) p.kill('SIGTERM'); });
const GAVE_UP = '9a1c2d3e-4608-4222-8333-444455556666';
const READ = '9a1c2d3e-4608-4222-8333-777788889999';
const RULE = 'Never deploy on a Friday.';

it('#4608 a session start whose deep-hook gave up before its reply was built hands its rules to the next prompt, not to a reply nobody read', async () => {
  const claude = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
  procs.push(claude);
  await withHub(async (root, home) => {
    mkdirSync(join(home, '.codex'), { recursive: true });
    writeFileSync(join(home, '.codex', 'AGENTS.md'), `# Rules\n\n- ${RULE}\n`);
    const work = join(home, 'work');
    const projects = join(home, '.claude', 'projects', work.replace(/[^a-zA-Z0-9]/g, '-'));
    mkdirSync(work, { recursive: true });
    mkdirSync(projects, { recursive: true });
    const socket = join(root, 'hub.sock');
    const line = (session: string, event: string, extra: Record<string, unknown> = {}) => {
      const transcript = join(projects, `${session}.jsonl`);
      writeFileSync(transcript, '', { flag: 'a' });
      return hookLine(ulid(Date.now()), event, { session_id: session, transcript_path: transcript, cwd: work, hook_event_name: event, ...extra }, { ppid: claude.pid });
    };
    await send(socket, line(GAVE_UP, 'SessionStart', { source: 'startup' }));
    const read = await reply(socket, line(READ, 'SessionStart', { source: 'startup' }));
    expect(read.stdout, 'a start whose reply is read carries your rules').toContain(RULE);
    const prompt = await reply(socket, line(GAVE_UP, 'UserPromptSubmit', { prompt: 'Fix the header test.' }));
    expect(prompt.stdout, 'the rules a given-up start never handed over go with that session\'s next prompt').toContain(RULE);
  });
}, 60_000);
