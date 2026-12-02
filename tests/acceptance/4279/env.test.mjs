import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import test from 'node:test';
import { affected, childFile, dump, expectIdleStop, expectRead, HOME_PATH, kept, notedAs, REAL_HOME, sandbox, TEST, tree } from './helpers.mjs';

const CHILD = 'tests/fixture-4279-child.test.mjs';

test("#4279.169224e9 a variable set in the job's environment to a value found nowhere else appears in nothing the look keeps, and each home folder in it reads ~", TEST, async (t) => {
  const box = sandbox(t);
  const planted = `planted-${randomBytes(12).toString('hex')}`;
  const fixture = tree(box, { [CHILD]: childFile(box) }, { at: box.home });
  const run = await affected(box, fixture, [CHILD], { env: { T4279_PLANTED: planted } });
  const all = () => dump(box, run);
  expectIdleStop(box, run);
  const file = notedAs(box, 'file'), child = notedAs(box, 'child');
  assert.ok(file && child, `${CHILD} never noted its process and child, so this run proves nothing\n${all()}`);
  const lines = [...expectRead(box, run, file.pid, `${CHILD}'s own process`), ...expectRead(box, run, child.pid, `the child ${CHILD} started`)];

  const keptFiles = kept(run);
  const holding = [...lines.filter((line) => line.includes(planted)).map(() => "the stop's message"), ...keptFiles.filter(({ text }) => text.includes(planted)).map(({ path }) => path)];
  assert.deepEqual(holding, [], `the planted variable's value is in what the look keeps\n${all()}`);

  const homes = [...lines.filter((line) => line.includes(box.home) || line.includes(REAL_HOME) || HOME_PATH.test(line)).map(() => "the stop's message"),
    ...keptFiles.filter(({ text }) => text.includes(box.home) || text.includes(REAL_HOME) || HOME_PATH.test(text)).map(({ path }) => path)];
  assert.deepEqual(homes, [], `a home folder reads as itself, not ~, in what the look keeps\n${all()}`);
  assert.ok([...lines, ...keptFiles.map(({ text }) => text)].some((text) => text.includes('~/tree/')), `nothing the look kept for the job's processes, whose commands run in the tree under the job's home folder, reads that folder as ~\n${lines.join('\n')}\n${all()}`);
});
