import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { openEvidenceStore, type EvidenceStore } from '@deepbuild/evidence';
import { citedEvidence } from '@deepbuild/extension-host';
import type { Checkouts } from '@deepbuild/gate';
import { openRecord, ulid } from '@deepbuild/record';
import { retain } from '../src/retention.js';
import { client, withHub } from './hub.js';

type Obj = Record<string, any>;

const DAY = 86_400_000;
const DOC = '01JB1790D00000000000000031';
const MOVED = '01JB1790P00000000000000031';
const PUT_BACK = '01JB1790P00000000000000032';
const MOVED_AGAIN = '01JB1790P00000000000000033';
const YOURS = { call: 'deep show', peer: { pid: 0, start: 0 } };

const shaOf = (text: string): string => createHash('sha256').update(text).digest('hex');
const putIn = async (store: EvidenceStore, text: string, kind = 'file'): Promise<string> => {
  const stored = await store.connect({ role: 'deepbuild', via: 'job' }).put({ bytes: new TextEncoder().encode(text), kind, source: 'test', redaction: 'complete', license: { name: 'session', allows: [] } });
  if (stored.status !== 'stored') throw Error(stored.reason);
  return stored.evidence.sha256;
};
const boardNaming = (sha256: string): Obj => ({
  format: 1, profile: 'board', title: 'A board', description: 'A board with one asset.', size: [320, 200],
  assets: { image: { sha256, license: { id: 'cc0', terms: 'CC0 1.0', shareable: true, credit: 'a hub test' } } },
  items: { card: { id: 'card', kind: 'rect@1', name: 'Card', order: 'a0', params: { box: [0, 0, 40, 40], paint: { fill: { role: 'ink' } } } } },
});
const widened = (patch: string, base: number, width: number): Obj => ({
  patch, doc: DOC, base, reason: 'a hub test', ops: [{ op: 'set', id: 'card', path: 'items/card/params/box', value: [0, 0, width, 40] }],
});

it('a document last patched 31 days ago opens at its hash after a retention pass, with its assets, and takes an undo and a patch', () => withHub(async (root, _home, { restart }) => {
  const [first, second, unnamed] = ['the first image', 'the second image', 'a file nothing names'];
  const held = (text: string): boolean => existsSync(join(root, 'evidence', shaOf(text).slice(0, 2), shaOf(text).slice(2)));
  const open = (role: 'app' | 'cli', token: string) => client(join(root, 'hub.sock'), readFileSync(join(root, token), 'utf8').trim(), role);
  const revisions = async (): Promise<Obj[]> => {
    const reply: Obj = await (await open('cli', 'control.token'))('canvas.revisions', { doc: DOC });
    return (reply.revisions as Obj[] | undefined ?? []).map(({ rev, hash }) => ({ rev, hash }));
  };
  await restart({}, async () => {
    const store = await openEvidenceStore({ root: join(root, 'evidence'), now: Date.now });
    for (const text of [first, second, unnamed]) await putIn(store, text);
  });
  const drawn = await open('cli', 'control.token');
  for (const text of [first, second]) {
    const shown: Obj = await drawn('canvas.show', { doc: DOC, document: JSON.stringify(boardNaming(shaOf(text))), include: ['issues'] });
    expect(shown.outcome, JSON.stringify(shown)).toBe('presented');
  }
  const moved: Obj = await drawn('canvas.show', { doc: DOC, patch: JSON.stringify(widened(MOVED, 2, 60)) });
  expect(moved.outcome, JSON.stringify(moved)).toBe('applied');
  const before = await revisions();
  expect(before.map(({ rev }) => rev)).toEqual([1, 2, 3]);

  const later = { DEEP_HUB_TEST_CLOCK: String(Date.now() + 31 * DAY) };
  await restart(later);
  expect(held(unnamed), 'the pass ran: a file nothing names is gone').toBe(false);
  await restart(later);

  expect(await revisions(), 'every revision opens at its hash').toEqual(before);
  expect([first, second].map(held), "the current revision's asset, and one an undo can return to").toEqual([true, true]);
  const undone: Obj = await (await open('app', 'app/hub.token'))('canvas.user', { call: { ...YOURS, doc: DOC, undo: { patch: PUT_BACK, of: MOVED } } });
  expect([undone.outcome, undone.rev], JSON.stringify(undone)).toEqual(['applied', 4]);
  const patched: Obj = await (await open('cli', 'control.token'))('canvas.show', { doc: DOC, patch: JSON.stringify(widened(MOVED_AGAIN, 4, 80)) });
  expect([patched.outcome, patched.rev], JSON.stringify(patched)).toEqual(['applied', 5]);
}), 180_000);

it('a file a revision reaches only through another stored file outlives the pass, and one that merely looks like it does not', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'revisions-kept-'));
  let at = Date.UTC(2026, 11, 22);
  const now = (): number => ++at;
  const store = await openEvidenceStore({ root: join(dir, 'evidence'), now });
  const record = await openRecord({ path: join(dir, 'record.db'), now, evidence: store });
  try {
    const take = await putIn(store, 'a take');
    const takes = await putIn(store, JSON.stringify({ variants: { soft: { sha256: take } } }));
    const screen = await putIn(store, JSON.stringify({ assets: { sound: { sha256: takes } } }));
    const revision = await putIn(store, JSON.stringify({ items: { shell: { params: { screens: { title: screen } } } } }), 'canvas.revision');
    const lost = shaOf('a revision whose document left before this rule');
    for (const [rev, hash] of [[1, lost], [2, revision]] as const) {
      await record.append({ writer: 'core', actor: 'you', scope: 'you' }, {
        v: 2, id: ulid(now()), kind: 'doc.patched', subject: `doc:${DOC}`, ts: now(), evidence: [hash],
        data: { doc: `doc:${DOC}`, rev, patch: null, writer: 'you', achieved: { created: {}, updated: 0, deleted: {}, unchanged: false }, hash, layer: 'you-main', thread: null },
      });
    }
    const orphan = await putIn(store, 'a take only an unnamed file names');
    const unnamed = await putIn(store, JSON.stringify({ variants: { loud: { sha256: orphan } } }));
    at += 100 * DAY;
    const removed: string[] = [];
    const pass = (keepNothing: boolean) => retain({
      raw: (query, values) => record.raw(query, values), store, checkouts: { prune: async () => ({ removed: [] }) } as unknown as Checkouts,
      cited: (among) => citedEvidence(record, now(), among), keepNothing, removed: async (sha256) => void removed.push(sha256),
    });
    await pass(false);
    expect(removed.toSorted()).toEqual([orphan, unnamed].toSorted());
    await pass(true);
    expect(removed.toSorted(), 'the pass that keeps nothing removes the rest').toEqual([orphan, unnamed, take, takes, screen, revision].toSorted());
  } finally {
    await record.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
