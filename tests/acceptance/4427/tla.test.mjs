import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ID = '#4427.30ca2f20';
const root = fileURLToPath(new URL('../../../', import.meta.url));
const FOLDER = join(root, 'formal/tla-perf');
const NAME = 'GpuUploadAndCacheCost';
const INVARIANTS = ['NoStaleBufferUploads', 'DirtyRangeUploadOnly', 'ZeroUploadHeapAllocs', 'RetireIsOTouched'];
const JAR = process.env.TLA2TOOLS ?? '/private/tmp/tla/tla2tools.jar';
const JAVA = process.env.JAVA ?? (process.env.JAVA_HOME ? join(process.env.JAVA_HOME, 'bin', 'java') : 'java');

const PLANTED_MODEL = String.raw`---- MODULE GpuUploadAndCacheCost ----
EXTENDS Naturals
VARIABLES staleUploaded, bytesUploaded, tailHeapAllocs, cacheScanned
vars == <<staleUploaded, bytesUploaded, tailHeapAllocs, cacheScanned>>
Init == staleUploaded = 0 /\ bytesUploaded = 0 /\ tailHeapAllocs = 0 /\ cacheScanned = 0
Queue3RevsSameBuffer_Flush == staleUploaded' = 2 /\ bytesUploaded' = 1920000 /\ tailHeapAllocs' = 1 /\ UNCHANGED cacheScanned
CommitPatch_CacheRetire == cacheScanned' = 10000 /\ UNCHANGED <<staleUploaded, bytesUploaded, tailHeapAllocs>>
Next == Queue3RevsSameBuffer_Flush \/ CommitPatch_CacheRetire
Spec == Init /\ [][Next]_vars
NoStaleBufferUploads == staleUploaded = 0
DirtyRangeUploadOnly == bytesUploaded <= 256
ZeroUploadHeapAllocs == tailHeapAllocs = 0
RetireIsOTouched == cacheScanned <= 16
====
`;
const PLANTED_CFG = `SPECIFICATION Spec\nINVARIANTS\n${INVARIANTS.join('\n')}\n`;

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

function cfgProblem(folder, where = 'formal/tla-perf') {
  const model = join(folder, `${NAME}.tla`), cfg = join(folder, `${NAME}.cfg`);
  if (!existsSync(model) || !existsSync(cfg)) return `${NAME}.tla and ${NAME}.cfg are not both in ${where}`;
  const listed = cfgInvariants(readFileSync(cfg, 'utf8'));
  const missing = INVARIANTS.filter((name) => !listed.includes(name));
  if (missing.length) return `${NAME}.cfg doesn't list as INVARIANT ${missing.join(', ')}; it lists ${listed.join(', ') || 'none'}`;
  const text = readFileSync(model, 'utf8');
  const undefinedNames = INVARIANTS.filter((name) => !new RegExp(`^\\s*${name}\\s*(?:\\([^)]*\\))?\\s*==`, 'm').test(text));
  if (undefinedNames.length) return `${NAME}.tla doesn't define ${undefinedNames.join(', ')}`;
  return null;
}

function tlcReady() {
  if (!existsSync(JAR)) return `no tla2tools.jar at ${JAR} (set TLA2TOOLS)`;
  const run = spawnSync(JAVA, ['-version'], { encoding: 'utf8', timeout: 60_000 });
  return run.status === 0 ? null : `no Java runs as ${JAVA} (set JAVA or JAVA_HOME): ${said(run)}`;
}

function tlcProblem(folder) {
  const states = mkdtempSync(join(tmpdir(), 'deep-4427-tlc-'));
  const run = spawnSync(JAVA, ['-XX:+UseParallelGC', '-cp', JAR, 'tlc2.TLC', '-workers', '1', '-deadlock', '-metadir', states, '-config', `${NAME}.cfg`, `${NAME}.tla`], {
    cwd: folder, encoding: 'utf8', timeout: 600_000, maxBuffer: 64 * 1024 * 1024,
  });
  rmSync(states, { recursive: true, force: true });
  const out = `${run.stdout ?? ''}${run.stderr ?? ''}`;
  if (/is violated/.test(out)) return `TLC reports a violated invariant:\n${said(run)}`;
  if (!/No error has been found/.test(out) || run.status !== 0) return `TLC didn't end on "No error has been found" with exit 0:\n${said(run)}`;
  return null;
}

function blockedUnlessReady() {
  const missing = tlcReady();
  if (missing) assert.fail(`BLOCKED: ${ID}: ${missing}; this is not a pass`);
}

function plantedFolder(cfg) {
  const folder = mkdtempSync(join(tmpdir(), 'deep-4427-planted-'));
  writeFileSync(join(folder, `${NAME}.tla`), PLANTED_MODEL);
  writeFileSync(join(folder, `${NAME}.cfg`), cfg);
  return folder;
}

test(`${ID} the model's cfg checks NoStaleBufferUploads, DirtyRangeUploadOnly, ZeroUploadHeapAllocs and RetireIsOTouched`, () => {
  assert.equal(cfgProblem(FOLDER), null, `${ID}: formal/tla-perf/${NAME}.cfg checks all four invariants`);
});

test(`${ID} TLC checks GpuUploadAndCacheCost.tla with its cfg and finds no error`, () => {
  assert.equal(cfgProblem(FOLDER), null, `${ID}: formal/tla-perf/${NAME}.cfg checks all four invariants`);
  blockedUnlessReady();
  assert.equal(tlcProblem(FOLDER), null, `${ID}: TLC finds no violation in formal/tla-perf/${NAME}.tla`);
});

test(`${ID} planted model of the base's uploads and retire fails the TLC check`, (t) => {
  blockedUnlessReady();
  const folder = plantedFolder(PLANTED_CFG);
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  assert.equal(cfgProblem(folder, 'the planted folder'), null, `${ID}: the planted cfg lists all four invariants`);
  assert.match(tlcProblem(folder) ?? 'passed', /is violated/, `${ID}: the planted model, staleUploaded 2, 1,920,000 B, 1 tail alloc and 10,000 entries scanned, fails TLC`);
});

test(`${ID} planted cfg that leaves RetireIsOTouched unchecked fails the cfg check`, (t) => {
  const folder = plantedFolder(`SPECIFICATION Spec\nINVARIANTS\n${INVARIANTS.slice(0, 3).join('\n')}\n`);
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  assert.match(cfgProblem(folder, 'the planted folder') ?? 'passed', /RetireIsOTouched/, `${ID}: a cfg missing RetireIsOTouched fails the cfg check`);
});
