import { PACKAGES_BUILDS } from './builds.mjs';
import { LIMITS, counterOf } from './plan.mjs';

const ORDER = ['PASS', 'RED', 'INCONCLUSIVE', 'BLOCKED', 'INVALID', 'FAIL'];
export const worst = (states) => states.reduce((found, state) => (ORDER.indexOf(state) > ORDER.indexOf(found) ? state : found), 'PASS');
export const plain = (text) => text.replace(/\x1b\[[0-9;]*[A-Za-z]/g, '').replace(/\r/g, '');

const LOAD_ERROR = /Failed to load|failed to load config|Cannot find (module|package)|SyntaxError|ERR_MODULE_NOT_FOUND|Failed to resolve entry/;
const SCRIPT_LOAD_ERROR = /ERR_MODULE_NOT_FOUND|MODULE_NOT_FOUND|^SyntaxError.*/m;
const ASSERTION = /AssertionError|ERR_ASSERTION|Snapshot .* mismatched|assertion .*failed|panicked at/;
const ENVIRONMENT = /could not execute process|--offline was specified|in the offline mode|ENOSPC|No space left on device|ETIMEDOUT|ECONNRESET|EAI_AGAIN|Could not resolve host|failed to (download|get successful HTTP response)/;
const STATE_LINE = /^(PASS|FAIL|BLOCKED|INVALID|INCONCLUSIVE)\b.*$/gm;
const brief = (line) => line.trim().replace(/\s+/g, ' ').slice(0, 180);
const lastOf = (text, pattern) => [...text.matchAll(pattern)].at(-1);
const count = (line, word) => Number(line.match(new RegExp(`(\\d+) ${word}`))?.[1] ?? 0);

function vitestCount(text) {
  const line = lastOf(text, /^ *Tests +(.+)$/gm)?.[1];
  if (!line) return null;
  return { passed: count(line, 'passed'), failed: count(line, 'failed'), unrun: count(line, 'skipped') + count(line, 'todo') + (/^ *↓/m.test(text) ? 1 : 0), says: `Tests ${brief(line)}` };
}
const MARK = /^ *[\u2713\u00d7\u2193] .* > /gm;
/** The number of tests in vitest's totals once they stand after the line of each, or else 0. A vitest that a test runs prints totals too: they stand before the lines still to come, or count other lines. */
export function printedTotals(output) {
  const text = plain(output), totals = lastOf(text, /^ *Tests +\d.*\((\d+)\)$/gm), marks = [...text.matchAll(MARK)];
  return marks.length === Number(totals?.[1]) && marks.at(-1)?.index < totals.index ? marks.length : 0;
}
function nodeCount(text) {
  const read = (word) => Number(lastOf(text, new RegExp(`^(?:\\u2139|#) ${word} (\\d+)$`, 'gm'))?.[1] ?? NaN);
  const empty = [...text.matchAll(/^\u2714 \S+\.[mc]?[jt]s \([\d.]+ms\)$/gm)].length;
  const passed = read('pass') - empty, failed = read('fail'), unrun = read('skipped') + read('todo') + read('cancelled');
  return [passed, failed, unrun].some(Number.isNaN) ? null : { passed, failed, unrun: unrun + empty, says: `${passed} passed, ${failed} failed, ${unrun} skipped, todo or cancelled${empty ? `, ${empty} files with no test` : ''}` };
}
function cargoCount(text) {
  const lines = [...text.matchAll(/^test result: \w+\. (\d+) passed; (\d+) failed; (\d+) ignored; \d+ measured; (\d+) filtered out/gm)];
  if (!lines.length) return null;
  const [passed, failed, ignored, filtered] = [1, 2, 3, 4].map((at) => lines.reduce((sum, line) => sum + Number(line[at]), 0));
  return { passed, failed, unrun: 0, says: `${passed} passed, ${failed} failed${ignored ? `, ${ignored} ignored and not run` : ''}${filtered ? `, ${filtered} filtered out` : ''}` };
}
const COUNTERS = { vitest: vitestCount, node: nodeCount, cargo: cargoCount };

const FAILED = { vitest: /^ *[\u00d7\u2717] (.+?)(?: \d+ ?ms)?$/gm, node: /^ *\u2716 (?!failing tests)(.+?)(?: \([\d.]+ms\))?$/gm, cargo: /^test (.+?) \.\.\. FAILED$/gm };
function failedNames(step, text) {
  const names = [...new Set([...text.matchAll(FAILED[counterOf(step)])].map(([, name]) => brief(name)))];
  return names.length ? `: ${names.slice(0, 6).join(' | ')}${names.length > 6 ? ` | and ${names.length - 6} more in the log` : ''}` : '';
}

const PAST_MESSAGE = /^\s+at |^\s*\u276f |^note: /;
const asserts = (text, words) => text.split('\n').some((line, at, lines) => {
  if (!ASSERTION.test(line)) return false;
  const rest = lines.slice(at + 1, at + 60), end = rest.findIndex((next) => PAST_MESSAGE.test(next));
  return [line, ...rest.slice(0, end < 0 ? rest.length : end)].join('\n').includes(words);
});

const OWN_ERROR = /^error: (test failed, to rerun pass |\d+ targets? failed:)/;
const RERUN = /error: test failed, to rerun pass /, FAILED_RESULT = /^test result: FAILED\. \d+ passed; \d+ failed; \d+ ignored; \d+ measured; \d+ filtered out/;
function blockedSection(name, lines) {
  const [panic, words, note] = lines, by = `thread '${name}' `;
  const whole = lines.length === 2 || (lines.length === 3 && note.startsWith('note: run with `RUST_BACKTRACE=1`'));
  return whole && panic.startsWith(by) && words.startsWith('BLOCKED:');
}
/** The first BLOCKED line, when cargo's sections of failed tests that hold a panic of the test's own thread and a line that starts BLOCKED:, with at most the backtrace note after them, are as many as the tests cargo counts as failed, cargo names as many failed test programs, anywhere in a line, as print a failed result this kit counts, and no line is an error of cargo's other than its own for failed tests, or says a test program did not exit as it should. Or else nothing. */
function blockedOnly(text, failed) {
  const lines = text.split('\n'), sections = [];
  let failing = false, open = null, other = false;
  for (const line of lines) {
    if ((/^error/.test(line) && !OWN_ERROR.test(line)) || line.includes("process didn't exit successfully")) other = true;
    const name = line.match(/^---- (.+) stdout ----$/)?.[1];
    if (line === 'successes:' || line === 'failures:') {
      failing = line === 'failures:';
      open = null;
    } else if (name !== undefined) {
      open = failing ? { name, lines: [] } : null;
      if (open) sections.push(open);
    } else if (open && line !== '') open.lines.push(line);
  }
  const blocked = sections.filter(({ name, lines: held }) => blockedSection(name, held)), count = (says) => lines.filter((line) => says.test(line)).length;
  const named = count(RERUN) === count(FAILED_RESULT);
  return !other && named && blocked.length === failed ? brief(blocked[0]?.lines[1] ?? '') : '';
}

function counted(step, code, text) {
  const tests = COUNTERS[counterOf(step)](text);
  const load = (text.match(LOAD_ERROR) ?? text.match(ENVIRONMENT))?.[0];
  if (!tests || tests.passed + tests.failed === 0) return load ? ['BLOCKED', `no test ran: ${load}`] : ['INCONCLUSIVE', 'no test ran'];
  if (step.fails !== undefined) {
    if (load) return ['INCONCLUSIVE', `UNEXPECTED: ${tests.says}, beside ${load}`];
    if (code === 0 || !tests.failed) return ['FAIL', `UNEXPECTED: it passes where it was to fail; ${tests.says}`];
    if (![1, 101].includes(code) || !asserts(text, step.fails)) return ['FAIL', `UNEXPECTED: not the failure the plan names; ${tests.says}`];
    return ['RED', `fails as the plan expects; ${tests.says}`];
  }
  const shown = `${tests.says}${failedNames(step, text)}`;
  if (tests.failed && load) return ['INCONCLUSIVE', `failures beside ${load}; ${shown}`];
  const blocked = counterOf(step) === 'cargo' && blockedOnly(text, tests.failed);
  if (blocked) return ['BLOCKED', `every failed test says it is blocked: ${blocked}; ${shown}`];
  if (tests.failed) return ASSERTION.test(text) ? ['FAIL', shown] : ['INCONCLUSIVE', `failures with no assertion in the output; ${shown}`];
  if (code !== 0) return load ? ['BLOCKED', `${load}; ${tests.says}`] : ['INCONCLUSIVE', `no test failed, yet it exited ${code}; ${tests.says}`];
  if (tests.unrun) return ['INCONCLUSIVE', `not every test ran; ${tests.says}`];
  return ['PASS', tests.says];
}

/** What scripts/proof.mjs prints as PASS when it had nothing to prove: no test tagged for the issue, or a change that names no issue. */
const EMPTY_PROOF = /^PASS (?:before: no tagged test to run on the merge base|trace: the change names no issue)\b.*$/m;
function exited(step, code, text) {
  const lines = [...text.matchAll(STATE_LINE)], bad = lines.filter(([, state]) => state !== 'PASS'), passed = lines.length - bad.length;
  const tally = lines.length ? `${passed} PASS lines, ${bad.length} not` : '';
  const shown = bad.slice(0, 3).map(([line]) => brief(line)).join(' | ');
  const says = [tally, shown].filter(Boolean).join(': ');
  const empty = counterOf(step) === 'proof' && text.match(EMPTY_PROOF)?.[0];
  if (empty && (code === 0 || bad.length)) return [worst(['INVALID', ...bad.map(([, state]) => state)]), `it had nothing to prove: ${brief(empty)}; ${says}`];
  if (code === 0) {
    if (counterOf(step) === 'proof' && !passed) return ['INCONCLUSIVE', 'it printed no PASS line'];
    return [worst(bad.map(([, state]) => state)), says];
  }
  if (bad.length) return [worst(bad.map(([, state]) => state)), says];
  const outside = (text.match(ENVIRONMENT) ?? text.match(SCRIPT_LOAD_ERROR))?.[0];
  if (outside) return ['BLOCKED', `it could not do its work: ${brief(outside)}`];
  const thrown = step.run[0] === 'node' && !PACKAGES_BUILDS.includes(step.run.join(' ')) && text.match(/^(?:\w*Error|\w+ \[\w+\])\b.*(?=\n(?:.*\n){0,12}? +at )/m)?.[0];
  if (thrown) return ['BLOCKED', `it threw: ${brief(thrown)}`];
  const errors = text.split('\n').filter((line) => /^error|: error |^npm (ERR!|error)|^Diff in /.test(line));
  if (!errors.length) return ['INCONCLUSIVE', [tally, 'it says no reason'].filter(Boolean).join(': ')];
  return ['FAIL', [tally, `${errors.length} error lines`, ...errors.slice(0, 2).map(brief)].filter(Boolean).join(': ')];
}

const THROWN = /^\s*(Uncaught )?\w*Error( \[\w+\])?: \S/;
/** The first line of a log that says why a test failed: the assertion's own, for a panic with the line after it, or else the first error thrown. */
export function firstFailure(output) {
  const lines = plain(output).split('\n'), at = [ASSERTION, THROWN].map((says) => lines.findIndex((line) => says.test(line))).find((found) => found >= 0) ?? -1;
  return at < 0 ? '' : brief(/panicked at/.test(lines[at]) ? `${lines[at]} ${lines[at + 1] ?? ''}` : lines[at]);
}

export function judge(step, record, output) {
  const text = plain(output), { began, code, signal } = record;
  if (!began) {
    if (record.stopped) return ['INCONCLUSIVE', `not run: ${record.stopped} while it waited for its grant`];
    const line = text.match(/^(INCONCLUSIVE|BLOCKED) .*$/m);
    return line ? [line[1], `not run: ${brief(line[0])}`] : ['BLOCKED', `never started, exit ${record.outer}`];
  }
  if (record.spawnError) return ['BLOCKED', `could not be run: ${record.spawnError}`];
  if (record.stopped) return ['INCONCLUSIVE', `stopped: ${record.stopped}`];
  if (record.timedOut) return ['INCONCLUSIVE', `did not finish in its ${step.bound} s bound`];
  if (record.outOfMemory) return ['INCONCLUSIVE', `${record.outOfMemory} of its processes were killed for memory`];
  if (record.lingered) return ['INCONCLUSIVE', `it printed its totals and did not exit in ${LIMITS.exitSeconds} s more, so it was stopped; ${vitestCount(text).says}`];
  if (record.signalled || signal || code === undefined) return ['INCONCLUSIVE', `ended by ${record.signalled ?? signal ?? 'a kill'}, not by its bound`];
  if ([124, 137, 143].includes(code)) return ['INCONCLUSIVE', `exit ${code}: a time limit or a signal inside it`];
  if ([126, 127].includes(code)) return ['BLOCKED', `exit ${code}: a command inside it could not be run`];
  const compiled = step.kind === 'build' || counterOf(step) === 'proof' ? [] : [...new Set([...text.matchAll(/^ *Compiling ([\w-]+)/gm)].map(([, name]) => name))];
  if (compiled.length) return ['INVALID', `exit ${code}, compiled outside a build step: ${compiled.slice(0, 5).join(' ')}`];
  const [state, says] = COUNTERS[counterOf(step)] ? counted(step, code, text) : exited(step, code, text);
  return [state, [`exit ${code}`, says].filter(Boolean).join(', ')];
}
