import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

const lanesUrl = new URL('../scripts/lanes.mjs', import.meta.url).href;

function summaryOf(t, printed) {
  const cwd = mkdtempSync(join(tmpdir(), 'deep-lane-summary-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const body = `${printed.map((line) => `console.log(${JSON.stringify(line)});`).join(' ')} process.exitCode = 1;`;
  const lanes = [{ name: 'probe', fix: 'Repair probe.', commands: [[process.execPath, '-e', body]] }];
  const code = `import { runLanes } from ${JSON.stringify(lanesUrl)}; process.exitCode = runLanes(${JSON.stringify(lanes)}, { cwd: process.cwd() });`;
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', code], { cwd, encoding: 'utf8' });
  const line = result.stdout.split('\n').find((text) => /^(?:PASS|FAIL|INVALID|BLOCKED|INCONCLUSIVE) probe\b/.test(text));
  assert.ok(line, `no summary line for probe\n${result.stdout}\n${result.stderr}`);
  return line;
}

test('a milder check line printed before a FAIL check line leaves the lane FAIL', (t) => {
  assert.equal(summaryOf(t, ['INCONCLUSIVE timing: one reading only', 'FAIL rules: notes/a.md holds a key']), 'FAIL probe: rules: notes/a.md holds a key');
});

test('a milder check line printed before an uncaught crash leaves the lane FAIL', (t) => {
  assert.equal(summaryOf(t, ['BLOCKED deps: cargo metadata could not run (spawn cargo ENOENT)', "TypeError: Cannot read properties of undefined (reading 'name')", '    at main (file:///scripts/check.mjs:3:9)']), "FAIL probe: TypeError: Cannot read properties of undefined (reading 'name')");
});

test('an unreadable file as the only problem reads BLOCKED with the check line, past a size NOTE that quotes git', (t) => {
  assert.equal(summaryOf(t, ['BLOCKED secrets: notes/locked.md cannot be read (EACCES)', 'PASS workflows: .github/workflows/ has no entries', 'NOTE size: not measured: git diff exited 128: error: open("notes/locked.md"): Permission denied']), 'BLOCKED probe: secrets: notes/locked.md cannot be read (EACCES)');
});

test("a size NOTE quoting git's error: is no crash, so the check line's milder state stands", (t) => {
  assert.equal(summaryOf(t, ['NOTE size: not measured: git diff exited 128: error: open("notes/locked.md"): Permission denied', 'INCONCLUSIVE perf: the merge base was not measured']), 'INCONCLUSIVE probe: perf: the merge base was not measured');
});

test('a FAIL check line or a crash beside any milder line, in either order, reads FAIL', (t) => {
  const milder = ['INVALID rules: nothing was read', 'BLOCKED secrets: notes/locked.md cannot be read (EACCES)', 'INCONCLUSIVE timing: one reading only', 'NOTE size: not measured: git diff exited 128: error: open("notes/locked.md"): Permission denied'];
  const fail = 'FAIL workflows: .github/workflows/ci.yml';
  const crash = ["TypeError: Cannot read properties of undefined (reading 'name')", '    at main (file:///scripts/check.mjs:3:9)'];
  const cases = milder.flatMap((line) => [[fail, line], [line, fail], [...crash, line], [line, ...crash]]);
  cases.push(['BLOCKED deps: cargo metadata could not run', 'INCONCLUSIVE perf: the merge base was not measured', fail], [milder[3], 'BLOCKED deps: cargo metadata could not run', ...crash]);
  const milderReads = cases.map((printed) => [printed, summaryOf(t, printed)]).filter(([, line]) => !line.startsWith('FAIL probe: '));
  assert.deepEqual(milderReads, []);
});
