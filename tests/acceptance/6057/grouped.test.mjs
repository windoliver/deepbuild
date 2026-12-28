import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildCounter, ended, issuesFiled, linesOf, LONG, marksOf, sandbox, show, startTick, testFile, watched } from './helpers.mjs';

const MESSAGE = 'deep-evidence is not built in this tree';
const NAMES = ['f1', 'f2', 'f3', 'f4'];
const idOf = (name) => `tests/${name}.test.mjs › ${name}`;

test('#6057.deaaf8fa four tests failing in one run with one message and passing alone are rerun together and filed as one issue listing each test', LONG, async (t) => {
  const box = sandbox(t);
  const files = Object.fromEntries(NAMES.map((name) => [`tests/${name}.test.mjs`, testFile(name, MESSAGE)]));
  const fx = watched(box, { ...buildCounter(box), ...files });
  const run = await ended(startTick(box, fx), 1_200_000);
  const { runs, builds } = marksOf(box);
  const ran = linesOf(runs);
  for (const name of NAMES) assert.ok(ran.filter((one) => one === name).length >= 2, `${idOf(name)} never ran again after the main run failed it\n${show(run)}`);
  const issues = issuesFiled(box);
  assert.equal(issues.length, 1, `one cause failed ${NAMES.length} tests, but the tick filed ${issues.length} issues: ${issues.map(({ title }) => title).join(' | ')}\n${show(run)}`);
  const [issue] = issues;
  const text = `${issue.title}\n${issue.body}`;
  for (const name of NAMES) assert.ok(text.includes(idOf(name)), `the one issue filed, #${issue.number} "${issue.title}", doesn't list ${idOf(name)}\n${text}`);
  const builtTimes = linesOf(builds).length;
  assert.ok(builtTimes >= 1, `the watched tree's workspace build never ran, so its reruns can't be counted\n${show(run)}`);
  assert.ok(builtTimes - 1 < NAMES.length, `the tick prepared ${builtTimes - 1} reruns after its main run for ${NAMES.length} failures sharing one message: one rerun per test, not together\n${show(run)}`);
});
