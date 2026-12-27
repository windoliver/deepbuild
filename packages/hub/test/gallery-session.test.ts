import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { agentWorld, callTool, cleanup, events, rootOf, valueOf, type Line } from '../../../tests/acceptance/26/helpers.ts';
import { mcp } from './hub.js';

afterAll(cleanup, 30_000);

it('a fresh session can discover, preview and revise a built-in book without installing unrelated packs', async () => {
  const { home, agent, hub, session } = await agentWorld({ prompt: 'Make a fun pop-up book about energy for kids.' });
  const call = async (name: string, args: Line) => {
    await agent.stamp(hub, session, name, args);
    return valueOf(await callTool(agent, name, args), name);
  };
  const gallery = await call('deep_kinds', { op: 'gallery' });
  const book = gallery.examples.find((entry: Line) => entry.title.includes('pop-up book'));
  expect(book.hash).toMatch(/^[a-f0-9]{64}$/);
  const guide = await call('deep_kinds', { op: 'read', guide: 'lesson' });
  expect(guide.text).toContain('items/cp_q/params/text');
  expect(readdirSync(join(rootOf(home), 'packs')).filter(file => /^[a-f0-9]{64}$/.test(file))).toEqual([]);
  const opened = await call('deep_show', { doc: null, document: JSON.stringify({ example: book.hash }), t: '2.38s', include: ['issues', 'pixels'] });
  expect(opened).toMatchObject({ outcome: 'presented', issues: [], snapshots: [{ sha256: expect.stringMatching(/^[a-f0-9]{64}$/) }] });
  const question = 'What changes when the book lands?';
  const patch = { doc: opened.doc, patch: '01JB0687D00000000000000002', base: opened.rev, reason: 'Ask about the landing.',
    ops: [{ op: 'set', id: 'cp_q', path: 'items/cp_q/params/text', value: question }] };
  const edited = await call('deep_show', { doc: opened.doc, patch: JSON.stringify(patch), include: ['issues'] });
  expect(edited).toMatchObject({ outcome: 'applied', rev: opened.rev + 1, issues: [] });
  const saved = (await events(hub)).filter(e => e.kind === 'doc.patched').at(-1)?.data;
  expect(saved).toMatchObject({ writer: 'agent', rev: edited.rev });
  const hash = saved!.hash;
  const document = JSON.parse(readFileSync(join(rootOf(home), 'evidence', hash.slice(0, 2), hash.slice(2)), 'utf8'));
  expect(document.items.cp_q.params.text).toBe(question);
}, 240_000);

it('Claude Code gets the whole gallery in one reply', async () => {
  const { home, wt } = await agentWorld({ prompt: 'Make a fun pop-up book about energy for kids.' });
  const tools = mcp(home, wt.path, false);
  await tools.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'claude-code', version: '2.1.332' } });
  const { value } = await tools.call('deep_kinds', { op: 'gallery' });
  tools.close();
  expect(value.examples.length).toBeGreaterThan(50);
  expect(value.next, 'a second page').toBeUndefined();
}, 240_000);
