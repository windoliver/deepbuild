import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { openRecord, ulid } from '@deepbuild/record';
import { openAsks } from '@deepbuild/asks';
import { openLedger } from '@deepbuild/budget';
import { callUtility } from '../src/utility.js';

const closers: (() => Promise<void>)[] = [];
afterEach(async () => { for (const close of closers.splice(0)) await close(); });
const DAY = 86_400_000;
const KEY = ['utility', 'key', 'Hq7Zr2Lm9Wx4Kp1Vn8Bc5'].join('-');

const card = { writer: 'app', actor: 'you', scope: 'you' } as const;
const CHAT = JSON.stringify({ choices: [{ message: { content: 'A title' } }], usage: { prompt_tokens: 5, completion_tokens: 2 } });

async function caller(o: { budgets?: number[]; answer?: string } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'utility-'));
  const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
  const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
  const ledger = await openLedger({ record, asks, now: Date.now, price: async () => 0.01 });
  const budgets: string[] = [];
  for (const cap_usd of o.budgets ?? [1]) budgets.push(await ledger.approve(card, { scope: { kind: 'issue', ref: 'issue:1' }, cap_usd, ends: Date.now() + DAY }));
  const sent: { headers: Record<string, unknown>; body: string }[] = [];
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', (c: Buffer) => { body += c.toString('utf8'); });
    req.on('end', () => {
      sent.push({ headers: req.headers, body });
      res.write(o.answer ?? CHAT);
      res.end();
    });
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', () => done()));
  closers.push(async () => { server.closeAllConnections(); await new Promise((done) => server.close(done)); await record.close(); rmSync(dir, { recursive: true, force: true }); });
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
  const kinds = async (kind: string) => (await record.read({ after: 0, limit: 1000 })).filter((e) => e.kind === kind);
  return { record, asks, ledger, sent, url, budgets, kinds, call: { record, ledger, now: Date.now, env: {}, asked: new Map<string, { run: string; inputs: string; ask: string }>() } };
}

it('sends the key its secret handle names only as the bearer, never in the text it sends', async () => {
  const c = await caller();
  const result = await callUtility({ ...c.call, env: { UTILITY_KEY: KEY }, model: { kind: 'local_http', url: c.url, model: 'm', secret_handle: 'UTILITY_KEY' } }, { task: 'title', text: `Rotate ${KEY} today`, issue: 'issue:1' });
  expect(result).toMatchObject({ status: 'done', text: 'A title', usage: { input: 5, output: 2 } });
  expect(c.sent).toHaveLength(1);
  expect(c.sent[0]!.headers.authorization).toBe(`Bearer ${KEY}`);
  expect(c.sent[0]!.body).not.toContain(KEY);
  expect(c.sent[0]!.body).toContain('Rotate');
});

it('refuses plain http to a host off loopback before pricing or sending anything', async () => {
  const c = await caller();
  const result = await callUtility({ ...c.call, model: { kind: 'http_chat', url: 'http://models.example.test/v1', model: 'm' } }, { task: 'summary', text: 'a diff', issue: 'issue:1' });
  expect(result).toMatchObject({ status: 'failed' });
  expect(await c.kinds('spend.reserved')).toEqual([]);
});

it('refuses a url that carries credentials without repeating them, before pricing anything', async () => {
  const c = await caller();
  const result = await callUtility({ ...c.call, model: { kind: 'http_chat', url: `https://user:${KEY}@models.example.test/v1`, model: 'm' } }, { task: 'summary', text: 'a diff', issue: 'issue:1' });
  expect(result).toMatchObject({ status: 'failed' });
  expect(JSON.stringify(result)).not.toContain(KEY);
  expect(await c.kinds('spend.reserved')).toEqual([]);
});

it('charges its price once to each budget that covers it', async () => {
  const c = await caller({ budgets: [1, 1] });
  await callUtility({ ...c.call, model: { kind: 'http_chat', url: c.url, model: 'm' } }, { task: 'title', text: 'A task', issue: 'issue:1' });
  for (const budget of c.budgets) expect(await c.ledger.budget(budget)).toMatchObject({ spent_usd: 0.01, reserved_usd: 0 });
});

it('holds no reservation and records no call when the answer is past a mebibyte', async () => {
  const c = await caller({ answer: JSON.stringify({ choices: [{ message: { content: 'x'.repeat(1024 * 1024) } }], usage: { prompt_tokens: 5, completion_tokens: 2 } }) });
  const result = await callUtility({ ...c.call, model: { kind: 'http_chat', url: c.url, model: 'm' } }, { task: 'title', text: 'A task', issue: 'issue:1' });
  expect(result).toMatchObject({ status: 'failed' });
  expect(await c.ledger.budget(c.budgets[0]!)).toMatchObject({ spent_usd: 0, reserved_usd: 0 });
  expect(await c.kinds('utility.called')).toEqual([]);
});

it('raises one ask for an issue and task whose budget has no room, however many calls wait on it', async () => {
  const c = await caller({ budgets: [0.005] });
  const model = { kind: 'http_chat', url: c.url, model: 'm' } as const;
  const results = [];
  for (const text of ['First task', 'Second task', 'First task']) results.push(await callUtility({ ...c.call, model }, { task: 'title', text, issue: 'issue:1' }));
  expect(results.map((r) => r.status)).toEqual(['BLOCKED', 'BLOCKED', 'BLOCKED']);
  expect(new Set(results.map((r) => (r as { ask?: string }).ask)).size).toBe(1);
  expect(await c.kinds('ask.created')).toHaveLength(1);
  expect(c.sent).toEqual([]);
});

it('sends a call you allow after undoing the default that declined it', async () => {
  const c = await caller({ budgets: [0.005] });
  const model = { kind: 'http_chat', url: c.url, model: 'm' } as const;
  const job = { task: 'title', text: 'A task', issue: 'issue:1' } as const;
  const { ask } = await callUtility({ ...c.call, model }, job) as { ask: string };
  const deny = (await c.asks.needsYou()).find((a) => a.ask === ask)!.options.find((o) => o.decision === 'deny')!.id;
  await c.record.append({ writer: 'core', actor: 'you', scope: 'you' }, { v: 1, id: ulid(Date.now()), kind: 'ask.defaulted', subject: ask, ts: Date.now(), data: { answer: deny, decision: 'deny', plan_hash: null } });
  await c.asks.undo(card, ask);
  await c.asks.answer(card, ask, { option: 'approve', plan_hash: (await c.asks.card(ask)).plan!.hash, token: 'click' });
  expect((await callUtility({ ...c.call, model }, job)).status).toBe('done');
});

it('sends once for two overlapping calls that waited on one ask you approved, and blocks the other', async () => {
  const c = await caller({ budgets: [0.005] });
  const model = { kind: 'http_chat', url: c.url, model: 'm' } as const;
  const job = { task: 'title', text: 'A task', issue: 'issue:1' } as const;
  const waiting = await callUtility({ ...c.call, model }, job) as { ask: string };
  await c.asks.answer(card, waiting.ask, { option: 'approve', plan_hash: (await c.asks.card(waiting.ask)).plan!.hash, token: 'click' });
  const results = await Promise.all([callUtility({ ...c.call, model }, job), callUtility({ ...c.call, model }, job)]);
  expect(results.map((r) => r.status)).toEqual(['done', 'BLOCKED']);
  expect(c.sent).toHaveLength(1);
  expect(await c.kinds('utility.called')).toHaveLength(1);
  expect(await c.ledger.budget(c.budgets[0]!)).toMatchObject({ spent_usd: 0.01, reserved_usd: 0 });
});
