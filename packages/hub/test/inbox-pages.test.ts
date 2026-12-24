import net from 'node:net';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { openRecord, ulid } from '@deepbuild/record';
import { expect, it } from 'vitest';
import { deep, withHub } from './hub.js';

type Line = Record<string, any>;
const OPEN = 300;
const PAGE_BYTES = 64 * 1024;
const DAY = 86_400_000;
const bytesOf = (page: Line) => Buffer.byteLength(JSON.stringify(page.asks)) + Buffer.byteLength(JSON.stringify(page.rows));

async function seedOpenAsks(ledger: string): Promise<string[]> {
  const now = Date.now();
  let clock = now - DAY;
  const record = await openRecord({ path: ledger, now: () => clock });
  const sessions = Array.from({ length: 30 }, (_, k) => ulid(now - DAY + k));
  const handles: string[] = [];
  for (const [k, session] of sessions.entries()) {
    clock = now - DAY + 1000 + k;
    await record.append({ writer: 'hook', actor: 'you', scope: 'you', session, agent: 'claude-code' }, { v: 1, id: ulid(clock), kind: 'session.start', ts: clock, data: { agent: 'claude-code', worktree: `/work/w${k}`, branch: `b${k}`, thread: `t${k}` } });
  }
  for (let n = 0; n < OPEN; n++) {
    clock = now - DAY + 60_000 + n * 1000;
    const id = ulid(clock);
    handles.push(`ask:${id}`);
    await record.append({ writer: 'core', actor: 'you', scope: 'you', session: sessions[n % sessions.length]! }, {
      v: 6, id, kind: 'ask.created', ts: clock,
      data: {
        kind: 'authority', may_answer: 'trusted_path', question: `Approve a budget of $4.00 for task:item${n}?`,
        options: [{ id: 'approve', label: 'Approve $4.00', decision: 'allow' }, { id: 'decline', label: 'Do not fund it', decision: 'deny' }],
        recommended: null, deadline: now + 120 * DAY, fallback: 'you', default: 'decline', provisional: false, owner: 'you',
        key: `${String(n).padStart(8, '0')}`.padEnd(64, 'b'),
        pinned_to: { kind: 'commit', ref: '1b9d9ab15d6372fa7f019e1632f27774fd80212a' },
        action: { kind: 'budget.issue', scope: { kind: 'issue', ref: `task:item${n}` }, runs: 1, cap_usd: 4, ends: now + 120 * DAY },
      },
    });
  }
  await record.sync();
  await record.close();
  return handles;
}

async function asCli(root: string): Promise<{ call: (method: string, params: Line) => Promise<Line>; listed: (ids: string[]) => Promise<void>; close: () => void }> {
  const sock = net.connect(join(root, 'hub.sock'));
  const lines: Line[] = [];
  const waiting = new Set<() => void>();
  createInterface({ input: sock }).on('line', (raw) => { lines.push(JSON.parse(raw)); for (const look of [...waiting]) look(); });
  const until = <T>(pick: () => T | undefined): Promise<T> => new Promise((resolve) => {
    const look = () => { const found = pick(); if (found) { waiting.delete(look); resolve(found); } };
    waiting.add(look);
    look();
  });
  await until(() => lines[0]);
  sock.write(`${JSON.stringify({ v: 1, hello: 'cli', token: readFileSync(join(root, 'control.token'), 'utf8').trim() })}\n`);
  await until(() => lines.find((l) => l.role));
  let n = 0;
  return {
    call: async (method, params) => {
      const id = `c${++n}`;
      sock.write(`${JSON.stringify({ v: 1, id, method, params })}\n`);
      const reply = await until(() => lines.find((l) => l.id === id));
      if (!reply.result) throw Error(`${method} was refused: ${JSON.stringify(reply.error)}`);
      return reply.result;
    },
    listed: async (ids) => {
      const sub = `c${++n}`;
      sock.write(`${JSON.stringify({ v: 1, id: sub, method: 'stream.subscribe', params: { after: 0 } })}\n`);
      const rows = new Map<string, boolean>();
      let read = 0;
      await until(() => {
        for (; read < lines.length; read++) {
          const event = lines[read]!.id === sub ? lines[read]!.event : undefined;
          if (event?.kind === 'row.set') rows.set(String(event.data?.id), event.data?.listed === true);
        }
        return ids.every((id) => rows.get(id)) || undefined;
      });
    },
    close: () => { waiting.clear(); sock.destroy(); },
  };
}

