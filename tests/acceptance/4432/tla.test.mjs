import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ID = '#4432.5b05bddc';
const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const FOLDER = join(REPO, 'formal', 'tla-perf');
const NAME = 'GraphAndMotionEvalCost';
const BOUNDS = { LinearMotionEval: /<=\s*N\b/, IncrementalGraphLayout: /<=\s*500\b/, PanReusesZoomBucket: /(?<![<>])=\s*0\b/ };
const INVARIANTS = Object.keys(BOUNDS);
const TLC_JAR = '/private/tmp/tla/tla2tools.jar';
const TLC_JRE = '/private/tmp/tla/jdk-21.0.13.1+2-jre/Contents/Home/bin/java';

const BASE_LEDGER_MODEL = String.raw`---- MODULE GraphAndMotionEvalCost ----
EXTENDS Naturals
N == 10000
VARIABLES motionItemsEvaluated, graphNodesMoved, labelBucketsRun
vars == <<motionItemsEvaluated, graphNodesMoved, labelBucketsRun>>
Init == motionItemsEvaluated = 0 /\ graphNodesMoved = 0 /\ labelBucketsRun = 0
MotionFrame == motionItemsEvaluated' = N /\ UNCHANGED <<graphNodesMoved, labelBucketsRun>>
Edit1NodeIn10kGraph_FullRelayout == graphNodesMoved' = 10000 /\ UNCHANGED <<motionItemsEvaluated, labelBucketsRun>>
PanSameZoom_RechainBuckets == labelBucketsRun' = 5 /\ UNCHANGED <<motionItemsEvaluated, graphNodesMoved>>
Next == MotionFrame \/ Edit1NodeIn10kGraph_FullRelayout \/ PanSameZoom_RechainBuckets
Spec == Init /\ [][Next]_vars
LinearMotionEval == motionItemsEvaluated <= N
IncrementalGraphLayout == graphNodesMoved <= 500
PanReusesZoomBucket == labelBucketsRun = 0
====
`;
const BASE_LEDGER_CFG = `SPECIFICATION Spec\nINVARIANTS\n${INVARIANTS.join('\n')}\n`;

const said = (run) => `exit ${run.status}${run.signal ? ` (${run.signal})` : ''}${run.error ? ` ${run.error.message}` : ''}\n${run.stdout ?? ''}${run.stderr ?? ''}`.slice(-3000);

function javaRuns(java) {
  return spawnSync(java, ['-version'], { encoding: 'utf8', timeout: 60_000 }).status === 0;
}

function findTlc() {
  const jar = [process.env.TLA2TOOLS, TLC_JAR].find((path) => path && existsSync(path));
  const java = [process.env.JAVA, process.env.JAVA_HOME && join(process.env.JAVA_HOME, 'bin', 'java'), TLC_JRE, 'java'].filter(Boolean).find(javaRuns);
  if (!jar) return `no tla2tools.jar at ${TLC_JAR} (set TLA2TOOLS)`;
  if (!java) return `no Java runtime runs (set JAVA or JAVA_HOME; ${TLC_JRE} and java on PATH don't)`;
  return { jar, java };
}

function tlcOrInconclusive() {
  const tlc = findTlc();
  if (typeof tlc === 'string') assert.fail(`INCONCLUSIVE: ${ID}: TLC cannot run: ${tlc}; this is not a pass`);
  return tlc;
}

function tlc(folder, cfg, model = `${NAME}.tla`) {
  const { jar, java } = tlcOrInconclusive();
  const states = mkdtempSync(join(tmpdir(), 'deep-4432-tlc-'));
  const run = spawnSync(java, ['-XX:+UseParallelGC', '-cp', jar, 'tlc2.TLC', '-deadlock', '-workers', '1', '-metadir', states, '-config', cfg, model], {
    cwd: folder, encoding: 'utf8', timeout: 900_000, killSignal: 'SIGKILL', maxBuffer: 64 * 1024 * 1024,
  });
  rmSync(states, { recursive: true, force: true });
  return { ...run, out: `${run.stdout ?? ''}${run.stderr ?? ''}` };
}

const distinctStates = (out) => Number(/(\d[\d,]*) distinct states found/.exec(out)?.[1]?.replaceAll(',', '') ?? '0');
const violated = (out) => [...out.matchAll(/Invariant (\w+) is violated/g)].map((m) => m[1]);

function passProblem(run) {
  if (violated(run.out).length) return `TLC reports ${violated(run.out).join(', ')} violated:\n${said(run)}`;
  if (run.status !== 0 || !/No error has been found/.test(run.out)) return `TLC didn't end on "No error has been found" with exit 0:\n${said(run)}`;
  if (distinctStates(run.out) < 2) return `TLC explored ${distinctStates(run.out)} distinct state, so the model checks nothing`;
  return null;
}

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

