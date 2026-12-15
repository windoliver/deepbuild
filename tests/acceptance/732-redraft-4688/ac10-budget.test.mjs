import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';
import { join } from 'node:path';
import { before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { scenario, shapeProblems } from './deck.mjs';

const ID = '#732.bbcc6582';
const LIMIT_MS = 5_000;
const RUNS = 5;
const CHECKOUT = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
const TARGET = process.env.CARGO_TARGET_DIR ?? join(CHECKOUT, 'target');
const DEEP_SHOW = join(TARGET, 'release', 'deep-show');
const CORES = os.cpus().length;
const PLANTED_LOAD = CORES * 4 + 1;

os.loadavg = () => [PLANTED_LOAD, PLANTED_LOAD, PLANTED_LOAD];
syncBuiltinESMExports();
const { fingerprint, idleMark, idleSince, judgeLimit, references } = await import(pathToFileURL(join(CHECKOUT, 'scripts/benchmark.mjs')).href);

let buildProblem = null;

before(() => {
  const build = spawnSync(process.execPath, [join(CHECKOUT, 'scripts/throttle.mjs'), 'build', '--', 'cargo', 'build', '--locked', '--release', '-p', 'deep-show', '--bin', 'deep-show'], { cwd: CHECKOUT, encoding: 'utf8', timeout: 3_600_000 }); // deadline: a release build of deep-show, queued behind the machine's one build slot
  if (build.status !== 0 || !existsSync(DEEP_SHOW)) buildProblem = `BLOCKED: cargo build --release -p deep-show exited ${build.status}: ${`${build.stdout ?? ''}${build.stderr ?? ''}`.slice(-2500)}`;
}, { timeout: 3_700_000 }); // deadline: the build above, with its wait for the build slot

function exportOnce() {
  const evidence = realpathSync(mkdtempSync(join(os.tmpdir(), 'deep-732-redraft-')));
  try {
    const { out, line } = scenario(evidence);
    const loadStart = os.loadavg()[0];
    const mark = idleMark();
    const started = performance.now();
    const child = spawnSync(DEEP_SHOW, ['run'], { cwd: evidence, input: `${line}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 300_000 }); // deadline: one 20-slide export that hangs fails here instead of holding the suite
    const ms = performance.now() - started;
    const idle = idleSince(mark);
    const loadEnd = os.loadavg()[0];
    if (child.error || child.status !== 0) return { ms, idle, load: { start: loadStart, end: loadEnd }, problems: [`deep-show run exited ${child.status} ${child.error?.message ?? ''}: ${(child.stderr ?? '').slice(-2000)}`] };
    let answer = null;
    try {
      answer = JSON.parse(child.stdout.trim().split('\n').at(-1));
    } catch {
      return { ms, idle, load: { start: loadStart, end: loadEnd }, problems: [`deep-show run printed no answer: ${child.stdout.slice(-1000)}`] };
    }
    const bytes = existsSync(out) ? readFileSync(out) : null;
    return { ms, idle, load: { start: loadStart, end: loadEnd }, problems: shapeProblems(answer, bytes) };
  } finally {
    rmSync(evidence, { recursive: true, force: true });
  }
}

function fitReference(machine) {
  const hardware = references.some((r) => r.model === machine?.model && r.chip === machine?.chip && r.memoryBytes === machine?.memoryBytes);
  return hardware && machine?.power === 'ac' && machine?.lowPowerMode === false && machine?.thermalState === 'nominal' && Boolean(machine?.macosBuild);
}

test(`${ID} budget: a 20-stage piece with two 3D stages exports to a pptx deck in under 5 s, five runs after a warm-up, on the reference Mac`, { timeout: 1_800_000 }, (t) => { // deadline: six exports of 20 slides, each read back and drawn by LibreOffice
  assert.equal(buildProblem, null, buildProblem ?? '');

  const warm = exportOnce();
  assert.deepEqual(warm.problems, [], `the warm-up export: ${warm.problems.join('; ')}`);

  const timed = [];
  for (let r = 0; r < RUNS; r++) {
    const run = exportOnce();
    assert.deepEqual(run.problems, [], `timed run ${r + 1}: ${run.problems.join('; ')}`);
    timed.push(run);
  }

  const runs = timed.map(({ ms }) => ms);
  const idle = timed.map((run) => run.idle);
  const loads = timed.map(({ load }) => load);
  assert.ok(loads.every(({ start, end }) => start > CORES && end > CORES), `the planted load reads above the ${CORES} cores: ${JSON.stringify(loads)}`);

  const machine = fingerprint();
  const verdict = judgeLimit({ limit: LIMIT_MS, runs, fingerprint: machine, loads, idle });
  const shown = `runs ${runs.map((ms) => ms.toFixed(0)).join(', ')} ms; idle ${JSON.stringify(idle)} thousandths of a core; one-minute load planted at ${PLANTED_LOAD} on ${CORES} cores`;

  if (verdict.status === 'INCONCLUSIVE') {
    const idleFit = idle.every((cores) => Number.isFinite(cores) && cores >= 1000);
    if (!(fitReference(machine) && idleFit)) {
      t.skip(`INCONCLUSIVE: ${verdict.reason}; ${shown}`);
      return;
    }
  }
  assert.equal(verdict.status, 'PASS', `the deck exports within ${LIMIT_MS} ms in each of five runs: ${verdict.status}: ${verdict.reason ?? ''}; ${shown}`);
});
