import { expect, it } from 'vitest';
import { jobsOn } from './jobs-host.js';

function jobsWritingTiles() {
  const tool = { tool: 'tiler@1.0.0', plugin: 'test', build: 'b', descriptor: { tool: 'tiler@1.0.0', params: {}, run: { dir: 'tool', entry: 'tile.mjs' }, qualification: null } };
  const bytes = (s: string) => new TextEncoder().encode(s);
  const host = {
    jobs: () => [{ kind: 'test.tile', plugin: 'test', descriptor: { schema: { params: {}, inputs: {} }, outputs: { graph: {}, tiles: { when: 'tiled' }, 'tile.*': { when: 'tiled' } }, key: [], output_checks: [], qualification: { fixtures: [] } }, tools: [tool] }],
    jobParams: (_: string, p: Record<string, unknown>) => p,
    runJobTool: async (_t: string, _k: string, p: Record<string, unknown>) => ({ graph: bytes('graph'), ...(p['tiled'] ? { tiles: bytes('manifest'), 'tile.1.0': bytes('b'), 'tile.0.0': bytes('a') } : {}), tilesets: bytes('stray') }),
  };
  return jobsOn(host).jobs;
}

const kept = (done: Record<string, unknown>) => Object.fromEntries(Object.entries(done['outputs'] as Record<string, { sha256: string }>).map(([n, o]) => [n, o.sha256]));

it('an output declared as a prefix with .* keeps each output the tool writes under that prefix, written when an object param is given', async () => {
  const jobs = jobsWritingTiles();
  const tiled = await jobs.run({ kind: 'test.tile', tool: 'tiler@1.0.0', params: JSON.stringify({ tiled: { tile_size: 16 } }), inputs: [] }, 'mcp:1');
  expect(tiled['status'], JSON.stringify(tiled)).toBe('done');
  expect(kept(tiled)).toEqual({ graph: 'graph', tiles: 'manifest', 'tile.0.0': 'a', 'tile.1.0': 'b' });
  const plain = await jobs.run({ kind: 'test.tile', tool: 'tiler@1.0.0', params: JSON.stringify({}), inputs: [] }, 'mcp:1');
  expect(kept(plain)).toEqual({ graph: 'graph' });
});