function definition(model, name) {
  const lines = model.split('\n');
  const start = lines.findIndex((line) => new RegExp(`^\\s*${name}\\s*(?:\\([^)]*\\))?\\s*==`).test(line));
  if (start < 0) return null;
  const end = lines.findIndex((line, i) => i > start && (/^\s*$/.test(line) || /^\s*\w+\s*(?:\([^)]*\))?\s*==/.test(line) || /^={4,}/.test(line)));
  return lines.slice(start, end < 0 ? undefined : end).join('\n').replace(/^[^=]*==/, '').replace(/\\\*.*$/gm, '');
}

function modelProblem(folder) {
  const model = join(folder, `${NAME}.tla`), cfg = join(folder, `${NAME}.cfg`);
  if (!existsSync(model) || !existsSync(cfg)) return `${NAME}.tla and ${NAME}.cfg are not both in ${folder.replace(REPO, '')}`;
  const listed = cfgInvariants(readFileSync(cfg, 'utf8'));
  const unlisted = INVARIANTS.filter((name) => !listed.includes(name));
  if (unlisted.length) return `${NAME}.cfg doesn't check ${unlisted.join(', ')}; it lists ${listed.join(', ') || 'none'}`;
  const text = readFileSync(model, 'utf8');
  for (const name of INVARIANTS) {
    const body = definition(text, name);
    if (body === null) return `${NAME}.tla doesn't define ${name}`;
    if (!BOUNDS[name].test(body)) return `${NAME}.tla's ${name} doesn't hold its count to the issue's bound (${BOUNDS[name].source}): ${body.trim()}`;
  }
  return null;
}

function scratchFolder(model, cfg) {
  const folder = mkdtempSync(join(tmpdir(), 'deep-4432-planted-'));
  writeFileSync(join(folder, `${NAME}.tla`), model);
  writeFileSync(join(folder, `${NAME}.cfg`), cfg);
  return folder;
}

test(`${ID} GraphAndMotionEvalCost.tla and its cfg check LinearMotionEval <= N, IncrementalGraphLayout <= 500 and PanReusesZoomBucket == 0`, () => {
  assert.equal(modelProblem(FOLDER), null, `${ID}: formal/tla-perf/${NAME}.tla and .cfg check the issue's three invariants at its bounds`);
});

test(`${ID} TLC checks GraphAndMotionEvalCost.tla with its cfg and finds 0 violations over more than one state`, () => {
  assert.equal(modelProblem(FOLDER), null, `${ID}: formal/tla-perf/${NAME}.tla and .cfg check the issue's three invariants at its bounds`);
  assert.equal(passProblem(tlc(FOLDER, `${NAME}.cfg`)), null, `${ID}: TLC finds no violation in formal/tla-perf/${NAME}.tla`);
});

test(`${ID} each of the three invariants is violated by a planted wrong-program cfg beside the model`, () => {
  assert.ok(existsSync(join(FOLDER, `${NAME}.tla`)), `${ID}: formal/tla-perf/${NAME}.tla exists`);
  const plants = readdirSync(FOLDER).filter((file) => file.startsWith(`${NAME}.`) && file.endsWith('.cfg') && file !== `${NAME}.cfg`).sort();
  assert.ok(plants.length > 0, `${ID}: formal/tla-perf holds no planted ${NAME}.<plant>.cfg`);
  const caught = new Set();
  for (const plant of plants) {
    const run = tlc(FOLDER, plant);
    const names = violated(run.out);
    assert.ok(names.length > 0, `${ID}: the planted ${plant} passed TLC, so it plants nothing:\n${said(run)}`);
    names.forEach((name) => caught.add(name));
    console.log(`${plant}: ${names.join(', ')} violated`);
  }
  const uncaught = INVARIANTS.filter((name) => !caught.has(name));
  assert.deepEqual(uncaught, [], `${ID}: no planted cfg violates ${uncaught.join(', ')}, so nothing shows it can fail`);
});

test(`${ID} planted model of the base's ledger, 10,000 nodes moved by a 1-node edit and 5 bucket placements run by a pan frame, fails the TLC check`, (t) => {
  const folder = scratchFolder(BASE_LEDGER_MODEL, BASE_LEDGER_CFG);
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  assert.equal(modelProblem(folder), null, `${ID}: the planted model checks the three invariants at the issue's bounds`);
  const problem = passProblem(tlc(folder, `${NAME}.cfg`));
  assert.match(problem ?? 'passed', /violated/, `${ID}: the base's ledger fails TLC on a violated invariant`);
});
