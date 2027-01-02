import { chmodSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { client, withHub } from './hub.js';

type Obj = Record<string, any>;

const DOC = '01JB1790D00000000000000041';
const PACK = 'deepbuild/flow@1.0.0';
const LAMP = readFileSync(new URL('../../../packs/flow-1.0.0/examples/lamp.json', import.meta.url), 'utf8');
const WIDER: Obj = {
  patch: '01JB1790P00000000000000041', doc: DOC, base: 1, reason: 'a hub test',
  ops: [{ op: 'set', id: 'cam', path: 'items/cam/params/view_width', value: 700 }],
};

const asApp = (root: string) => client(join(root, 'hub.sock'), readFileSync(join(root, 'app/hub.token'), 'utf8').trim(), 'app');
const asCli = (root: string) => client(join(root, 'hub.sock'), readFileSync(join(root, 'control.token'), 'utf8').trim(), 'cli');

async function shownLamp(root: string): Promise<Obj> {
  const shown: Obj = await (await asCli(root))('canvas.show', { doc: DOC, document: LAMP, include: ['issues'] });
  expect(shown.outcome, JSON.stringify(shown)).toBe('presented');
  return shown;
}
async function evaluatedItems(root: string): Promise<string[]> {
  const evaluated: Obj = await (await asApp(root))('canvas.user', { call: { call: 'eval', doc: DOC, t: 0 } });
  return [...new Set((evaluated.nodes as Obj[]).flatMap(({ item }) => (typeof item === 'string' ? [item] : [])))].toSorted();
}
function listedOfPack(root: string, listing: string): string[] {
  const { entries } = JSON.parse(readFileSync(join(root, 'evidence', listing.slice(0, 2), listing.slice(2)), 'utf8')) as { entries: Obj[] };
  return entries.filter(({ name }) => name === PACK || String(name).startsWith(`${PACK}:`)).map(({ role, name, sha256 }) => `${role} ${name} ${sha256}`);
}

it("a pack's instance is still drawn when the first call after a restart is the app's", () => withHub(async (root, _home, { restart }) => {
  await shownLamp(root);
  const before = await evaluatedItems(root);
  expect(before.length, 'the instance draws more than the document writes').toBeGreaterThan(Object.keys(JSON.parse(LAMP).items).length);
  await restart();
  expect(await evaluatedItems(root)).toEqual(before);
  const read: Obj = await (await asApp(root))('canvas.user', { call: { call: 'read', doc: DOC } });
  expect(((read.notices ?? []) as Obj[]).filter(({ code }) => code === 'pack_missing')).toEqual([]);
}), 300_000);

it('the listing of a revision patched after a restart still names the pack and its assets', () => withHub(async (root, _home, { restart }) => {
  const before = listedOfPack(root, (await shownLamp(root)).closure);
  expect(before.length, 'the pack and its assets').toBeGreaterThan(1);
  await restart();
  const patched: Obj = await (await asCli(root))('canvas.show', { doc: DOC, patch: JSON.stringify(WIDER) });
  expect([patched.outcome, patched.rev], JSON.stringify(patched)).toEqual(['applied', 2]);
  expect(listedOfPack(root, patched.closure)).toEqual(before);
}), 300_000);

it('a recorded document whose kept text was cut short is refused by name after a restart', () => withHub(async (root, _home, { restart }) => {
  await shownLamp(root);
  const read = { call: { call: 'read', doc: DOC } };
  const { hash }: Obj = await (await asApp(root))('canvas.user', read);
  const kept = join(root, 'evidence', hash.slice(0, 2), hash.slice(2));
  await restart({}, () => {
    const text = readFileSync(kept, 'utf8');
    chmodSync(kept, 0o600);
    writeFileSync(kept, text.slice(0, -1));
  });
  const answered = await (await asApp(root))('canvas.user', read).then(JSON.stringify, String);
  expect(answered).toContain('asset_missing');
}), 300_000);