it('inbox.read pages a record of 300 open asks within 64 KiB of asks and rows a page, and both its pages and deep inbox reach every open ask once', async () => {
  await withHub(async (root, home, hub) => {
    let handles: string[] = [];
    await hub.restart({}, async () => { handles = await seedOpenAsks(join(root, 'ledger.db')); });
    const cli = await asCli(root);
    try {
      const ledger = new DatabaseSync(join(root, 'ledger.db'), { readOnly: true });
      const open = (ledger.prepare("SELECT 'ask:' || id AS id, status FROM asks WHERE status IN ('open', 'shown', 'later')").all() as { id: string; status: string }[]).map((a) => a.id);
      ledger.close();
      expect(open, 'the record holds every seeded ask open').toEqual(expect.arrayContaining(handles));
      await cli.listed(open);
      const first = await cli.call('inbox.read', {});
      const pages = [first];
      while (typeof pages.at(-1)!.next === 'string' && pages.length < 100) pages.push(await cli.call('inbox.read', { page: pages.at(-1)!.next }));
      for (const [i, page] of pages.entries()) {
        expect(bytesOf(page), `page ${i + 1} holds ${page.asks.length} asks and ${page.rows.length} rows`).toBeLessThanOrEqual(PAGE_BYTES);
        const onPage = new Set(page.asks.map((a: Line) => a.ask));
        expect(page.rows.filter((r: Line) => !onPage.has(r.id)).map((r: Line) => r.id), `page ${i + 1}'s rows are its own asks' rows`).toEqual([]);
      }
      const seen = pages.flatMap((p) => p.asks.map((a: Line) => String(a.ask)));
      expect(seen.length, 'each open ask is on one page').toBe(new Set(seen).size);
      expect(new Set(seen)).toEqual(new Set(open));
      expect(pages.flatMap((p) => p.rows.map((r: Line) => String(r.id))).sort()).toEqual([...open].sort());
    } finally {
      cli.close();
    }
    const listed = await deep(home, home, ['inbox']);
    expect(listed.code, listed.stderr).toBe(0);
    expect(handles.filter((h) => !listed.stdout.includes(h)), 'deep inbox lists every open ask').toEqual([]);
  });
}, 300_000);

it('deep inbox lists what a default decided in the last day, however old the question is', async () => {
  await withHub(async (root, home, hub) => {
    let ask = '';
    await hub.restart({}, async () => {
      const now = Date.now();
      let clock = now - 2 * DAY;
      const record = await openRecord({ path: join(root, 'ledger.db'), now: () => clock });
      const session = ulid(clock);
      const you = { writer: 'core', actor: 'you', scope: 'you', session };
      await record.append({ ...you, writer: 'hook', agent: 'claude-code' }, { v: 1, id: ulid(clock), kind: 'session.start', ts: clock, data: { agent: 'claude-code', worktree: '/work/w', branch: 'b', thread: session } });
      const id = ulid(++clock);
      ask = `ask:${id}`;
      await record.append(you, {
        v: 6, id, kind: 'ask.created', ts: clock,
        data: {
          kind: 'choice', may_answer: 'verified_channel', question: 'Euros or dollars on the receipt?',
          options: [{ id: 'eur', label: 'Show euros', decision: 'none' }, { id: 'usd', label: 'Show dollars', decision: 'none' }],
          recommended: null, deadline: now - 3_600_000, fallback: 'you', default: 'eur', provisional: false, owner: 'you', key: 'c'.repeat(64),
          pinned_to: { kind: 'commit', ref: '1b9d9ab15d6372fa7f019e1632f27774fd80212a' },
        },
      });
      clock = now - 3_600_000;
      await record.append(you, { v: 1, id: ulid(clock), kind: 'ask.defaulted', subject: ask, ts: clock, data: { answer: 'eur', plan_hash: null, decision: 'none' } });
      await record.sync();
      await record.close();
    });
    const listed = await deep(home, home, ['inbox']);
    const line = listed.stdout.split('\n').find((l) => l.includes(ask) && l.includes('decided for you'));
    expect(line ?? listed.stdout).toMatch(/Euros or dollars on the receipt\?.*Show euros/);
    expect(line).toContain(`deep undo ${ask}`);
  });
}, 120_000);
