import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const TARGET = 'acceptance_3626_window';
const ID = { routed: '#3626.7649bf51', counted: '#3626.6bd590b4', planted: '#3626.0567c9d3' };
const MINUTE = 60_000;

let built;

function buildWindowTest() {
  const ran = spawnSync('cargo', ['test', '--locked', '-p', 'deep-shell', '--test', TARGET, '--no-run', '--message-format=json-render-diagnostics'], {
    cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28, timeout: 60 * MINUTE,
  });
  if (ran.error || ran.signal) return { blocked: `cargo did not finish: ${ran.error?.message ?? ran.signal}` };
  const executable = ran.stdout.split('\n').flatMap((line) => {
    if (!line.startsWith('{')) return [];
    const message = JSON.parse(line);
    return message.reason === 'compiler-artifact' && message.target?.name === TARGET && message.executable ? [message.executable] : [];
  }).at(-1);
  if (ran.status !== 0 || !executable) {
    const errors = ran.stderr.split('\n').filter((line, at, lines) => /^error/.test(line) || (/^\s+-->/.test(line) && /^error/.test(lines[at - 1] ?? '')));
    return { blocked: `${TARGET} does not build:\n${errors.slice(0, 60).join('\n')}` };
  }
  return { executable };
}

function windowRun(run, ...flags) {
  built ??= buildWindowTest();
  if (built.blocked) assert.fail(`BLOCKED: ${built.blocked}`);
  const ran = spawnSync(built.executable, [run, ...flags], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26, timeout: 3 * MINUTE });
  if (ran.error || ran.signal) assert.fail(`INCONCLUSIVE: the ${run} window run did not finish: ${ran.error?.message ?? ran.signal}\n${ran.stdout}`);
  const said = `${ran.stdout}${ran.stderr.split('\n').filter((line) => /panicked|INCONCLUSIVE/.test(line)).join('\n')}`;
  if (ran.status === 2) assert.fail(`${said.match(/INCONCLUSIVE.*/)?.[0] ?? 'INCONCLUSIVE'}\n${said}`);
  return { status: ran.status, said };
}

function uncountedNames(said) {
  return new Set([...said.matchAll(/^FAIL uncounted ([\w, ]+):/gm)].flatMap(([, names]) => names.split(', ')));
}

function failsNaming(run, names) {
  assert.equal(run.status, 1, `the planted ledger did not fail the run:\n${run.said}`);
  const named = uncountedNames(run.said);
  assert.deepEqual(names.filter((name) => !named.has(name)), [], `the failure left uncounted submissions unnamed:\n${run.said}`);
}

test(`${ID.routed} live: a Metal window's frame, copy, present, present_again, read_back and offscreen_read submissions are each committed and completed in the ledger`, { timeout: 70 * MINUTE }, () => {
  const run = windowRun('paths');
  assert.equal(run.status, 0, run.said);
});

test(`${ID.routed} planted: under plant_main_only the live run fails naming copy, present, present_again, read_back and offscreen_read as uncounted`, { timeout: 70 * MINUTE }, () => {
  failsNaming(windowRun('paths', '--plant-main-only'), ['copy', 'present', 'present_again', 'read_back', 'offscreen_read']);
});

test(`${ID.counted} a window that draws, copies and re-presents has its frame, copy and present_again submissions all counted, then commits nothing and spends no GPU time for 150 still vsyncs`, { timeout: 70 * MINUTE }, () => {
  const run = windowRun('still');
  assert.equal(run.status, 0, run.said);
});

test(`${ID.planted} a planted main-only ledger fails the window test while it copies and re-presents, naming copy and present_again as uncounted`, { timeout: 70 * MINUTE }, () => {
  failsNaming(windowRun('still', '--plant-main-only'), ['copy', 'present_again']);
});
