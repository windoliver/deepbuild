import { collected, counterOf } from './plan.mjs';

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

function vitestCount(text, step) {
  const line = lastOf(text, /^ *Tests +(.+)$/gm)?.[1];
  if (!line) return null;
  const shown = text.split('\n').filter((one) => /^ *[\u2713\u2717\u00d7\u2193] /.test(one)).join('\n').toLowerCase();
  const absent = collected(step).filter((spelled) => !spelled.some((path) => shown.includes(path.toLowerCase()))).map(([path]) => path);
  const lost = [/Failed Suites \d+/, /^ *Errors +\d+ error/m].map((pattern) => text.match(pattern)?.[0].trim()).filter(Boolean).join(', ');
  return { passed: count(line, 'passed'), failed: count(line, 'failed'), unrun: count(line, 'skipped') + count(line, 'todo') + (/^ *↓/m.test(text) ? 1 : 0), says: `Tests ${brief(line)}`, lost: lost || (absent.length ? `no test of ${absent.join(' ')}` : '') };
}
function nodeCount(text) {
  const read = (word) => Number(lastOf(text, new RegExp(`^(?:\\u2139|#) ${word} (\\d+)$`, 'gm'))?.[1] ?? NaN);
  const empty = [...text.matchAll(/^\u2714 \S+\.[mc]?[jt]s \([\d.]+ms\)$/gm)].length;
  const marked = [...text.matchAll(/^ *(?:\ufe63 .*|\S+ .* \([\d.]+ms\) # (?!EXPECTED FAILURE$).*)$/gm)].length;
  const lost = [...new Set([...text.matchAll(/^\u2716 (.+\.[mc]?[jt]s) \([\d.]+ms\)$/gm)].map(([, file]) => file))];
  const passed = read('pass') - empty, failed = read('fail'), unrun = Math.max(read('skipped') + read('todo') + read('cancelled'), marked);
  return [passed, failed, unrun].some(Number.isNaN) ? null : { passed, failed, lost: lost.length && `${lost.join(' ')} failed outside its tests`, unrun: unrun + empty, says: `${passed} passed, ${failed} failed, ${unrun} skipped, todo or cancelled${empty ? `, ${empty} files with no test` : ''}` };
}
function cargoCount(text) {
  const lines = [...text.matchAll(/^test result: \w+\. (\d+) passed; (\d+) failed; (\d+) ignored; \d+ measured; (\d+) filtered out/gm)];
  if (!lines.length) return null;
  const [passed, failed, ignored, filtered] = [1, 2, 3, 4].map((at) => lines.reduce((sum, line) => sum + Number(line[at]), 0));
  const silent = [...text.matchAll(/^ +(?:Running .+\(.+\)|Doc-tests .+)$/gm)].length - lines.length;
  return { passed, failed, lost: failed && silent > 0 && `${silent} test binaries gave no result`, unrun: ignored, says: `${passed} passed, ${failed} failed${ignored ? `, ${ignored} ignored and not run` : ''}${filtered ? `, ${filtered} filtered out` : ''}` };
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

function counted(step, code, text) {
  const tests = COUNTERS[counterOf(step)](text, step);
  const load = (text.match(LOAD_ERROR) ?? text.match(ENVIRONMENT))?.[0];
  if (!tests || tests.passed + tests.failed === 0) return load ? ['BLOCKED', `no test ran: ${load}`] : ['INCONCLUSIVE', 'no test ran'];
  if (step.fails !== undefined) {
    if (load || tests.lost) return ['INCONCLUSIVE', `UNEXPECTED: ${tests.says}, beside ${load ?? tests.lost}`];
    if (code === 0 || !tests.failed) return ['FAIL', `UNEXPECTED: it passes where it was to fail; ${tests.says}`];
    if (![1, 101].includes(code) || !asserts(text, step.fails)) return ['FAIL', `UNEXPECTED: not the failure the plan names; ${tests.says}`];
    return ['RED', `fails as the plan expects; ${tests.says}`];
  }
  const shown = `${tests.says}${failedNames(step, text)}`;
  if (tests.failed && load) return ['INCONCLUSIVE', `failures beside ${load}; ${shown}`];
  if (tests.failed) return ASSERTION.test(text) ? ['FAIL', shown] : ['INCONCLUSIVE', `failures with no assertion in the output; ${shown}`];
  if (code !== 0) return load ? ['BLOCKED', `${load}; ${tests.says}`] : ['INCONCLUSIVE', `no test failed, yet it exited ${code}; ${tests.says}`];
  if (tests.unrun || tests.lost) return ['INCONCLUSIVE', `not every test ran${tests.lost ? `, ${tests.lost}` : ''}; ${tests.says}`];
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
  if (record.signalled || signal || code === undefined) return ['INCONCLUSIVE', `ended by ${record.signalled ?? signal ?? 'a kill'}, not by its bound`];
  if (record.outer !== code) return ['INCONCLUSIVE', `it recorded exit ${code} and ended with ${record.outer}`];
  if ([124, 137, 143].includes(code)) return ['INCONCLUSIVE', `exit ${code}: a time limit or a signal inside it`];
  if ([126, 127].includes(code)) return ['BLOCKED', `exit ${code}: a command inside it could not be run`];
  const compiled = step.kind === 'build' || counterOf(step) === 'proof' ? [] : [...new Set([...text.matchAll(/^ *Compiling ([\w-]+)/gm)].map(([, name]) => name))];
  if (compiled.length) return ['INVALID', `exit ${code}, compiled outside a build step: ${compiled.slice(0, 5).join(' ')}`];
  const [state, says] = COUNTERS[counterOf(step)] ? counted(step, code, text) : exited(step, code, text);
  return [state, [`exit ${code}`, says].filter(Boolean).join(', ')];
}
