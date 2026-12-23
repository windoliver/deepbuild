import { expect, it } from 'vitest';
import { jobsOn } from './jobs-host.js';

function jobsCheckingOnGrid(ran: string[]) {
  const tool = { tool: 'drawer@1.0.0', plugin: 'test', build: 'b', descriptor: { tool: 'drawer@1.0.0', params: {}, run: { dir: 'tool', entry: 'draw.mjs' }, qualification: null } };
  const descriptor = { schema: { params: {}, inputs: {} }, outputs: { frame: {} }, key: [], output_checks: ['frame.fringe', 'pixel.grid'], checks_when: { 'pixel.grid': 'pixel' }, qualification: { fixtures: [] } };
  const host = {
    jobs: () => [{ kind: 'test.draw', plugin: 'test', descriptor, tools: [tool] }],
    jobParams: (_: string, p: Record<string, unknown>) => p,
    runJobTool: async () => ({ frame: new TextEncoder().encode('frame') }),
    runCheck: async (check: string) => {
      ran.push(check);
      return check === 'pixel.grid'
        ? { outcome: 'failed', failures: [{ message: 'pixel.soft_alpha: frame 1' }], readings: {} }
        : { outcome: 'passed', failures: [], readings: {} };
    },
  };
  return jobsOn(host).jobs;
}

it('an output check named in checks_when runs only when its object param is given', async () => {
  const ran: string[] = [];
  const jobs = jobsCheckingOnGrid(ran);
  const plain = await jobs.run({ kind: 'test.draw', tool: 'drawer@1.0.0', params: JSON.stringify({}), inputs: [] }, 'mcp:1');
  expect(plain['status'], JSON.stringify(plain)).toBe('done');
  expect(ran).toEqual(['frame.fringe']);
  const gridded = await jobs.run({ kind: 'test.draw', tool: 'drawer@1.0.0', params: JSON.stringify({ pixel: { cell: 16, palette: 'dawn16' } }), inputs: [] }, 'mcp:1');
  expect(gridded).toMatchObject({ status: 'failed', check: 'pixel.grid' });
  expect(ran).toEqual(['frame.fringe', 'frame.fringe', 'pixel.grid']);
});
