import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test, { after } from 'node:test';
import { dump, fixture, fullWindow, issue, marked, recordOf, sandbox, TASK } from '../1116/helpers.mjs';
import { criterionId, fileBody, nameCriteria, SLOW, WINDOW_MS } from '../1874/helpers.mjs';

const LEVEL_TWO = 9538, LEVEL_THREE = 9539;
const PROVEN = "The fixture's other behaviour holds";
const BUDGET = `\`${TASK}\` stays within its p50 budget on a reference Mac`;
const AFTER = 'A line under the next heading, which no task names and no trace proves';
const bodyOf = (hashes) => [
  'A fixture issue for the budget window.',
  '',
  `${hashes} What happens`,
  'The fixture changes nothing a person sees.',
  '',
  `${hashes} Acceptance criteria`,
  '',
  `- [ ] ${PROVEN}`,
  `- [ ] ${BUDGET}`,
  '',
  `${hashes} Proof`,
  `- [ ] ${AFTER}`,
  '',
].join('\n');
const BODIES = { [LEVEL_TWO]: bodyOf('##'), [LEVEL_THREE]: bodyOf('###') };
const box = sandbox({ after });

function traced(tree, number) {
  const folder = join(box.home, '.deepbuild', 'lanes');
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, `${tree}-trace.json`), `${JSON.stringify({ lane: 'trace', state: 'PASS', tree, tests: [{ id: criterionId(number, PROVEN), state: 'PASS' }] }, null, 2)}\n`);
}

async function play() {
  const repo = fixture(box);
  for (const [number, body] of Object.entries(BODIES)) fileBody(box, number, body);
  nameCriteria(box, repo, [LEVEL_TWO, LEVEL_THREE].map((number) => criterionId(number, BUDGET)));
  await marked(box, repo);
  const commits = {}, trees = {};
  for (const [name, number] of [['level-two', LEVEL_TWO], ['level-three', LEVEL_THREE]]) {
    commits[number] = repo.push(name, number);
    trees[number] = repo.tree(commits[number]);
    traced(trees[number], number);
  }
  return { commits, trees, run: await fullWindow(box, repo, { ms: WINDOW_MS }) };
}
let played;
const scene = () => (played ??= play());

function settled(s, number) {
  const record = recordOf(box, s.commits[number]);
  assert.ok(record, `the window left no record for #${number}'s commit ${s.commits[number]}\n${dump(box, s.run)}`);
  assert.equal(record.state, 'PASS', `the window was to pass #${number}'s commit: ${JSON.stringify(record)}\n${dump(box, s.run)}`);
  assert.equal(record.tests.find(({ id }) => id === TASK)?.state, 'PASS', `${TASK} was to pass on #${number}'s commit: ${JSON.stringify(record)}\n${dump(box, s.run)}`);
  const ticked = BODIES[number].replace(`- [ ] ${PROVEN}`, `- [x] ${PROVEN}\n  - Proved by the trace lane's record \`${s.trees[number]}-trace.json\``);
  const now = issue(box, number);
  assert.equal(now.body, ticked, `the window didn't tick the box the trace lane proved, as main does under \`### Acceptance criteria\`, and only that box\n${dump(box, s.run)}`);
  assert.equal(now.state, 'CLOSED', `the window left #${number} open though a task that passed names its one criterion left unticked\n${dump(box, s.run)}`);
  assert.deepEqual(record.unmeasured ?? [], [], `the record names a criterion as unmeasured though a task names it: ${JSON.stringify(record)}`);
}

test('#5384.ac7f178c a budget window that passes a commit whose issue is headed `## Acceptance criteria` ticks the box the trace lane proved and closes the issue, as for `### Acceptance criteria`', SLOW, async () => {
  settled(await scene(), LEVEL_TWO);
});

test('#5384.85ede062 an issue headed `### Acceptance criteria` reads as on main: the proved box ticked, the criteria read up to the next heading, the issue closed', SLOW, async () => {
  settled(await scene(), LEVEL_THREE);
});
