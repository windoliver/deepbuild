import net from 'node:net';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { expect, it } from 'vitest';
import { ulid } from '../src/wire.js';
import { hookLine, recorded, reply, session, withHub } from './hub.js';

type Said = Record<string, any>;
const PR = 'https://github.com/acme/shop/pull/412';

async function connectedAs(hello: 'app' | 'cli', root: string): Promise<(method: string, params: object) => Promise<Said>> {
  const socket = net.connect(join(root, 'hub.sock'));
  const lines = createInterface({ input: socket })[Symbol.asyncIterator]();
  const next = async (): Promise<Said> => JSON.parse(String((await lines.next()).value)) as Said;
  await next();
  socket.write(`${JSON.stringify({ v: 1, hello, token: readFileSync(hello === 'app' ? join(root, 'app', 'hub.token') : join(root, 'control.token'), 'utf8').trim() })}\n`);
  for (let said = await next(); !said.role; said = await next());
  let calls = 0;
  return async (method, params) => {
    const id = `f${++calls}`;
    socket.write(`${JSON.stringify({ v: 1, id, method, params })}\n`);
    for (;;) {
      const said = await next();
      if (said.id === id) return said;
    }
  };
}

it('find.read names the session that opened a pasted pull request, for the app alone', async () => {
  const id = '7c4d5e60-2024-4222-8333-444455552024';
  await withHub(async (root, home) => {
    const { payload } = session(home, id);
    const hook = (event: string, extra: Record<string, unknown>) => reply(join(root, 'hub.sock'), hookLine(ulid(Date.now()), event, payload(event, extra), { ppid: process.pid }));
    await hook('SessionStart', { source: 'startup' });
    await hook('PostToolUse', { tool_name: 'Bash', tool_use_id: 'toolu_2024', tool_input: { command: 'gh pr create --fill' }, tool_response: { stdout: `${PR}\n`, stderr: '', interrupted: false } });
    expect(await recorded(root, id, 'session.reading', 1), 'the core recorded the pull request the session opened').toBe(1);
    const app = await connectedAs('app', root);
    const found = await app('find.read', { query: PR });
    expect(found.result?.hits, JSON.stringify(found)).toMatchObject([{ handle: `session:${id.replace(/-/g, '')}`, address: `session/${id}`, by: 'reference', agent: 'claude-code' }]);
    expect((await app('find.read', { query: 'b7e1d0c9f8' })).result).toMatchObject({ hits: [], none: expect.stringMatching(/^Nothing names "b7e1d0c9f8"\. Paste /) });
    expect((await app('find.read', {})).error?.code).toBe('type');
    const cli = await connectedAs('cli', root);
    expect((await cli('find.read', { query: PR })).error?.code).toBe('role');
  });
}, 120_000);
