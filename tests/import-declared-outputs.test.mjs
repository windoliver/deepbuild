import assert from 'node:assert/strict';
import { test } from 'node:test';
import register from '../packages/jobs/import/index.ts';

test('the import kind declares every output its tools name, so the installer admits the extension', async () => {
  const kinds = {};
  const tools = [];
  await register({ registerCheck: () => {}, registerJob: (kind, d) => { kinds[kind] = d; }, registerJobTool: (kind, d) => tools.push({ kind, ...d }) });
  const undeclared = tools.flatMap((t) => (t.outputs ?? []).filter((o) => !Object.hasOwn(kinds[t.kind].outputs, o)).map((o) => `${t.tool} ${o}`));
  assert.deepEqual(undeclared, []);
});
