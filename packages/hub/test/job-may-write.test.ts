import { expect, it } from 'vitest';
import type { Jobs } from '../src/jobs.js';
import { jobsOn } from './jobs-host.js';

function jobsWritingPaletteOfIndexedFiles() {
  const tool = { tool: 'sprites@1.0.0', plugin: 'test', build: 'b', descriptor: { tool: 'sprites@1.0.0', params: {}, run: { dir: 'tool', entry: 'sprites.mjs' }, qualification: null, outputs: ['clips'], may_write: ['palette'] } };
  const bytes = (s: string) => new TextEncoder().encode(s);
  const host = {
    jobs: () => [{ kind: 'test.sprites', plugin: 'test', descriptor: { schema: { params: {}, inputs: {} }, outputs: { clips: {}, palette: {} }, key: [], output_checks: [], qualification: { fixtures: [] } }, tools: [tool] }],
    jobParams: (_: string, p: Record<string, unknown>) => p,
    runJobTool: async (_t: string, _k: string, p: Record<string, unknown>) => ({ ...(p['clipless'] ? {} : { clips: bytes('clips') }), ...(p['indexed'] ? { palette: bytes('palette') } : {}) }),
  };
  return jobsOn(host).jobs;
}

const kept = (done: Record<string, unknown>) => Object.fromEntries(Object.entries(done['outputs'] as Record<string, { sha256: string }>).map(([n, o]) => [n, o.sha256]));
const run = (jobs: Jobs, params: Record<string, unknown>) => jobs.run({ kind: 'test.sprites', tool: 'sprites@1.0.0', params: JSON.stringify(params), inputs: [] }, 'mcp:1');

it('an output a tool may write is kept when the tool writes it and is no failure when the input gives none', async () => {
  const jobs = jobsWritingPaletteOfIndexedFiles();
  const indexed = await run(jobs, { indexed: true });
  expect(indexed['status'], JSON.stringify(indexed)).toBe('done');
  expect(kept(indexed)).toEqual({ clips: 'clips', palette: 'palette' });
  const rgb = await run(jobs, {});
  expect(rgb['status'], JSON.stringify(rgb)).toBe('done');
  expect(kept(rgb)).toEqual({ clips: 'clips' });
});

it('an output a tool declares it writes still fails the run when the tool writes none of it', async () => {
  const clipless = await run(jobsWritingPaletteOfIndexedFiles(), { clipless: true, indexed: true });
  expect(clipless['status']).toBe('failed');
  expect(String(clipless['reason'])).toContain('sprites@1.0.0 wrote no clips, which test.sprites declares; nothing was kept');
});
