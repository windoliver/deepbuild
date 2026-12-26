import { expect, it } from 'vitest';
import register from '../../jobs/import/index.js';
import { paramsOf, takes } from '../src/job-kinds.js';

it('each import tool takes at least one of its kind\'s fixtures as an install reads them, so none is refused before it runs', async () => {
  const kinds: Record<string, any> = {};
  const tools: { kind: string; tool: string; params: any }[] = [];
  await register({ registerCheck: () => {}, registerJob: (kind: string, d: any) => { kinds[kind] = d; }, registerJobTool: (kind: string, d: any) => { tools.push({ kind, ...d }); } });
  const read = (kind: string) => kinds[kind].qualification.fixtures.map((f: { params: unknown }) => paramsOf(kinds[kind].schema.params, f.params));
  expect(new Set(tools.map((t) => t.kind))).toEqual(new Set(['import', 'contour.build']));
  expect(tools.filter((t) => !read(t.kind).some((params: any) => takes(t.params, params))).map((t) => t.tool)).toEqual([]);
});
