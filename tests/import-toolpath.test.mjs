import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import register from '../packages/jobs/import/index.ts';

const fixture = (name) => readFileSync(new URL(`../packages/jobs/import/fixtures/${name}`, import.meta.url), 'utf8');
const b64 = (text) => Buffer.from(text).toString('base64');

test('import.toolpath passes the squares fixture and fails a fragment whose segment leaves its row, naming the point and the move', async () => {
  const checks = {};
  await register({ registerCheck: (name, run) => { checks[name] = run; }, registerJob: () => {}, registerJobTool: () => {} });
  const run = (fragment) => checks['import.toolpath']({ outputs: { table: b64(fixture('squares.table.csv')), fragment: b64(fragment) }, job: { params: { from: 'gcode' } } });

  const right = await run(fixture('squares.fragment.json'));
  assert.equal(right.outcome, 'passed', JSON.stringify(right.failures));

  const moved = JSON.parse(fixture('squares.fragment.json'));
  moved.items.toolpath.params.points[3][1] = 0.0003;
  const wrong = await run(JSON.stringify(moved));
  assert.equal(wrong.outcome, 'failed');
  assert.match(wrong.failures[0].message, /items\/toolpath\/params\/points\/3 .* extrude move 2 /);
});
