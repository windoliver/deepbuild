// #1868's budgets: a canvas.user cells call on a long record, and deep_status on 200,000 run events, each within 20%
// of its time on a short record, on a reference Mac. node benchmarks/canvas-world.mjs <test file> runs that criterion's
// blind acceptance test (tests/acceptance/1868/), which seeds both records, starts both hubs and judges the five runs
// by scripts/benchmark.mjs's judgeLimit, and prints its verdict as one JSON line, exiting 0 whatever the verdict so the
// budget window can time it. The task names the test file so a change the test can see reaches the task. `judge`
// reads that line on stdin and prints it as the window's target verdict. #265's budget (eight logic-moved movers with
// emitters, trails and wakes within the showpiece's 4 ms of frame CPU at p95) is a vitest file, run the same way, as is
// #269's (a 256 × 256 grid image drawn smooth at 512 × 512 px within the data view class's 2 ms of frame GPU at p95).
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const TESTS = {
  'tests/acceptance/1868/canvas-cells.test.mjs': '#1868.f34f3f9c',
  'tests/acceptance/1868/status-runs.test.mjs': '#1868.bf84aa8b',
  'tests/acceptance/265/ac6-budgets.test.ts': '#265.e3eb2a00',
  'tests/acceptance/269-redraft-ac6/ac6-budgets.test.ts': '#269.6ad7e180',
  'tests/acceptance/3530/ac3-writes.test.ts': '#3530.9355f915',
  'tests/acceptance/3530/ac4-metering.test.ts': '#3530.80a29246',
  'tests/acceptance/214/ac7-budget.test.ts': '#214.571429f4',
  'tests/acceptance/307/ac2-budget.test.ts': '#307.3fbf67ca',
  'tests/acceptance/543/ac07-budgets.test.ts': '#543.f5ff3dd2',
  'tests/acceptance/291/ac07-budgets.test.ts': '#291.f8f02fbf',
  'tests/acceptance/302/ac06-budgets.test.ts': '#302.40b78728',
  'tests/acceptance/212-redraft-3975/ac9-merge.test.ts': '#212.bc3751ef',
  'tests/acceptance/212-redraft-3975/ac9-worker-buffers.test.ts': '#212.bc3751ef',
  'tests/acceptance/1467/budget.test.ts': '#1467.41fa94ba',
  'tests/acceptance/953-redraft-3442/budget.test.ts': '#953.7fa9a285',
  'tests/acceptance/2677/start-footprint.test.ts': '#2677.03b2bfc7',
  'tests/acceptance/2677/sessions.test.ts': ['#2677.e639eba5', '#2677.1f2fb669'],
  'tests/acceptance/2677/feeds.test.ts': '#2677.e408f3bf',
};
const CHECKOUT = fileURLToPath(new URL('..', import.meta.url));

/** The test's verdict: PASS only when its one test passed and none failed, else the state its failure opens with. */
function verdictOf(code, output) {
  const held = /\[((INCONCLUSIVE|BLOCKED|INVALID)\b.*)\]\s*$/m.exec(output);
  if (held) return { status: held[2], reason: held[1] };
  if (code === 0 && /^ℹ pass 1$/m.test(output) && /^ℹ fail 0$/m.test(output)) return { status: 'PASS', reason: 'the test passed: all five runs within 1.20 times the reference record\'s time (empty for cells, 1,000 run events for deep_status) on a reference Mac' };
  if (code === 0 && /^\s*Tests\s+\d+ passed/m.test(output)) return { status: 'PASS', reason: 'the test passed: all five runs within its limit on a reference Mac' };
  const message = /AssertionError[^:]*: (.+)/.exec(output)?.[1] ?? /Error: (.+)/.exec(output)?.[1] ?? `the test exited ${code}`;
  // Never PASS here: the test did not pass. A failure with no state of its own (an assertion on the reply, say) is
  // the change failing the criterion.
  const status = /^(FAIL|INCONCLUSIVE|BLOCKED|INVALID)\b/.exec(message)?.[1];
  return { status: status ?? (/AssertionError/.test(output) ? 'FAIL' : 'BLOCKED'), reason: message.trim() };
}

function judge(current) {
  const { status, reason, criterion } = current ?? {};
  if (!['PASS', 'FAIL', 'INCONCLUSIVE', 'BLOCKED', 'INVALID'].includes(status) || typeof reason !== 'string') return { status: 'BLOCKED', targets: {}, reason: 'no verdict in the report' };
  return { status, targets: { [criterion]: { status, reason } }, reason: `${criterion}: ${reason}` };
}

const [mode, only] = process.argv.slice(2);
const criteria = [TESTS[mode] ?? []].flat();
if (mode === 'judge' && process.argv.length === 3) {
  try { console.log(JSON.stringify(judge(JSON.parse(readFileSync(0, 'utf8'))?.current))); }
  catch (error) { console.log(JSON.stringify({ status: 'BLOCKED', targets: {}, reason: `invalid judge input: ${error.message}` })); }
} else if (only ? criteria.length > 1 && criteria.includes(only) && process.argv.length === 4 : criteria.length === 1 && process.argv.length === 3) {
  // Uncoloured, so the reporter's summary lines read as verdictOf matches them.
  const { FORCE_COLOR, ...env } = process.env;
  const [root, file] = [mode.slice(0, mode.lastIndexOf('/')), mode.slice(mode.lastIndexOf('/') + 1)];
  const args = mode.endsWith('.ts') ? ['node_modules/vitest/vitest.mjs', 'run', '--root', root, file, '--testTimeout=600000', ...(only ? ['-t', only] : [])] : ['--test', mode];
  const ran = spawnSync(process.execPath, args, { cwd: CHECKOUT, env: { ...env, NO_COLOR: '1' }, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  console.log(JSON.stringify({ criterion: only ?? criteria[0], ...verdictOf(ran.status, `${ran.stdout}\n${ran.stderr}`) }));
} else {
  console.error(`use ${Object.entries(TESTS).map(([file, ids]) => (Array.isArray(ids) ? ids.map((id) => `${file} ${id}`).join(' or ') : file)).join(' or ')}, or judge (JSON on stdin)`);
  process.exitCode = 2;
}
