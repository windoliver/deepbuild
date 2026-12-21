import { expect, it } from 'vitest';
import register from '../../jobs/import/index.js';
import { paramsOf, takes } from '../src/job-kinds.js';

it('each import tool takes at least one of its kind\'s fixtures as an install reads them, so none is refused before it runs', async () => {
  const kinds: Record<string, any> = {};
  const tools: { tool: string; params: any }[] = [];
  await register({ registerCheck: () => {}, registerJob: (kind: string, d: any) => { kinds[kind] = d; }, registerJobTool: (_kind: string, d: any) => { tools.push(d); } });
  const { schema, qualification } = kinds['import'];
  const read = qualification.fixtures.map((f: { params: unknown }) => paramsOf(schema.params, f.params));
  expect(tools.filter((t) => !read.some((params: any) => takes(t.params, params))).map((t) => t.tool)).toEqual([]);
});
