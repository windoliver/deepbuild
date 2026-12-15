import { execFileSync } from 'node:child_process';
import { symlinkSync, truncateSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { McpProcess, agentWorld, callTool, cleanup, errorOf, initialize, valueOf, type World } from '../../../tests/acceptance/26/helpers.ts';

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
