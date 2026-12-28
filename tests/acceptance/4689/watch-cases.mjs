import { CORES, dated, fileIssue, known, plantedCounters, sandbox, show, status, tick, watched } from './watch-helpers.mjs';

export const NAME = 'stays within its budget';
export const TIMED = `tests/timed.test.mjs › ${NAME}`;
const FILES = {
  'lib/work.mjs': 'export const work = async () => {};\n',
  'tests/timed.test.mjs': `import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport { work } from '../lib/work.mjs';\ntest(${JSON.stringify(NAME)}, async () => {\n  const start = performance.now();\n  await work();\n  const took = performance.now() - start;\n  assert.ok(took < 1000, 'work took ' + Math.round(took) + ' ms against a budget of 1000 ms');\n});\n`,
};
const SLOW = { 'lib/work.mjs': 'export const work = () => new Promise((done) => setTimeout(done, 2500));\n' };
const FILE = known({ timing: [TIMED], timingIssues: { [TIMED]: dated('a fixture budget, set apart when the run was loaded', 9801, 2) } });

export const CASES = [
  { name: '1.5 cores idle beside a load of 200', idle: 1.5, load: 200, expected: 'counted as a failure' },
  { name: '0.5 cores idle beside a load of 0.5', idle: 0.5, load: 0.5, expected: 'set apart' },
];

export async function scene(t, { idle, load, counters = 'planted' }) {
  const box = await sandbox(t);
  fileIssue(box, 9801);
  const fx = watched(box, FILE, FILES, [SLOW]);
  const run = await tick(box, fx, plantedCounters({ idle, load, counters }));
  const after = await status(box, fx);
  const apartLine = run.stdout.split('\n').find((line) => line.trimStart().startsWith('INCONCLUSIVE') && line.includes(TIMED) && !/flaky/.test(line));
  const outcome = after.state === 'paused' && after.line.includes(NAME) ? 'counted as a failure'
    : after.state === 'open' && apartLine ? 'set apart'
      : `neither: status ${after.state}`;
  const shown = `planted ${counters === 'from-load' ? 'the idle cores from the load' : `${idle} of ${CORES} cores idle`} beside a load of ${load}\n${show(run)}\nstatus after: ${after.line}`;
  return { outcome, shown };
}
