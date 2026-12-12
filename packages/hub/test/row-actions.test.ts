// The app's action table on the hub (#1462): Later on an ask puts it off until an hour before its default applies, and
// Pause on a session's row is recorded as session.paused with the session as subject, in letters and digits as every
// session event names it. Both are the app's alone.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { expect, it } from 'vitest';
import { ulid } from '../src/wire.js';
import { client, hookLine, mcp, reply, session, withHub } from './hub.js';

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

it('records Later an hour before the ask\'s default and Pause on the session, from the app only', async () => {
  const id = '7c4d5e60-1462-4222-8333-444455551462';
  await withHub(async (root, home, hub) => {
    writeFileSync(join(root, 'config.json'), JSON.stringify({ asks: { deadline: { taste: '3d' }, default: { taste: 'recommended' } } }));
    await hub.restart();
    const { work, transcript } = session(home, id);
    await reply(join(root, 'hub.sock'), hookLine(ulid(Date.now()), 'SessionStart', { session_id: id, transcript_path: transcript, cwd: work, hook_event_name: 'SessionStart', source: 'startup' }, { ppid: process.pid }));
    const tools = mcp(home, work, false);
    await tools.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } });
    void tools.call('deep_ask', { kind: 'taste', question: 'Which road?', options: [{ id: 'first', label: 'North' }, { id: 'second', label: 'South' }], recommended: 'second' }).catch(() => undefined);
    const db = new DatabaseSync(join(root, 'ledger.db'), { readOnly: true });
    try {
      const created = () => db.prepare("SELECT subject, data FROM events WHERE kind = 'ask.created'").get() as { data: string } | undefined;
      let event: { data: string } | undefined;
      for (let tries = 0; tries < 150 && !(event = created()); tries++) await sleep(200);
      expect(event, 'the ask').toBeTruthy();
      const askId = (db.prepare("SELECT id FROM events WHERE kind = 'ask.created'").get() as { id: string }).id;
      const deadline = (JSON.parse(event!.data) as { deadline: number }).deadline;
      tools.close();
      const token = readFileSync(join(root, 'control.token'), 'utf8').trim();
      const cli = await client(join(root, 'hub.sock'), token);
      await expect(cli('ask.later', { ask: `ask:${askId}` }), 'Later is the app\'s').rejects.toThrow();
      const app = await client(join(root, 'hub.sock'), readFileSync(join(root, 'app', 'hub.token'), 'utf8').trim(), 'app');
      await app('ask.later', { ask: `ask:${askId}` });
      await app('session.pause', { session: id });
      const later = db.prepare("SELECT subject, data FROM events WHERE kind = 'ask.later'").all() as { subject: string; data: string }[];
      expect(later.map((e) => ({ subject: e.subject, until: (JSON.parse(e.data) as { until: number }).until }))).toEqual([{ subject: `ask:${askId}`, until: deadline - 3_600_000 }]);
      const paused = db.prepare("SELECT subject FROM events WHERE kind = 'session.paused'").all() as { subject: string }[];
      expect(paused).toEqual([{ subject: `session:${id.replace(/[^0-9A-Za-z]/g, '')}` }]);
    } finally {
      db.close();
    }
  });
}, 120_000);
