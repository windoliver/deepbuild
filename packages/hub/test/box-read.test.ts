import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { Box } from '../src/box.ts';

const roots: string[] = [];
afterAll(() => { for (const r of roots) rmSync(r, { recursive: true, force: true }); });

function box(): { box: Box; root: string; asks: string[] } {
  const root = mkdtempSync(join(tmpdir(), 'box-read-'));
  roots.push(root);
  writeFileSync(join(root, 'config.json'), `${JSON.stringify({ sounds: true })}\n`);
  const asks: string[] = [];
  const b = new Box({
    root, plant: undefined, now: () => Date.UTC(2026, 11, 3),
    raise: async () => { const id = `ask:${asks.length + 1}`; asks.push(id); return id; },
    folders: async () => [], lessons: async () => [], forget: async () => undefined, learn: async () => undefined, approved: async () => undefined,
    commands: async () => [], run: async () => undefined,
  });
  return { box: b, root, asks };
}

it('the box reads a rule change as a change and task words as none, drafting nothing and changing nothing', async () => {
  const { box: b, root, asks } = box();
  expect(await b.reads('turn sounds off')).toEqual({ change: true });
  expect(await b.reads('use Chinese')).toEqual({ change: true });
  expect(await b.reads('make the checkout page load faster')).toEqual({ change: false });
  expect(asks).toEqual([]);
  expect(JSON.parse(readFileSync(join(root, 'config.json'), 'utf8'))).toEqual({ sounds: true });
});
