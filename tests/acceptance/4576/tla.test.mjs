import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ID = '#4576.abe6c124';
const FOLDER = fileURLToPath(new URL('../../../formal/tla-perf/', import.meta.url));
const NAME = 'GpuPipelineAndPacing';
const INVARIANTS = ['NoSyncGpuDrainInLiveFrame', 'ZeroBusySpinSlotWait', 'ZeroStillViewGpuBurn'];
const PLANTED = [
  ['sync-drain', 'NoSyncGpuDrainInLiveFrame'],
  ['sleep-poll', 'ZeroBusySpinSlotWait'],
  ['still-repaint', 'ZeroStillViewGpuBurn'],
];
const JAR = process.env.TLA2TOOLS ?? '/private/tmp/tla/tla2tools.jar';
const JAVA = process.env.JAVA ?? (process.env.JAVA_HOME ? join(process.env.JAVA_HOME, 'bin', 'java') : 'java');

const said = (run) => `exit ${run.status}${run.signal ? ` (${run.signal})` : ''}${run.error ? ` ${run.error.message}` : ''}\n${run.stdout ?? ''}${run.stderr ?? ''}`.slice(-4000);

function cfgInvariants(text) {
  const code = text.replace(/\\\*.*$/gm, '').replace(/\(\*[\s\S]*?\*\)/g, '');
  const keyword = /^\s*(INVARIANTS?|PROPERTY|PROPERTIES|SPECIFICATION|INIT|NEXT|CONSTANTS?|SYMMETRY|VIEW|CHECK_DEADLOCK|ALIAS|POSTCONDITION|ACTION_CONSTRAINTS?|CONSTRAINTS?)\b(.*)$/;
  const names = [];
  let listing = false;
  for (const line of code.split('\n')) {
    const head = keyword.exec(line);
    if (head) listing = /^INVARIANTS?$/.test(head[1]);
    const words = head ? (listing ? head[2] : '') : (listing ? line : '');
    names.push(...words.split(/\s+/).filter(Boolean));
  }
  return names;
}

function cfgProblem(cfgName, wanted) {
  const model = join(FOLDER, `${NAME}.tla`), cfg = join(FOLDER, cfgName);
  if (!existsSync(model)) return `formal/tla-perf/${NAME}.tla doesn't exist`;
  if (!existsSync(cfg)) return `formal/tla-perf/${cfgName} doesn't exist`;
  const listed = cfgInvariants(readFileSync(cfg, 'utf8'));
  const missing = wanted.filter((name) => !listed.includes(name));
  if (missing.length) return `${cfgName} doesn't list as INVARIANT ${missing.join(', ')}; it lists ${listed.join(', ') || 'none'}`;
  const text = readFileSync(model, 'utf8');
  const undefinedNames = wanted.filter((name) => !new RegExp(`^\\s*${name}\\s*(?:\\([^)]*\\))?\\s*==`, 'm').test(text));
  if (undefinedNames.length) return `${NAME}.tla doesn't define ${undefinedNames.join(', ')}`;
  return null;
}

function tlcReady() {
  if (!existsSync(JAR)) return `no tla2tools.jar at ${JAR} (set TLA2TOOLS)`;
  const run = spawnSync(JAVA, ['-version'], { encoding: 'utf8', timeout: 60_000 });
  return run.status === 0 ? null : `no Java runs as ${JAVA} (set JAVA or JAVA_HOME): ${said(run)}`;
}

function blockedUnlessReady() {
  const missing = tlcReady();
  if (missing) assert.fail(`BLOCKED: ${ID}: ${missing}; this is not a pass`);
}

function tlc(cfgName) {
  const states = mkdtempSync(join(tmpdir(), 'deep-4576-tlc-'));
  const run = spawnSync(JAVA, ['-XX:+UseParallelGC', '-cp', JAR, 'tlc2.TLC', '-workers', '1', '-deadlock', '-metadir', states, '-config', cfgName, `${NAME}.tla`], {
    cwd: FOLDER, encoding: 'utf8', timeout: 600_000, maxBuffer: 64 * 1024 * 1024,
  });
  rmSync(states, { recursive: true, force: true });
  return { run, out: `${run.stdout ?? ''}${run.stderr ?? ''}` };
}

test(`${ID} TLC checks GpuPipelineAndPacing.tla with its cfg and finds 0 violations of NoSyncGpuDrainInLiveFrame, ZeroBusySpinSlotWait and ZeroStillViewGpuBurn`, () => {
  assert.equal(cfgProblem(`${NAME}.cfg`, INVARIANTS), null, `${ID}: formal/tla-perf/${NAME}.cfg checks all three invariants the model defines`);
  blockedUnlessReady();
  const { run, out } = tlc(`${NAME}.cfg`);
  assert.doesNotMatch(out, /is violated/, `${ID}: TLC reports a violated invariant:\n${said(run)}`);
  assert.match(out, /Model checking completed\. No error has been found\./, `${ID}: TLC ends on "No error has been found":\n${said(run)}`);
  assert.equal(run.status, 0, `${ID}: TLC exits 0:\n${said(run)}`);
});

for (const [plant, invariant] of PLANTED) {
  test(`${ID} planted GpuPipelineAndPacing.${plant}.cfg violates ${invariant}`, () => {
    const cfgName = `${NAME}.${plant}.cfg`;
    assert.equal(cfgProblem(cfgName, [invariant]), null, `${ID}: formal/tla-perf/${cfgName} checks ${invariant}`);
    blockedUnlessReady();
    const { run, out } = tlc(cfgName);
    assert.match(out, new RegExp(`Invariant ${invariant} is violated`), `${ID}: TLC finds ${invariant} violated under ${cfgName}:\n${said(run)}`);
  });
}
