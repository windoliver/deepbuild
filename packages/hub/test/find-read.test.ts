import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { client, recorded, reply, withHub } from './hub.js';
import { lineOf } from './typed-session.js';

const PR = 'https://github.com/acme/shop/pull/412';

it('find.read names the session that opened a pasted pull request, for the app alone', async () => {
  const id = '7c4d5e60-2024-4222-8333-444455552024';
  await withHub(async (root, home) => {
    const hook = (event: string, extra: Record<string, unknown>) => reply(join(root, 'hub.sock'), lineOf(home, id, event, extra));
    await hook('SessionStart', { source: 'startup' });
    await hook('PostToolUse', { tool_name: 'Bash', tool_use_id: 'toolu_2024', tool_input: { command: 'gh pr create --fill' }, tool_response: { stdout: `${PR}\n`, stderr: '', interrupted: false } });
    expect(await recorded(root, id, 'session.reading', 1), 'the core recorded the pull request the session opened').toBe(1);
    const app = await client(join(root, 'hub.sock'), readFileSync(join(root, 'app', 'hub.token'), 'utf8').trim(), 'app');
    const found = await app('find.read', { query: PR });
    expect(found.hits, JSON.stringify(found)).toMatchObject([{ handle: `session:${id.replace(/-/g, '')}`, address: `session/${id}`, by: 'reference', agent: 'claude-code' }]);
    expect(await app('find.read', { query: 'b7e1d0c9f8' })).toMatchObject({ hits: [], none: expect.stringMatching(/^Nothing names "b7e1d0c9f8"\. Paste /) });
    await expect(app('find.read', {})).rejects.toThrow('"code":"type"');
    const cli = await client(join(root, 'hub.sock'), readFileSync(join(root, 'control.token'), 'utf8').trim());
    await expect(cli('find.read', { query: PR })).rejects.toThrow('"code":"role"');
  });
}, 120_000);
