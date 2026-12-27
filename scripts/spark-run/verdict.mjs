import { join, relative } from 'node:path';
import { counterOf, pathsOf } from './plan.mjs';

const ORDER = ['PASS', 'RED', 'INCONCLUSIVE', 'BLOCKED', 'INVALID', 'FAIL'];
export const worst = (states) => states.reduce((found, state) => (ORDER.indexOf(state) > ORDER.indexOf(found) ? state : found), 'PASS');
export const plain = (text) => text.replace(/\x1b\[[0-9;]*[A-Za-z]/g, '').replace(/\r/g, '');

const LOAD_ERROR = /Failed to load|failed to load config|Cannot find (module|package)|SyntaxError|ERR_MODULE_NOT_FOUND|Failed to resolve entry/;
const SCRIPT_LOAD_ERROR = /ERR_MODULE_NOT_FOUND|MODULE_NOT_FOUND|^SyntaxError.*/m;
const ENVIRONMENT = /could not execute process|--offline was specified|in the offline mode|ENOSPC|No space left on device|ETIMEDOUT|ECONNRESET|EAI_AGAIN|Could not resolve host|failed to (download|get successful HTTP response)/;
const STATE_LINE = /^(PASS|FAIL|BLOCKED|INVALID|INCONCLUSIVE)\b.*$/gm;
const brief = (line) => line.trim().replace(/\s+/g, ' ').slice(0, 180);

const EVENTS = join(import.meta.dirname, 'events.mjs');
export function reporting(step, report) {
  const [program, ...args] = step.run, counter = counterOf(step);
  if (counter === 'vitest') return [...step.run, '--reporter=json', `--outputFile.json=${report}`];
  if (counter !== 'node') return step.run;
  return [program, '--test-reporter=spec', '--test-reporter-destination=stdout', `--test-reporter=${EVENTS}`, `--test-reporter-destination=${report}`, ...args.filter((arg) => arg !== '--test-reporter=spec')];
}

function tally(tests, lost) {
  const [passed, failed, left] = ['passed', 'failed', 'left'].map((state) => tests.filter((one) => one.state === state));
  return { passed: passed.length, failed: failed.length, unrun: left.length, names: failed.map(({ name }) => name), asserted: failed.flatMap(({ asserted }) => asserted ?? []), lost: lost.join(', '), says: `${passed.length} passed, ${failed.length} failed, ${left.length} skipped or todo` };
}
function nodeCount({ report, tree }) {
  const all = report.split('\n').filter(Boolean).map((line) => JSON.parse(line)), outside = all.filter(({ whole, suite, failed, within, left }) => (whole || suite) && failed && !within && !left);
  const empty = all.filter(({ whole, failed }) => whole && !failed), tests = all.filter(({ whole, suite, left }) => !whole && (!suite || left));
  const lost = [...outside.map(({ name, file, whole }) => `${whole ? '' : `${name} in `}${relative(tree, file)} failed outside its tests`), ...empty.map(({ name }) => `${name} holds no test`)];
  return tally(tests.map(({ name, left, failed, asserted }) => ({ name, asserted, state: left ? 'left' : failed ? 'failed' : 'passed' })), lost);
}
function vitestCount({ report, tree, text, step }) {
  const files = JSON.parse(report).testResults.map((file) => ({ ...file, path: relative(tree, file.name) }));
  const tests = files.flatMap(({ assertionResults }) => assertionResults).map(({ fullName, status, failureMessages }) => ({
    name: fullName, state: { passed: 'passed', failed: 'failed' }[status] ?? 'left', asserted: failureMessages.map((message) => message.split(/\n\s+at /)[0]).filter((message) => /^AssertionError|^Error: Snapshot .* mismatched/.test(message)),
  }));
  const absent = pathsOf(step).slice(1).filter((places) => !files.some(({ path }) => places.some((place) => path === place || (place.endsWith('/') && path.startsWith(place)))));
  const outside = [/Failed Suites \d+/, /^ *Errors +\d+ error/m].flatMap((pattern) => text.match(pattern)?.[0].trim() ?? []);
  return tally(tests, [...files.filter(({ message }) => message).map(({ path }) => `${path} failed outside its tests`), ...outside, ...absent.map(([path]) => `no test of ${path} ran`)]);
}
function cargoCount({ text }) {
  const lines = [...text.matchAll(/^test result: \w+\. (\d+) passed; (\d+) failed; (\d+) ignored; \d+ measured; (\d+) filtered out/gm)];
  if (!lines.length) return null;
  const [passed, failed, ignored, filtered] = [1, 2, 3, 4].map((at) => lines.reduce((sum, line) => sum + Number(line[at]), 0));
  const printed = text.split(/^---- .+ stdout ----$/m).slice(1).map((one) => one.split(/^failures:$/m)[0]);
  const asserted = printed.flatMap((one) => one.split(/^thread .* panicked at .*$/m).slice(1)).map((message) => message.split(/^note: /m)[0]);
  const silent = [...text.matchAll(/^ +(?:Running .+\(.+\)|Doc-tests .+)$/gm)].length - lines.length;
  return {
    passed, failed, unrun: ignored, asserted, names: [...new Set([...text.matchAll(/^test (.+?) \.\.\. FAILED$/gm)].map(([, name]) => name))],
    lost: failed && silent > 0 ? `${silent} test binaries gave no result` : '', says: `${passed} passed, ${failed} failed, ${ignored} ignored${filtered ? `, ${filtered} filtered out` : ''}`,
  };
}
const COUNTERS = { vitest: vitestCount, node: nodeCount, cargo: cargoCount };
const namesOf = ({ names }) => (names.length ? `: ${names.slice(0, 6).map(brief).join(' | ')}${names.length > 6 ? ` | and ${names.length - 6} more in the log` : ''}` : '');

function counted(step, code, seen) {
  let tests = null, unread = '';
  try {
    tests = COUNTERS[counterOf(step)]({ ...seen, step });
  } catch (error) {
    unread = `; its report could not be read: ${error.message}`;
  }
  const { text } = seen, load = (text.match(LOAD_ERROR) ?? text.match(ENVIRONMENT))?.[0], lost = tests?.lost ? `; ${tests.lost}` : '';
  if (!tests || tests.passed + tests.failed === 0) return load ? ['BLOCKED', `no test ran: ${load}`] : ['INCONCLUSIVE', `no test ran${lost}${unread}`];
  if (step.fails !== undefined) {
    if (tests.lost || load) return ['INCONCLUSIVE', `UNEXPECTED: ${tests.says}, beside ${tests.lost || load}`];
    if (code === 0 || !tests.failed) return ['FAIL', `UNEXPECTED: it passes where it was to fail; ${tests.says}`];
    if (![1, 101].includes(code) || !tests.asserted.some((message) => message.includes(step.fails))) return ['FAIL', `UNEXPECTED: not the failure the plan names; ${tests.says}${namesOf(tests)}`];
    return ['RED', `fails as the plan expects; ${tests.says}`];
  }
  const shown = `${tests.says}${namesOf(tests)}${lost}`;
  if (tests.failed && load) return ['INCONCLUSIVE', `failures beside ${load}; ${shown}`];
  if (tests.failed) return tests.asserted.length ? ['FAIL', shown] : ['INCONCLUSIVE', `failures with no assertion among them; ${shown}`];
  if (code !== 0) return load ? ['BLOCKED', `${load}; ${shown}`] : ['INCONCLUSIVE', `no test failed, yet it exited ${code}; ${shown}`];
  if (tests.unrun || tests.lost) return ['INCONCLUSIVE', `not every test ran; ${shown}`];
  return ['PASS', tests.says];
}

function exited(step, code, text) {
  const lines = [...text.matchAll(STATE_LINE)], bad = lines.filter(([, state]) => state !== 'PASS'), passed = lines.length - bad.length;
  const tally = lines.length ? `${passed} PASS lines, ${bad.length} not` : '';
  const shown = bad.slice(0, 3).map(([line]) => brief(line)).join(' | ');
  const says = [tally, shown].filter(Boolean).join(': ');
  if (code === 0) {
    if (counterOf(step) === 'proof' && !passed) return ['INCONCLUSIVE', 'it printed no PASS line'];
    return [worst(bad.map(([, state]) => state)), says];
  }
  if (bad.length) return [worst(bad.map(([, state]) => state)), says];
  const outside = (text.match(ENVIRONMENT) ?? text.match(SCRIPT_LOAD_ERROR))?.[0];
  if (outside) return ['BLOCKED', `it could not do its work: ${brief(outside)}`];
  const thrown = step.run[0] === 'node' && text.match(/^(?:\w*Error|\w+ \[\w+\])\b.*(?=\n(?:.*\n){0,12}? +at )/m)?.[0];
  if (thrown) return ['BLOCKED', `it threw: ${brief(thrown)}`];
  const errors = text.split('\n').filter((line) => /^error|: error |^npm (ERR!|error)|^Diff in /.test(line));
  if (!errors.length) return ['INCONCLUSIVE', [tally, 'it says no reason'].filter(Boolean).join(': ')];
  return ['FAIL', [tally, `${errors.length} error lines`, ...errors.slice(0, 2).map(brief)].filter(Boolean).join(': ')];
}

export function judge(step, record, output, { report, tree } = {}) {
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
  if (record.signalled || signal || code === undefined) return ['INCONCLUSIVE', `ended by ${record.signalled ?? signal ?? 'a kill'}, not by its bound`];
  if (record.outer !== code) return ['INCONCLUSIVE', `it recorded exit ${code} and ended with ${record.outer}`];
  if ([124, 137, 143].includes(code)) return ['INCONCLUSIVE', `exit ${code}: a time limit or a signal inside it`];
  if ([126, 127].includes(code)) return ['BLOCKED', `exit ${code}: a command inside it could not be run`];
  const compiled = step.kind === 'build' || counterOf(step) === 'proof' ? [] : [...new Set([...text.matchAll(/^ *Compiling ([\w-]+)/gm)].map(([, name]) => name))];
  if (compiled.length) return ['INVALID', `exit ${code}, compiled outside a build step: ${compiled.slice(0, 5).join(' ')}`];
  const [state, says] = COUNTERS[counterOf(step)] ? counted(step, code, { text, report, tree }) : exited(step, code, text);
  return [state, [`exit ${code}`, says].filter(Boolean).join(', ')];
}
