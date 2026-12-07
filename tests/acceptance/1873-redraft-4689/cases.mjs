import { CORES, dated, ended, fileIssue, known, launch, plantedCounters, sandbox, show, status, watched, JOB } from '../4689/watch-helpers.mjs';

export const NAME = 'stays within its budget';
export const TIMED = `tests/timed.test.mjs › ${NAME}`;
export const LONG = { timeout: 1_200_000 }; // deadline: one scene's tick runs main's head, again alone, and bisects, well under twenty minutes
const FILES = {
  'lib/work.mjs': 'export const work = async () => {};\n',
  'tests/timed.test.mjs': `import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport { work } from '../lib/work.mjs';\ntest(${JSON.stringify(NAME)}, async () => {\n  const start = performance.now();\n  await work();\n  const took = performance.now() - start;\n  assert.ok(took < 1000, 'work took ' + Math.round(took) + ' ms against a budget of 1000 ms');\n});\n`,
};
const SLOW = { 'lib/work.mjs': 'export const work = () => new Promise((done) => setTimeout(done, 2500));\n' };
const FILE = known({ timing: [TIMED], timingIssues: { [TIMED]: dated('a fixture budget, set apart when the run left under one core idle', 9801, 2) } });

export const COUNTED = { name: '1.5 cores idle beside a load of 200', idle: 1.5, load: 200, reading: /(?<![\d.])(?:1\.50*|1500)(?![\d.])/, expected: 'counted as a failure' };
export const APART = { name: '0.5 cores idle beside a load of 0.2', idle: 0.5, load: 0.2, reading: /(?<![\d.])(?:0\.50*|500)(?![\d.])/, expected: 'set apart' };
export const CASES = [COUNTED, APART];

const pause = (ms) => new Promise((done) => setTimeout(done, ms)); // deadline: half a second between status polls while the tick runs

export async function scene(t, { idle, load, reading, counters = 'planted' }) {
  const box = await sandbox(t);
  fileIssue(box, 9801);
  const fx = watched(box, FILE, FILES, [SLOW]);
  const child = launch(box, [process.execPath, JOB, 'tick'], { cwd: fx.mac, env: plantedCounters({ idle, load, counters }) });
  let over = false;
  const done = ended(child, 1_080_000).then((run) => { over = true; return run; }); // deadline: a tick that never ends is stopped by its group's PID and fails at an assertion
  const polls = [];
  while (!over) {
    polls.push(await status(box, fx));
    await pause(500);
  }
  const run = await done;
  const after = await status(box, fx);
  const naming = run.stdout.split('\n').find((line) => line.includes(NAME) && /\bidle\b/.test(line) && reading.test(line));
  const paused = after.state === 'paused' && after.line.includes(NAME);
  const open = after.state === 'open' && polls.every(({ state }) => state === 'open');
  const outcome = paused ? 'counted as a failure' : open && naming ? 'set apart' : `neither: status ${after.state}${open ? ', no line names the test with its idle reading' : ''}`;
  const shown = `planted ${counters === 'from-load' ? 'the idle cores made from the load' : `${idle} of ${CORES} cores idle`} beside a load of ${load}\n${show(run)}\npolls: ${JSON.stringify(polls.map(({ state, line }) => `${state}: ${line}`))}\nstatus after: ${after.line}`;
  return { outcome, paused, open, naming, after, shown };
}
