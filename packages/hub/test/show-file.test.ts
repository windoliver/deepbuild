import { execFileSync } from 'node:child_process';
import { readFileSync, symlinkSync, truncateSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { McpProcess, agentWorld, callTool, cleanup, errorOf, initialize, rootOf, valueOf, type World } from '../../../tests/acceptance/26/helpers.ts';
import { client } from './hub.js';

afterAll(cleanup, 30_000);

const board = (width: number): string => JSON.stringify({
  format: 1, profile: 'board', title: 'Board', description: 'A board a hub test shows.', size: [320, 200],
  items: { bar: { id: 'bar', kind: 'rect@1', name: 'Bar', order: 'a0', params: { box: [16, 60, width, 16], paint: { fill: { role: 'ink' } } } } },
});

async function stampedShow(w: World, args: Record<string, unknown>) {
  await w.agent.stamp(w.hub, w.session, 'deep_show', args);
  return callTool(w.agent, 'deep_show', args, 60_000);
}

it('deep_show presents the revision a file in the session\'s working folder holds as it stands at each call, bound by the stamp of the call as sent', async () => {
  const w = await agentWorld({ prompt: 'Show me a board.' });
  writeFileSync(join(w.wt.path, 'piece.json'), board(60));
  const first = valueOf(await stampedShow(w, { doc: null, file: 'piece.json', include: ['issues'] }), 'deep_show of piece.json');
  expect(first.outcome).toBe('presented');
  const same = valueOf(await stampedShow(w, { doc: first.doc, document: board(60), include: ['issues'] }), 'deep_show of the same text inline');
  expect({ changed: same.changed, created: same.created, removed: same.removed }).toEqual({ changed: [], created: [], removed: [] });
  writeFileSync(join(w.wt.path, 'piece.json'), board(90));
  const edited = valueOf(await stampedShow(w, { doc: first.doc, file: 'piece.json', include: ['issues'] }), 'deep_show of the edited piece.json');
  expect(edited.changed).toEqual(['bar']);
}, 120_000);

it('deep_show refuses a file missing, outside the working folder, linked out of it, not a regular file, too large or holding no JSON object, one sent with a document or patch, and one no session binds', async () => {
  const w = await agentWorld({ prompt: 'Show me a board.' });
  writeFileSync(join(w.tmp, 'outside.json'), board(60));
  symlinkSync(join(w.tmp, 'outside.json'), join(w.wt.path, 'linked.json'));
  execFileSync('mkfifo', [join(w.wt.path, 'pipe.json')]);
  writeFileSync(join(w.wt.path, 'piece.json'), board(60));
  writeFileSync(join(w.wt.path, 'notes.json'), 'not json');
  writeFileSync(join(w.wt.path, 'null.json'), 'null');
  writeFileSync(join(w.wt.path, 'huge.json'), '');
  truncateSync(join(w.wt.path, 'huge.json'), (64 << 20) + 1);
  const refused = async (args: Record<string, unknown>) => {
    const error = errorOf(await stampedShow(w, { doc: null, include: ['issues'], ...args }), `deep_show of ${JSON.stringify(args)}`);
    return [error.code, error.path];
  };
  for (const file of ['missing.json', '../outside.json', join(w.tmp, 'outside.json'), 'linked.json', 'pipe.json']) {
    expect(await refused({ file }), file).toEqual(['not_found', '/params/arguments/file']);
  }
  for (const file of ['notes.json', 'null.json']) expect(await refused({ file }), file).toEqual(['type', '/params/arguments/file']);
  expect(await refused({ file: 'huge.json' })).toEqual(['too_large', '/params/arguments/file']);
  expect(await refused({ file: 'piece.json', document: board(60) })).toEqual(['unlisted_field', '/params/arguments/document']);
  expect(await refused({ file: 'piece.json', patch: '{}' })).toEqual(['unlisted_field', '/params/arguments/patch']);
  const unbound = McpProcess.start(w.home, w.wt.path);
  await initialize(unbound);
  const loose = errorOf(await callTool(unbound, 'deep_show', { doc: null, file: 'piece.json', include: ['issues'] }, 60_000), 'deep_show of piece.json bound to no session');
  expect([loose.code, loose.path]).toEqual(['unbound', '/params/arguments/file']);
}, 180_000);

it('a file whose JSON breaks off names where, and a refused first draft goes in again, corrected, under the document it was given', async () => {
  const w = await agentWorld({ prompt: 'Show me a board.' });
  writeFileSync(join(w.wt.path, 'broken.json'), '{"format": 1,,}');
  const broken = errorOf(await stampedShow(w, { doc: null, file: 'broken.json', include: ['issues'] }), 'deep_show of broken.json');
  expect(JSON.stringify(broken)).toMatch(/position 13/);
  const draft = JSON.parse(board(60)) as { items: { bar: { params: Record<string, unknown> } } };
  delete draft.items.bar.params.box;
  const refused = (await stampedShow(w, { doc: null, document: JSON.stringify(draft), include: ['issues'] })).value ?? {};
  expect(refused, JSON.stringify(refused)).toMatchObject({ outcome: 'refused', doc: expect.any(String) });
  const fixed = valueOf(await stampedShow(w, { doc: refused.doc, document: board(60), include: ['issues'] }), 'deep_show of the corrected draft');
  expect(fixed.outcome, JSON.stringify(fixed)).toBe('presented');
  expect(fixed.doc ?? refused.doc, 'the document it was given').toBe(refused.doc);
}, 120_000);

it('an agent whose piece the app can\'t draw hears so once, with the app\'s reason', async () => {
  const w = await agentWorld({ prompt: 'Show me a board.' });
  const shown = valueOf(await stampedShow(w, { doc: null, document: board(60), include: ['issues'] }), 'deep_show of a board');
  const app = await client(w.hub.socket, readFileSync(join(rootOf(w.home), 'app', 'hub.token'), 'utf8').trim(), 'app');
  const reason = 'no picture of it is in the store';
  const heardAfterRefusing = async (layer: string) => {
    await app('canvas.drawn', { refused: [{ doc: shown.doc, rev: shown.rev, layer, reason }] });
    return JSON.stringify(await w.agent.hook(w.hub, w.session, 'UserPromptSubmit', { prompt: 'And now?' }));
  };
  expect(await heardAfterRefusing('one')).toContain(reason);
  expect(await heardAfterRefusing('two'), 'its next layer refused for the same reason').not.toContain(reason);
}, 120_000);
