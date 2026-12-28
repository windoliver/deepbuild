// A running hub replays what deep-hook spooled while it was late (#315): the next hook that reaches it starts the
// replay, so a late event is in the record without waiting for the hub's next start.
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it, vi } from 'vitest';
import { ulid } from '../src/wire.js';
import { bashCall, hookLine, rows, send, sendAndHangUp, withHub } from './hub.js';
import { onBranch, RIGHT, WRONG } from './on-branch.js';

const SESSION = '6f1c2b9e-1111-4222-8333-444455556666';

/** A hook request as deep-hook writes it, for a Bash call. */
const request = (id: string, command: string, extra?: Record<string, unknown>) => bashCall(SESSION, id, command, extra);

describe('a running hub', () => {
  it('says so when deep-hook spooled as late a call the hub had answered and recorded', async () => {
    await withHub(async (root) => {
      const id = '01K74FKZVKZGATTBZAEGPRET70';
      const live = request(id, 'pkill -f node');
      // The hub answers and records the call, but deep-hook gave up on the acknowledgement and spooled it late.
      expect(await send(join(root, 'hub.sock'), live)).toContain('"ack"');
      // The hub acknowledges before it records: the spooled copy comes once the live one is in the record.
      for (const until = Date.now() + 3000; Date.now() < until && !rows(root, 'SELECT 1 FROM events WHERE id = ?', id).length; await new Promise((r) => setTimeout(r, 10)));
      mkdirSync(join(root, 'spool'), { recursive: true, mode: 0o700 });
      writeFileSync(join(root, 'spool', 'spool.jsonl'), `${live.slice(0, -2)},"late":true}\n`.replace('"matched":[]', '"matched":["no-kill-by-name"]'), { mode: 0o600 });
      expect(await send(join(root, 'hub.sock'), request('01K74FKZVKZGATTBZAEGPRET71', 'ls'))).toContain('"ack"');
      const db = new DatabaseSync(join(root, 'ledger.db'), { readOnly: true });
      let readings: string[] = [];
      let copies = 0;
      try {
        for (const until = Date.now() + 5000; Date.now() < until; await new Promise((r) => setTimeout(r, 50))) {
          readings = (db.prepare("SELECT json_extract(data, '$.reading') AS r FROM events WHERE kind = 'session.reading'").all() as { r: string }[]).map((x) => x.r);
          copies = (db.prepare('SELECT count(*) AS n FROM events WHERE id = ?').get(id) as { n: number }).n;
          if (readings.length && !readdirSync(join(root, 'spool')).length) break;
        }
      } finally {
        db.close();
      }
      expect(copies, 'the call is in the record once').toBe(1);
      expect(readings.filter((r) => r.includes(id) && r.includes('no-kill-by-name')), 'a session reading names the late call and its guard entry').toHaveLength(1);
    });
  }, 30_000);

  it('says so when the spooled copy comes while the live one is still being recorded', async () => {
    await withHub(async (root) => {
      const id = '01K74FKZVKZGATTBZAEGPRET80';
      const live = request(id, 'pkill -f node');
      // The hub answers the call; its event takes 300 ms to append, and deep-hook spools it late meanwhile.
      expect(await send(join(root, 'hub.sock'), live)).toContain('"ack"');
      await new Promise((r) => setTimeout(r, 100));
      mkdirSync(join(root, 'spool'), { recursive: true, mode: 0o700 });
      writeFileSync(join(root, 'spool', 'spool.jsonl'), `${live.slice(0, -2)},"late":true}\n`.replace('"matched":[]', '"matched":["no-kill-by-name"]'), { mode: 0o600 });
      expect(await send(join(root, 'hub.sock'), request('01K74FKZVKZGATTBZAEGPRET81', 'ls'))).toContain('"ack"');
      const db = new DatabaseSync(join(root, 'ledger.db'), { readOnly: true });
      let readings: string[] = [];
      try {
        for (const until = Date.now() + 5000; Date.now() < until; await new Promise((r) => setTimeout(r, 50))) {
          readings = (db.prepare("SELECT json_extract(data, '$.reading') AS r FROM events WHERE kind = 'session.reading'").all() as { r: string }[]).map((x) => x.r);
          if (readings.length && !readdirSync(join(root, 'spool')).length) break;
        }
      } finally {
        db.close();
      }
      expect(readings.filter((r) => r.includes(id)), 'a session reading names the late call').toHaveLength(1);
    }, { DEEP_HUB_TEST_CRASH: 'slow:tool.before' });
  }, 30_000);

  it('replays the spool once a hook reaches it, with no restart', async () => {
    await withHub(async (root) => {
      // A call deep-hook let through while the hub was late, spooled after the hub started.
      mkdirSync(join(root, 'spool'), { recursive: true, mode: 0o700 });
      writeFileSync(join(root, 'spool', 'spool.jsonl'), request('01K74FKZVKZGATTBZAEGPRET62', 'ls late', { late: true, matched: ['listing-noted'] }), { mode: 0o600 });
      expect(await send(join(root, 'hub.sock'), request('01K74FKZVKZGATTBZAEGPRET63', 'ls now'))).toContain('"ack"');
      const db = new DatabaseSync(join(root, 'ledger.db'), { readOnly: true });
      let row: Record<string, unknown> | undefined;
      let left: string[] = [];
      let order: string[] = [];
      try {
        // The file goes only after its events are committed FULL: done once both hold.
        for (const until = Date.now() + 5000; Date.now() < until; await new Promise((r) => setTimeout(r, 50))) {
          row = db.prepare("SELECT v, json_extract(data, '$.late') AS late, json_extract(data, '$.matched') AS matched FROM events WHERE id = ?").get('01K74FKZVKZGATTBZAEGPRET62');
          left = readdirSync(join(root, 'spool'));
          order = (db.prepare("SELECT id FROM events WHERE kind = 'tool.before' ORDER BY log_pos").all() as { id: string }[]).map((r) => r.id);
          if (row && !left.length && order.length === 2) break;
        }
      } finally {
        db.close();
      }
      expect(row, 'the spooled late call is in the record while the hub runs').toEqual({ v: 3, late: 1, matched: '["listing-noted"]' });
      expect(order, 'the spooled call ran first, so it is recorded before the hook that started the replay').toEqual(['01K74FKZVKZGATTBZAEGPRET62', '01K74FKZVKZGATTBZAEGPRET63']);
      expect(left, 'the replayed spool is removed').toEqual([]);
    });
  }, 30_000);

  it('records, marked late, the call it read from a deep-hook that hung up unanswered and could spool nothing', async () => {
    await withHub(async (root) => {
      const id = '01K74FKZVKZGATTBZAEGPRET90';
      await sendAndHangUp(join(root, 'hub.sock'), request(id, 'ls late', { matched: ['listing-noted'] }));
      const db = new DatabaseSync(join(root, 'ledger.db'), { readOnly: true });
      try {
        await expect.poll(() => db.prepare("SELECT v, json_extract(data, '$.late') AS late, json_extract(data, '$.matched') AS matched FROM events WHERE id = ?").get(id), { timeout: 10_000 })
          .toEqual({ v: 3, late: 1, matched: '["listing-noted"]' });
      } finally {
        db.close();
      }
    });
  }, 30_000);

  it('records such a hook once, and says nothing of it, when deep-hook did spool it', async () => {
    await withHub(async (root) => {
      const [spooled, unspooled] = ['01K74FKZVKZGATTBZAEGPRET91', '01K74FKZVKZGATTBZAEGPRET92'];
      const start = hookLine(spooled, 'SessionStart', { session_id: SESSION, cwd: '/tmp', hook_event_name: 'SessionStart', source: 'startup' });
      await sendAndHangUp(join(root, 'hub.sock'), start);
      mkdirSync(join(root, 'spool'), { recursive: true, mode: 0o700 });
      writeFileSync(join(root, 'spool', 'spool.jsonl'), `${start.slice(0, -2)},"late":true}\n`, { mode: 0o600 });
      await sendAndHangUp(join(root, 'hub.sock'), request(unspooled, 'ls after'));
      const db = new DatabaseSync(join(root, 'ledger.db'), { readOnly: true });
      const count = (query: string, value: string) => (db.prepare(query).get(value) as { n: number }).n;
      try {
        await expect.poll(() => count('SELECT count(*) AS n FROM events WHERE id = ?', unspooled), { timeout: 10_000 }).toBe(1);
        expect(count('SELECT count(*) AS n FROM events WHERE id = ?', spooled)).toBe(1);
        expect(count("SELECT count(*) AS n FROM events WHERE kind = 'session.reading' AND instr(data, ?)", spooled)).toBe(0);
      } finally {
        db.close();
      }
    });
  }, 30_000);

  it('starts the slow checks of a turn whose stop came from such a deep-hook', async () => {
    await onBranch(RIGHT, async (agent) => {
      await agent.edits(WRONG);
      agent.commits();
      await agent.hangsUp();
      await vi.waitFor(() => expect(agent.about(agent.newest()).map((e) => e.outcome)).toContain('FAIL'), { timeout: 60_000 });
    }, 5);
  }, 180_000);

  it('replays a call spooled while a replay runs before the hook that comes after it', async () => {
    await withHub(async (root) => {
      const spool = join(root, 'spool');
      const early = ['01K74FKZVKZGATTBZAEGPRETA0', '01K74FKZVKZGATTBZAEGPRETA1', '01K74FKZVKZGATTBZAEGPRETA2', '01K74FKZVKZGATTBZAEGPRETA3', '01K74FKZVKZGATTBZAEGPRETA4'];
      const [first, spooled, next] = ['01K74FKZVKZGATTBZAEGPRETB0', '01K74FKZVKZGATTBZAEGPRETC0', '01K74FKZVKZGATTBZAEGPRETD0'];
      const replaying = () => readdirSync(spool).some((f) => f.startsWith('replay-'));
      mkdirSync(spool, { recursive: true, mode: 0o700 });
      writeFileSync(join(spool, 'spool.jsonl'), early.map((id) => request(id, 'ls early', { late: true })).join(''), { mode: 0o600 });
      expect(await send(join(root, 'hub.sock'), request(first, 'ls first'))).toContain('"ack"');
      for (const until = Date.now() + 5000; Date.now() < until && !replaying(); await new Promise((r) => setTimeout(r, 5)));
      writeFileSync(join(spool, 'spool.jsonl'), request(spooled, 'ls spooled', { late: true }), { mode: 0o600 });
      expect(replaying(), 'the replay of the five early calls, 300 ms each, still runs when the call spools').toBe(true);
      expect(await send(join(root, 'hub.sock'), request(next, 'ls next'))).toContain('"ack"');
      const db = new DatabaseSync(join(root, 'ledger.db'), { readOnly: true });
      let order: string[] = [];
      try {
        for (const until = Date.now() + 15_000; Date.now() < until && !(order.includes(spooled) && order.includes(next)); await new Promise((r) => setTimeout(r, 50))) {
          order = (db.prepare("SELECT id FROM events WHERE kind = 'tool.before' ORDER BY log_pos").all() as { id: string }[]).map((r) => r.id);
        }
      } finally {
        db.close();
      }
      expect(order.filter((id) => id === spooled || id === next), 'the call spooled during the replay is recorded before the hook that reached the hub after it').toEqual([spooled, next]);
    }, { DEEP_HUB_TEST_CRASH: 'slow:tool.before' });
  }, 30_000);

  it('records a call it read from a deep-hook that hung up before the same session\'s later spooled and live calls', async () => {
    await withHub(async (root) => {
      const [hung, spooled, next] = ['01K74FKZVKZGATTBZAEGPRETE0', '01K74FKZVKZGATTBZAEGPRETF0', '01K74FKZVKZGATTBZAEGPRETG0'];
      await sendAndHangUp(join(root, 'hub.sock'), request(hung, 'ls hung'));
      mkdirSync(join(root, 'spool'), { recursive: true, mode: 0o700 });
      writeFileSync(join(root, 'spool', 'spool.jsonl'), request(spooled, 'ls spooled', { late: true }), { mode: 0o600 });
      expect(await send(join(root, 'hub.sock'), request(next, 'ls next'))).toContain('"ack"');
      const db = new DatabaseSync(join(root, 'ledger.db'), { readOnly: true });
      let order: string[] = [];
      try {
        for (const until = Date.now() + 10_000; Date.now() < until && order.length < 3; await new Promise((r) => setTimeout(r, 50))) {
          order = (db.prepare("SELECT id FROM events WHERE kind = 'tool.before' ORDER BY log_pos").all() as { id: string }[]).map((r) => r.id);
        }
      } finally {
        db.close();
      }
      expect(order, 'the hung-up call, then the one spooled after it, then the live one').toEqual([hung, spooled, next]);
    });
  }, 30_000);

  it('records a call it read from a deep-hook that hung up before the same session\'s next live call, with nothing spooled', async () => {
    await withHub(async (root) => {
      const [hung, next] = ['01K74FKZVKZGATTBZAEGPRETH0', '01K74FKZVKZGATTBZAEGPRETJ0'];
      await sendAndHangUp(join(root, 'hub.sock'), request(hung, 'ls hung'));
      expect(await send(join(root, 'hub.sock'), request(next, 'ls next'))).toContain('"ack"');
      const db = new DatabaseSync(join(root, 'ledger.db'), { readOnly: true });
      let order: string[] = [];
      try {
        for (const until = Date.now() + 10_000; Date.now() < until && order.length < 2; await new Promise((r) => setTimeout(r, 50))) {
          order = (db.prepare("SELECT id FROM events WHERE kind = 'tool.before' ORDER BY log_pos").all() as { id: string }[]).map((r) => r.id);
        }
      } finally {
        db.close();
      }
      expect(order, 'the hung-up call, then the live one').toEqual([hung, next]);
    });
  }, 30_000);

  it('records a live call that waits behind a replay before a later call of its session spooled during that replay', async () => {
    await withHub(async (root) => {
      const [hung, next, later] = ['01K74FKZVKZGATTBZAEGPRETK0', '01K74FKZVKZGATTBZAEGPRETM0', '01K74FKZVKZGATTBZAEGPRETN0'];
      await sendAndHangUp(join(root, 'hub.sock'), request(hung, 'ls hung'));
      expect(await send(join(root, 'hub.sock'), request(next, 'ls next'))).toContain('"ack"');
      mkdirSync(join(root, 'spool'), { recursive: true, mode: 0o700 });
      writeFileSync(join(root, 'spool', 'spool.jsonl'), request(later, 'ls later', { late: true }), { mode: 0o600 });
      const db = new DatabaseSync(join(root, 'ledger.db'), { readOnly: true });
      let order: string[] = [];
      try {
        for (const until = Date.now() + 15_000; Date.now() < until && order.length < 3; await new Promise((r) => setTimeout(r, 50))) {
          order = (db.prepare("SELECT id FROM events WHERE kind = 'tool.before' ORDER BY log_pos").all() as { id: string }[]).map((r) => r.id);
        }
      } finally {
        db.close();
      }
      expect(order, 'the hung-up call, then the live one, then the one spooled after the live one reached the hub').toEqual([hung, next, later]);
    }, { DEEP_HUB_TEST_CRASH: 'slow:tool.before' });
  }, 30_000);

  it('replays a kept file before the spool after it, whatever the clock says', async () => {
    await withHub(async (root) => {
      // A replay kept a file named in 2100, then the clock stepped back; a call spooled since comes after it.
      mkdirSync(join(root, 'spool'), { recursive: true, mode: 0o700 });
      writeFileSync(join(root, 'spool', `replay-${ulid(Date.UTC(2100, 0, 1))}.jsonl`), request('01K74FKZVKZGATTBZAEGPRET90', 'ls kept'), { mode: 0o600 });
      writeFileSync(join(root, 'spool', 'spool.jsonl'), request('01K74FKZVKZGATTBZAEGPRET91', 'ls spooled'), { mode: 0o600 });
      expect(await send(join(root, 'hub.sock'), request('01K74FKZVKZGATTBZAEGPRET92', 'ls now'))).toContain('"ack"');
      const db = new DatabaseSync(join(root, 'ledger.db'), { readOnly: true });
      let order: string[] = [];
      try {
        for (const until = Date.now() + 5000; Date.now() < until && order.length < 3; await new Promise((r) => setTimeout(r, 50))) {
          order = (db.prepare("SELECT id FROM events WHERE kind = 'tool.before' ORDER BY log_pos").all() as { id: string }[]).map((r) => r.id);
        }
      } finally {
        db.close();
      }
      expect(order, 'the kept call, then the one spooled after it, then the live one').toEqual(['01K74FKZVKZGATTBZAEGPRET90', '01K74FKZVKZGATTBZAEGPRET91', '01K74FKZVKZGATTBZAEGPRET92']);
    });
  }, 30_000);
});
