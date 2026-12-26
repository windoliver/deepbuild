import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { reply, send, withHub } from './hub.js';
import { lineOf } from './typed-session.js';
import { idleAgent } from './stand-in.js';

const GAVE_UP = '9a1c2d3e-4608-4222-8333-444455556666';
const READ = '9a1c2d3e-4608-4222-8333-777788889999';
const RULE = 'Never deploy on a Friday.';

it('#4608 a session start whose deep-hook gave up before its reply was built hands its rules to the next prompt, not to a reply nobody read', async () => {
  const claude = idleAgent();
  await withHub(async (root, home) => {
    mkdirSync(join(home, '.codex'), { recursive: true });
    writeFileSync(join(home, '.codex', 'AGENTS.md'), `# Rules\n\n- ${RULE}\n`);
    const socket = join(root, 'hub.sock');
    const line = (session: string, event: string, extra: Record<string, unknown>) => lineOf(home, session, event, extra, { ppid: claude.pid });
    await send(socket, line(GAVE_UP, 'SessionStart', { source: 'startup' }));
    const read = await reply(socket, line(READ, 'SessionStart', { source: 'startup' }));
    expect(read.stdout, 'a start whose reply is read carries your rules').toContain(RULE);
    const prompt = await reply(socket, line(GAVE_UP, 'UserPromptSubmit', { prompt: 'Fix the header test.' }));
    expect(prompt.stdout, 'the rules a given-up start never handed over go with that session\'s next prompt').toContain(RULE);
  });
}, 60_000);
