import assert from 'node:assert/strict';
import test from 'node:test';
import { assertExit, beforeLane, criterionId, json, laneLinesFor, LINES, lintAt, linesOf, named, repository, sandbox, show, SLOW, SUITE } from './helpers.mjs';

const dir = `tests/acceptance/${SUITE}`;
const CRITERIA = { gone: 'The planted a is one where the twin gone is its wrong program', kept: 'The planted a is one where the twin kept is its wrong program' };
const ID = Object.fromEntries(Object.entries(CRITERIA).map(([key, text]) => [key, criterionId(SUITE, text)]));
const GONE_TEST = { path: `${dir}/gone.test.mjs`, name: `${ID.gone} a reads one under gone` };
const KEPT_TEST = { path: `${dir}/kept.test.mjs`, name: `${ID.kept} a reads one under kept` };
const source = ({ name }) => `import assert from 'node:assert/strict';
import test from 'node:test';
import { a } from '../../../src/a.mjs';

test(${JSON.stringify(name)}, () => {
  assert.equal(a, 1);
});
`;

const laneRefusedForNoFiles = (result) => [...new Set(result.stdout.split('\n').filter((line) => line.startsWith('FAIL before: ')).flatMap((line) => [...line.matchAll(/([\w.-]+) has no files/g)].map(([, twin]) => twin)))].sort();
const lintListedForNoFiles = (result) => linesOf(result).map((line) => line.match(new RegExp(`^FAIL twins: ${dir}/twins/([\\w.-]+): has no files$`))?.[1]).filter(Boolean).sort();

test('#6588.8f6e40b8 the lint lists as having no files exactly the twins the before lane refuses as having no files', SLOW, (t) => {
  const box = sandbox(t);
  const cwd = repository(box, {
    base: { '.gitignore': 'node_modules\n', 'src/a.mjs': 'export const a = 1;\n' },
    change: {
      [GONE_TEST.path]: source(GONE_TEST),
      [KEPT_TEST.path]: source(KEPT_TEST),
      [`${dir}/twins.json`]: json({ [ID.gone]: ['gone'], [ID.kept]: ['kept'] }),
      [`${dir}/twins/kept/lines.json`]: LINES,
    },
  });
  const lane = beforeLane(box, cwd, Object.values(CRITERIA));
  assert.match(lane.stdout, /^proof: wall time /m, `the before lane did not run to its end\n${show(lane)}`);
  const goneLines = laneLinesFor(lane, named(GONE_TEST.path, GONE_TEST.name));
  assert.ok(goneLines.some((line) => line.startsWith('FAIL before: ') && line.includes('its planted wrong program gone has no files')), `the lane does not refuse gone as having no files\n${show(lane)}`);
  const keptLines = laneLinesFor(lane, named(KEPT_TEST.path, KEPT_TEST.name));
  assert.ok(keptLines.some((line) => line.startsWith('PASS before: ') && line.endsWith(': failed on kept at its assertion')), `the test needing kept is not proven on kept\n${show(lane)}`);
  assert.deepEqual(keptLines.filter((line) => line.includes('has no files')), [], show(lane));
  const result = lintAt(box, cwd);
  assertExit(result, 1);
  const refused = laneRefusedForNoFiles(lane);
  const listed = lintListedForNoFiles(result);
  assert.deepEqual(listed.filter((twin) => !refused.includes(twin)), [], `the lint lists twins the lane does not refuse as having no files\n${show(result)}`);
  assert.deepEqual(refused.filter((twin) => !listed.includes(twin)), [], `the lint misses twins the lane refuses as having no files\n${show(result)}`);
  assert.deepEqual(listed, ['gone'], show(result));
});
