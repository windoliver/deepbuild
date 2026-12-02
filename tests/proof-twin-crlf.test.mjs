// A lines.json twin (#1832) applies to a file with CRLF line endings: its lines carry no line ending, so they are
// matched and laid as the file's own lines. #1688's AC2 twin edits
// contracts/api-report/extension-api.api.md, which is CRLF, and read BLOCKED in the before lane until it could.
import assert from 'node:assert/strict';
import test from 'node:test';
import { beforeLane, blockedFor, criterionId, json, LONG, named, provenOn, ranToEnd, repository, sandbox, show } from './acceptance/1832/helpers.mjs';

const ISSUE = 9833;
const dir = `tests/acceptance/${ISSUE}`;
const CRITERION = 'The greeting names the person';
const ID = criterionId(ISSUE, CRITERION);
const TEST = { path: `${dir}/greet.test.mjs`, name: `${ID} the greeting names Ada` };
const crlf = (lines) => `${lines.join('\r\n')}\r\n`;
const GREET = crlf(['export function greet(name) {', '  return `Hello, ${name}`;', '}']);
const SOURCE = `import assert from 'node:assert/strict';
import test from 'node:test';
import { greet } from '../../../src/greet.mjs';

test(${JSON.stringify(TEST.name)}, () => {
  assert.equal(greet('Ada'), 'Hello, Ada');
});
`;
const TWIN = 'greets-nobody';

test('a lines.json twin applies to a file with CRLF line endings and proves its test', LONG, (t) => {
  const box = sandbox(t, 'deep-twin-crlf-');
  const cwd = repository(box, {
    base: { 'src/greet.mjs': GREET },
    change: {
      [TEST.path]: SOURCE,
      [`${dir}/twins/${TWIN}/lines.json`]: json({ 'src/greet.mjs': [{ find: ['  return `Hello, ${name}`;'], wrong: ['  return `Hello, ${name}`.slice(0, 5);'] }] }),
      [`${dir}/twins.json`]: json({ [ID]: [TWIN] }),
    },
    message: `Test the greeting\n\nPart of #${ISSUE}`,
  });
  const result = beforeLane(box, cwd, ISSUE, [CRITERION]);
  ranToEnd(result);
  assert.deepEqual(blockedFor(result, TWIN, 'src/greet.mjs'), [], `the twin was not laid on the CRLF file\n${show(result)}`);
  provenOn(result, named(TEST.path, TEST.name), TWIN);
});
