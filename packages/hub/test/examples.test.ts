import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Canvas } from '../src/canvas.js';
import { mcp } from './hub.js';

type Obj = Record<string, any>;

const FAMILIES = ['figure2d', 'scene3d', 'physics', 'motion', 'play'];

async function verdict(canvas: Canvas, doc: string, document: Obj): Promise<string[]> {
  const world = { sessions: [{ id: 'S', thread: 'S', name: 'S' }], record: {}, file: {}, docs: [doc] };
  const { reply } = await canvas.call(world, { call: 'deep_show', session: 'S', doc, document, include: ['issues'] });
  const kinds = Object.values(document.items as Obj).map((item: Obj) => String(item.kind));
  return [
    ...(reply.outcome === 'presented' ? [] : [`outcome ${String(reply.outcome)}`]),
    ...(reply.issues as Obj[]).map((issue) => `${issue.code} at ${issue.path}`),
    ...((reply.notices as Obj[] | undefined) ?? []).map((notice) => `notice ${notice.code}`),
    ...kinds.filter((kind) => /^(test|fixture)\./.test(kind)).map((kind) => `internal kind ${kind}`),
  ];
}

describe('deep://examples/<family>', () => {
  it('lists every family with the hub stopped, and each read starter passes the live check; an unknown one names the available URIs', async () => {
    const home = realpathSync(mkdtempSync('/tmp/examples-4411-'));
    const canvas = new Canvas(home);
    try {
      const reader = mcp(home, home, false);
      await reader.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'kit', version: '0' } });
      const listed = ((await reader.request('resources/list', {})).result.resources as Obj[]).map((r) => r.uri as string);
      expect(listed).toEqual(expect.arrayContaining(FAMILIES.map((f) => `deep://examples/${f}`)));
      expect(listed).toContain('deep://codes/required');
      const failures: Obj = {};
      for (const [index, uri] of listed.filter((u) => u.startsWith('deep://examples/')).entries()) {
        const read = await reader.request('resources/read', { uri });
        const document = JSON.parse(read.result.contents[0].text) as Obj;
        failures[uri] = await verdict(canvas, `01JB4411000000000000000${String(index).padStart(3, '0')}`, document);
      }
      expect(failures).toEqual(Object.fromEntries(listed.filter((u) => u.startsWith('deep://examples/')).map((u) => [u, []])));
      const missing = await reader.request('resources/read', { uri: 'deep://examples/nonexistent' });
      expect(missing.error.message).toContain(FAMILIES.map((f) => `deep://examples/${f}`).join(', '));
      reader.close();
    } finally {
      canvas.close();
      rmSync(home, { recursive: true, force: true });
    }
  }, 120_000);

  it('a starter with an unknown field or a test kind fails the same judgement', async () => {
    const home = realpathSync(mkdtempSync('/tmp/examples-4411-'));
    const canvas = new Canvas(home);
    try {
      const reader = mcp(home, home, false);
      await reader.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'kit', version: '0' } });
      const read = async (family: string) => JSON.parse((await reader.request('resources/read', { uri: `deep://examples/${family}` })).result.contents[0].text) as Obj;
      const clean = await read('figure2d');
      expect(await verdict(canvas, '01JB4411000000000000000100', clean)).toEqual([]);
      const unknown = { ...clean, items: { dot: { ...clean.items.dot, params: { ...clean.items.dot.params, bogus: 1 } } } };
      expect((await verdict(canvas, '01JB4411000000000000000101', unknown)).length).toBeGreaterThan(0);
      const slab = { ...clean, items: { dot: { ...clean.items.dot, kind: 'test.slab@3' } } };
      expect((await verdict(canvas, '01JB4411000000000000000102', slab)).length).toBeGreaterThan(0);
      reader.close();
    } finally {
      canvas.close();
      rmSync(home, { recursive: true, force: true });
    }
  }, 120_000);
});
