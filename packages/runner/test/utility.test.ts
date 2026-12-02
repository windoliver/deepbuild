import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { openRecord } from '@deepbuild/record';
import { openAsks } from '@deepbuild/asks';
import { openLedger } from '@deepbuild/budget';
import { callUtility } from '../src/utility.js';

const closers: (() => Promise<void>)[] = [];
afterEach(async () => { for (const close of closers.splice(0)) await close(); });
const DAY = 86_400_000;
const KEY = ['utility', 'key', 'Hq7Zr2Lm9Wx4Kp1Vn8Bc5'].join('-');

async function caller() {
  const dir = mkdtempSync(join(tmpdir(), 'utility-'));
  const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
  const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
  const ledger = await openLedger({ record, asks, now: Date.now, price: async () => 0.01 });
  await ledger.approve({ writer: 'app', actor: 'you', scope: 'you' }, { scope: { kind: 'issue', ref: 'issue:1' }, cap_usd: 1, ends: Date.now() + DAY });
  const sent: { headers: Record<string, unknown>; body: string }[] = [];
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', (c: Buffer) => { body += c.toString('utf8'); });
    req.on('end', () => {
      sent.push({ headers: req.headers, body });
      res.end(JSON.stringify({ choices: [{ message: { content: 'A title' } }], usage: { prompt_tokens: 5, completion_tokens: 2 } }));
    });
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', () => done()));
  closers.push(async () => { await new Promise((done) => server.close(done)); await record.close(); rmSync(dir, { recursive: true, force: true }); });
  return { record, ledger, sent, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1` };
}

it('sends the key its secret handle names only as the bearer, never in the text it sends', async () => {
  const c = await caller();
  const result = await callUtility({ ...c, now: Date.now, env: { UTILITY_KEY: KEY }, model: { kind: 'local_http', url: c.url, model: 'm', secret_handle: 'UTILITY_KEY' } }, { task: 'title', text: `Rotate ${KEY} today`, issue: 'issue:1' });
  expect(result).toMatchObject({ status: 'done', text: 'A title', usage: { input: 5, output: 2 } });
  expect(c.sent).toHaveLength(1);
  expect(c.sent[0]!.headers.authorization).toBe(`Bearer ${KEY}`);
  expect(c.sent[0]!.body).not.toContain(KEY);
  expect(c.sent[0]!.body).toContain('Rotate');
});

it('refuses plain http to a host off loopback before pricing or sending anything', async () => {
  const c = await caller();
  const result = await callUtility({ ...c, now: Date.now, env: {}, model: { kind: 'http_chat', url: 'http://models.example.test/v1', model: 'm' } }, { task: 'summary', text: 'a diff', issue: 'issue:1' });
  expect(result).toMatchObject({ status: 'failed' });
  expect((await c.record.read({ after: 0, limit: 100 })).filter((e) => e.kind === 'spend.reserved')).toEqual([]);
});
