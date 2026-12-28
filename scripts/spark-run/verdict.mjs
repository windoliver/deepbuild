import { join } from 'node:path';
import { statedIn } from './events.mjs';
import { counterOf, pathsOf } from './plan.mjs';

const ORDER = ['PASS', 'RED', 'INCONCLUSIVE', 'BLOCKED', 'INVALID', 'FAIL'];
export const worst = (states) => states.reduce((found, state) => (ORDER.indexOf(state) > ORDER.indexOf(found) ? state : found), 'PASS');
const plain = (text) => text.replace(/\x1b\[[0-9;]*[A-Za-z]/g, '').replace(/\r/g, '');

const LOAD_ERROR = /Failed to load|failed to load config|Cannot find (module|package)|SyntaxError|ERR_MODULE_NOT_FOUND|Failed to resolve entry/;
const SCRIPT_LOAD_ERROR = /ERR_MODULE_NOT_FOUND|MODULE_NOT_FOUND|^SyntaxError.*/m;
const ENVIRONMENT = /could not execute process|--offline was specified|in the offline mode|ENOSPC|No space left on device|ETIMEDOUT|ECONNRESET|EAI_AGAIN|Could not resolve host|failed to (download|get successful HTTP response)|npm (error|ERR!) code (ENOTFOUND|ECONNREFUSED)/;
const STATE_LINE = /^(PASS|FAIL|BLOCKED|INVALID|INCONCLUSIVE)\b.*$/gm;
const brief = (line) => {
  const said = line.trim().replace(/\s+/g, ' ');
  return said.length > 180 ? said.slice(0, 181).replace(/\S*$/, '').trimEnd() : said;
};

const REPORTER = { node: join(import.meta.dirname, 'events.mjs'), vitest: join(import.meta.dirname, 'vitest-events.mjs') };
export function reporting(step, report) {
  const [program, ...args] = step.run, counter = counterOf(step);
  if (counter === 'vitest') return [...step.run, `--reporter=${REPORTER.vitest}`, `--outputFile=${report}`];
  if (counter !== 'node') return step.run;
  return [program, '--test-reporter=spec', '--test-reporter-destination=stdout', `--test-reporter=${REPORTER.node}`, `--test-reporter-destination=${report}`, ...args.filter((arg) => arg !== '--test-reporter=spec')];
}

function reported({ report, step }) {
  const { tests, lost, files } = JSON.parse(report), [passed, failed, left] = ['passed', 'failed', 'left'].map((state) => tests.filter((one) => one.state === state));
  const absent = files ? pathsOf(step).slice(1).filter((places) => !files.some((file) => places.some((place) => file === place || (place.endsWith('/') && file.startsWith(place))))) : [];
  return {
    passed: passed.length, failed: failed.length, unrun: left.length, names: failed.map(({ name }) => name), asserted: failed.flatMap(({ asserted }) => asserted ?? []), stated: failed.flatMap(({ stated }) => stated ?? []), threw: failed.flatMap(({ threw }) => threw ?? []).join('\n'),
    lost: [...lost, ...absent.map(([path]) => `no test of ${path} ran`)].join(', '), says: `${passed.length} passed, ${failed.length} failed, ${left.length} skipped or todo`,
  };
}
const linesOf = (text, pattern) => text.match(pattern) ?? [], resultsOf = (text) => linesOf(text, /^test result: .*$/gm);
const countOf = (line, what) => Number(line.match(new RegExp(`(\\d+) ${what}`))?.[1] ?? 0);
function panicsIn(text) {
  const parts = text.split(/^thread '(.+)'(?: \(\d+\))? panicked at .*$/m).slice(1);
  return parts.flatMap((thread, at) => {
    if (at % 2) return [];
    const [message, ...after] = parts[at + 1].split(/^note: /m);
    return [{ thread, message, returned: /^Error: /m.test(after.length ? after.join('\n') : message) }];
  });
}
function ownPanic({ name, block }) {
  const all = panicsIn(block), last = all.findLast(({ thread }) => thread === name) ?? all.at(-1);
  return all.slice(all.indexOf(last)).some(({ returned }) => returned) || !last || /note: test did not panic as expected.*\s*$/.test(block) ? [] : [last.message];
}
function cargoCount({ text, step }) {
  const [before, ...parts] = text.split(/^ +(Running .+\(.+\)|Doc-tests .+)$/m), targets = parts.filter((_, at) => at % 2 === 0), printed = parts.filter((_, at) => at % 2);
  const binaries = [...resultsOf(before).length ? [before] : [], ...printed], lines = binaries.flatMap(resultsOf);
  if (!lines.length) return null;
  const [passed, failed, ignored, filtered] = ['passed', 'failed', 'ignored', 'filtered out'].map((what) => lines.reduce((sum, line) => sum + countOf(line, what), 0));
  const uncounted = binaries.filter((part) => !resultsOf(part).length || linesOf(part, /^running \d+ tests?$/gm).length > resultsOf(part).length || resultsOf(part).some((line) => !/ \d+ passed; \d+ failed/.test(line))).length;
  const absent = targets.filter((target, at) => /^Running (?!unittests )/.test(target) && resultsOf(printed[at]).length && resultsOf(printed[at]).every((line) => !/[1-9]\d* (passed|failed|ignored|filtered out)/.test(line))).map((target) => target.split(' ')[1]);
  const unheld = lines.some((line) => countOf(line, 'failed') && !/ \d+ measured; /.test(line));
  const listed = [...text.matchAll(/^failures:\n((?: {4}.+\n)+)/gm)].flatMap(([, names]) => names.trim().split(/\n */));
  const names = [...new Set([...listed, ...[...text.matchAll(/^test (.+?)(?: - should panic)? \.\.\. FAILED$/gm)].map(([, name]) => name)])];
  const blocks = text.split(/^---- (.+) stdout ----$/m), held = blocks.flatMap((name, at) => (at % 2 && names.includes(name) ? [{ name, block: blocks[at + 1].split(/^failures:$/m)[0] }] : []));
  const loose = blocks.length === 1 && step.fails === undefined, said = loose ? panicsIn(text).map(({ message }) => message) : held.flatMap(ownPanic);
  return {
    passed, failed, unrun: ignored, names, threw: loose ? text : held.map(({ block }) => block).join('\n'), stated: said.flatMap((message) => statedIn(message) ?? []), asserted: said.filter((message) => !statedIn(message)),
    lost: [uncounted && `${uncounted} of ${binaries.length} test binaries gave no count of all their tests`, unheld && 'a test binary with no harness failed, and cargo holds no output of its tests', absent.length && `${absent.join(' ')} has no test on this machine`].filter(Boolean).join(', '),
    says: `${passed} passed, ${failed} failed, ${ignored} ignored${filtered ? `, ${filtered} filtered out` : ''}`,
  };
}
const COUNTERS = { vitest: reported, node: reported, cargo: cargoCount };
const outside = (words) => (words.match(LOAD_ERROR) ?? words.match(ENVIRONMENT))?.[0];
const namesOf = ({ names }) => (names.length ? `: ${names.slice(0, 6).map(brief).join(' | ')}${names.length > 6 ? ` | and ${names.length - 6} more in the log` : ''}` : '');

function counted(step, code, seen) {
  let tests = null, unread = '';
  try {
    tests = COUNTERS[counterOf(step)]({ ...seen, step });
  } catch (error) {
    unread = `; its report could not be read: ${error.message}`;
  }
  const load = outside(seen.text), lost = tests?.lost ? `; ${tests.lost}` : '';
  if (!tests || tests.passed + tests.failed === 0) return load ? ['BLOCKED', `no test ran: ${load}`] : ['INCONCLUSIVE', `no test ran${lost}${unread}`];
  const beside = outside(tests.threw);
  if (step.fails !== undefined) {
    if (tests.lost || beside) return ['INCONCLUSIVE', `UNEXPECTED: ${tests.says}, beside ${tests.lost || beside}`];
    if (tests.stated.length) return ['INCONCLUSIVE', `UNEXPECTED: ${tests.says}, beside a failure that says it is ${worst(tests.stated)}${namesOf(tests)}`];
    if (code === 0 || !tests.failed) return ['FAIL', `UNEXPECTED: it passes where it was to fail; ${tests.says}`];
    if (![1, 101].includes(code) || !tests.asserted.some((message) => message.includes(step.fails))) return ['FAIL', `UNEXPECTED: not the failure the plan names; ${tests.says}${namesOf(tests)}`];
    return ['RED', `fails as the plan expects; ${tests.says}${tests.failed > 1 ? namesOf(tests) : ''}`];
  }
  const shown = `${tests.says}${namesOf(tests)}${lost}`;
  if (tests.failed && tests.stated.length >= tests.failed && !tests.asserted.length) return [worst(tests.stated), `each failure says so itself; ${shown}`];
  if (tests.failed && beside) return ['INCONCLUSIVE', `failures beside ${beside}; ${shown}`];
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
    if (step.run.includes('--if-present') && !/^> \S+@\S+ \S+$/m.test(text)) return ['INCONCLUSIVE', 'no package has that script, so npm ran nothing'];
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

export function judge(step, record, output, report = '') {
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
  const [state, says] = step.kind === 'test' && step.fails === undefined && code === 0 ? ['PASS', 'it exited 0'] : COUNTERS[counterOf(step)] ? counted(step, code, { text, report }) : exited(step, code, text);
  return [state, [`exit ${code}`, says].filter(Boolean).join(', ')];
}
