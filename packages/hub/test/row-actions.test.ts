// The app's action table on the hub (#1462): Later on an ask puts it off until an hour before its default applies, and
// Pause on a session's row is recorded as session.paused with the session as subject, in letters and digits as every
// session event names it. Both are the app's alone.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { client, reply, rows, session, withHub } from './hub.js';
import { roadAsk } from './stream.js';
import { lineOf } from './typed-session.js';

it('records Later an hour before the ask\'s default and Pause on the session, from the app only', async () => {
  const id = '7c4d5e60-1462-4222-8333-444455551462';
  await withHub(async (root, home, hub) => {
    writeFileSync(join(root, 'config.json'), JSON.stringify({ asks: { deadline: { taste: '3d' }, default: { taste: 'recommended' } } }));
    await hub.restart();
    const { work } = session(home, id);
    await reply(join(root, 'hub.sock'), lineOf(home, id, 'SessionStart', { source: 'startup' }));
    const ask = `ask:${await roadAsk(root, home, work)}`;
    const { deadline } = JSON.parse(rows<{ data: string }>(root, 'SELECT data FROM events WHERE id = ?', ask.slice(4))[0]!.data) as { deadline: number };
    const cli = await client(join(root, 'hub.sock'), readFileSync(join(root, 'control.token'), 'utf8').trim());
    await expect(cli('ask.later', { ask }), 'Later is the app\'s').rejects.toThrow();
    const app = await client(join(root, 'hub.sock'), readFileSync(join(root, 'app', 'hub.token'), 'utf8').trim(), 'app');
    await app('ask.later', { ask });
    await app('session.pause', { session: id });
    expect(rows(root, "SELECT subject, json_extract(data, '$.until') AS until FROM events WHERE kind = 'ask.later'")).toEqual([{ subject: ask, until: deadline - 3_600_000 }]);
    expect(rows(root, "SELECT subject FROM events WHERE kind = 'session.paused'")).toEqual([{ subject: `session:${id.replace(/[^0-9A-Za-z]/g, '')}` }]);
  });
}, 120_000);
