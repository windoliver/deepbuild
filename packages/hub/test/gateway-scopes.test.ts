import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { control, tempDir } from '../../../tests/acceptance/16/helpers.ts';
import { Client, cleanup, gateway, pairToken, refusedWith, revokeToken, shown, succeeded, type Gateway, type Reply } from '../../../tests/acceptance/4027/helpers.ts';
import { deep } from './hub.js';

afterAll(cleanup, 60_000);

const listed = (r: Reply): string[] => ((r.json?.result?.tools ?? []) as { name: string }[]).map((t) => t.name).sort();
const valueOf = (r: Reply): Record<string, any> => r.json?.result?.structuredContent ?? {};

async function asOwner(g: Gateway, method: string, params: object, role: 'app' | 'cli' = 'cli'): Promise<Record<string, any>> {
  const conn = await control(g.hub, role);
  try { return await conn.call(method, params, 30_000); } finally { conn.close(); }
}

function checkout(): string {
  const repo = join(tempDir(), 'shop');
  mkdirSync(repo);
  execFileSync('git', ['init', '-q', repo]);
  return repo;
}

it('a read_only token reads one evidence file\'s labels by its hash and attaches nothing; work run tools are a work_run token\'s alone', async () => {
  const g = await gateway();
  const pasted = await asOwner(g, 'evidence.paste', { bytes: Buffer.from('a screenshot the owner pasted').toString('base64'), type: 'image/png' }, 'app');
  const sha = String(pasted.result.sha256);
  const reader = Client.forToken(g, await pairToken(g, 'read_only'));
  await reader.initialize();
  expect(listed(await reader.post('tools/list', {}))).toEqual(['deep_evidence', 'deep_kinds', 'deep_search', 'deep_status']);
  const read = await reader.call('deep_evidence', { sha });
  expect(succeeded(read), shown(read)).toBe(true);
  expect(valueOf(read).evidence.sha256).toBe(sha);
  expect(JSON.stringify(valueOf(read))).not.toContain(Buffer.from('a screenshot the owner pasted').toString('base64'));
  const attach = await reader.call('deep_evidence', { path: 'notes.txt', kind: null, origin: null });
  expect(succeeded(attach), shown(attach)).toBe(false);
  expect(refusedWith(await reader.call('deep_work_show', { repo: null }), 'mcp.scope_denied')).toBe(true);

  const proposer = Client.forToken(g, await pairToken(g, 'propose'));
  await proposer.initialize();
  expect(listed(await proposer.post('tools/list', {}))).not.toContain('deep_work_start');
  expect(refusedWith(await proposer.call('deep_work_start', { repo: checkout(), scope: 'work through #12 with Claude Code' }), 'mcp.scope_denied')).toBe(true);
}, 300_000);

it('a work_run token asks the owner for a run and monitors it, and nothing starts until the owner answers the ask', async () => {
  const g = await gateway();
  const runner = Client.forToken(g, await pairToken(g, 'work_run'));
  await runner.initialize();
  expect(listed(await runner.post('tools/list', {}))).toEqual(expect.arrayContaining(['deep_work_show', 'deep_work_start']));
  const repo = checkout();
  const asked = await runner.call('deep_work_start', { repo, scope: 'work through #12 and #14 with Claude Code, one at a time' });
  expect(succeeded(asked), shown(asked)).toBe(true);
  const ask = String(valueOf(asked).ask);
  expect(valueOf(asked).bounds.issues).toEqual([12, 14]);

  const inbox = (await asOwner(g, 'inbox.read', {})).result as { asks: { ask: string; kind: string; status: string; question: string }[] };
  const raised = inbox.asks.find((a) => a.ask === ask);
  expect(raised, JSON.stringify(inbox.asks.map((a) => a.ask))).toBeDefined();
  expect(raised!.kind).toBe('authority');
  expect(raised!.question).toContain('MCP gateway');

  const shownRuns = await runner.call('deep_work_show', { repo: null });
  expect(succeeded(shownRuns), shown(shownRuns)).toBe(true);
  expect((valueOf(shownRuns).runs as { ask: string }[]).map((r) => r.ask)).toContain(ask);
  const answer = await runner.post('ask.answer', { ask, option: 'allow' });
  expect(succeeded(answer), shown(answer)).toBe(false);
  const after = (await asOwner(g, 'inbox.read', {})).result as { asks: { ask: string; answer: string | null; closed_at: number | null }[] };
  expect(after.asks.find((a) => a.ask === ask)!.closed_at).toBeNull();
}, 300_000);

it('deep inbox lists each live gateway token with the command that revokes it, and a revoked token leaves the list', async () => {
  const g = await gateway();
  const kept = await pairToken(g, 'read_only');
  const gone = await pairToken(g, 'work_run');
  await revokeToken(g, gone.tokenId);
  const out = await deep(g.home, g.home, ['inbox']);
  expect(out.code, out.stderr).toBe(0);
  const line = out.stdout.split('\n').find((l) => l.includes(kept.tokenId));
  expect(line, out.stdout).toContain('read_only');
  expect(line).toContain(`(deep gateway revoke ${kept.tokenId})`);
  expect(out.stdout).not.toContain(gone.tokenId);
}, 300_000);
