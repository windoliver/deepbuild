import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { expect, it } from 'vitest';
import { Canvas } from '../src/canvas.js';

type Obj = Record<string, any>;

const DOCS = Array.from({ length: 4 }, (_, i) => `01JB5225D${String(i + 1).padStart(17, '0')}`);

const board = (n: number): Obj => ({
  format: 1, profile: 'board', title: `Board ${n}`, description: `Board ${n}, a hub test shows.`, size: [320, 200],
  items: { bar: { id: 'bar', kind: 'rect@1', name: 'Bar', order: 'a0', params: { box: [16, 60, 40 + n * 20, 16], paint: { fill: { role: 'ink' } } } } },
});

it('a presented revision the hub takes from the canvas core holds every writer layer on its panel, each with the picture its document last presented', async () => {
  const home = realpathSync(mkdtempSync('/tmp/canvas-layers-5225-'));
  const canvas = new Canvas(home);
  try {
    const world = { sessions: [{ id: 'S', thread: 'S', name: 'S' }], record: {}, file: {}, docs: DOCS };
    const own = new Map<string, unknown>();
    const show = async (doc: string, n: number): Promise<Obj[]> => {
      const { reply, presented } = await canvas.call(world, { call: 'deep_show', session: 'S', doc, document: board(n) });
      expect(reply.outcome, JSON.stringify(reply).slice(0, 400)).toBe('presented');
      const layers = (presented?.layers ?? []) as Obj[];
      own.set(doc, layers.find((l) => l.doc === doc)?.picture);
      return layers;
    };
    for (const [i, doc] of DOCS.entries()) await show(doc, i);
    const last = await show(DOCS[0]!, 9);
    expect(new Set(DOCS.map((d) => own.get(d))).size, 'each document drew its own picture').toBe(DOCS.length);
    expect(last.map((l) => [l.doc, l.picture, l.items])).toEqual(DOCS.map((d, i) => [d, own.get(d), i === 0 ? ['bar'] : []]));
  } finally {
    canvas.close();
    rmSync(home, { recursive: true, force: true });
  }
}, 120_000);
