import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll } from 'vitest';
import { Box } from '../src/box.ts';

const roots: string[] = [];
afterAll(() => { for (const r of roots) rmSync(r, { recursive: true, force: true }); });

export function box(settings?: object, given: Partial<ConstructorParameters<typeof Box>[0]> = {}) {
  const root = mkdtempSync(join(tmpdir(), 'box-'));
  roots.push(root);
  if (settings) writeFileSync(join(root, 'config.json'), `${JSON.stringify(settings)}\n`);
  const asks: string[] = [];
  return {
    box: new Box({
      root, plant: undefined, now: () => Date.UTC(2026, 11, 3),
      raise: async () => { const id = `ask:${asks.length + 1}`; asks.push(id); return id; },
      folders: async () => [], lessons: async () => [], forget: async () => undefined, learn: async () => undefined, approved: async () => undefined,
      commands: async () => [], run: async () => undefined, ...given,
    }),
    asks,
    config: () => JSON.parse(readFileSync(join(root, 'config.json'), 'utf8')) as Record<string, unknown>,
  };
}
