import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { cpus, loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { CRITERION, REPO, SEC, benchmark, budgetTasks, keep, lastJson, liveAt, plantLoad, renderVariants, showBinary, soakDocument, unfit } from './helpers.mjs';

const LIMIT_MS = 30_000;
const SOAK_SECONDS = 600;
const VOICES = 32;
const EVERY = SEC / 20;
const MATERIALS = ['paper', 'wood', 'metal', 'glass', 'plastic', 'rubber', 'ink', 'cloth', 'stone', 'electronic'];
const ACTIONS = ['tap', 'hit', 'scrape', 'slide', 'whoosh', 'pop', 'tear', 'drip', 'click'];

async function perfTask() {
  const { budgetsText } = await budgetTasks();
  const { validateBudgets } = await benchmark();
  const manifest = JSON.parse(budgetsText(join(REPO, 'benchmarks/budgets.json')));
  validateBudgets(manifest);
  return manifest.tasks.find((task) => JSON.stringify(task.command) === JSON.stringify(['node', 'benchmarks/foley.mjs'])
    && [...(task.criteria ?? []), task.initialReason ?? '', task.changeReason ?? ''].some((text) => text.includes(CRITERION)));
}

function renderEveryPreset(measureOnce, planted) {
  const runs = [];
  for (let k = 0; k <= 5; k++) {
    // deadline: four times the 30 s limit, so a run over the limit still reads as a time and only a hung render is stopped
    const run = measureOnce([process.execPath, join(REPO, 'benchmarks/foley.mjs')], REPO, false, 4 * LIMIT_MS, false);
    assert.equal(run.status, 0, `FAIL: node benchmarks/foley.mjs exited ${run.status} rendering every preset's variants:\n${run.output.slice(-3000)}`);
    const reported = lastJson(run.stdout)?.ms;
    const reading = { run: k === 0 ? 'warm-up' : k, elapsedMs: Math.round(run.elapsedMs), reportedMs: reported ?? null, idle: run.idle, loads: { start: run.loadStart, end: run.loadEnd } };
    console.log(`${CRITERION} render ${JSON.stringify(reading)}`);
    if (run.loadStart !== planted || run.loadEnd !== planted)
      throw Error(`BLOCKED: the one-minute load benchmark.mjs read was ${run.loadStart} to ${run.loadEnd}, not the ${planted} planted above the cores`);
    if (k > 0) runs.push(run);
  }
  return runs;
}

test(`#155.3c3c0a49 budgets: on a fit reference Mac, rendering every foley@1 preset's variants takes under 30 s by judgeLimit on five runs read by the cores left idle with the load planted above the cores, the perf lane compares the render with the merge base, and 32 spawned voices play 10 minutes with no underrun`, {
  // deadline: a cold release build of deep-show, six renders of up to 2 minutes and the 600 s soak, with room for each
  timeout: 3 * 3_600_000,
}, async (t) => {
  const { fingerprint, idleMark, idleSince, judgeLimit, measureOnce, references } = await benchmark();

  const pack = JSON.parse(readFileSync(join(REPO, 'packs/foley-1.0.0/pack.json'), 'utf8'));
  const expected = MATERIALS.flatMap((material) => ACTIONS.map((action) => `${material}.${action}@1`)).sort();
  assert.deepEqual(Object.keys(pack.presets).sort(), expected, `FAIL: the foley@1 pack holds every (material, action) preset, ${expected.length} in all`);
  const task = await perfTask();
  assert.ok(task, `FAIL: benchmarks/budgets.json has no task running node benchmarks/foley.mjs that names ${CRITERION}, so the budget window never compares the render with the merge base`);
  console.log(`${CRITERION} perf lane task ${task.id}: margin ${task.margin} against the merge base`);

  const before = unfit(references, fingerprint());
  if (before) {
    t.skip(`INCONCLUSIVE: the budgets count only on a fit reference Mac, so they aren't run here: ${before}`);
    return;
  }

  const planted = plantLoad(t);
  console.log(`${CRITERION} one-minute load planted at ${planted} on ${cpus().length} cores`);
  const runs = renderEveryPreset(measureOnce, planted);
  const machine = fingerprint();
  const times = runs.map((run) => run.elapsedMs);
  const loads = runs.map((run) => ({ start: run.loadStart, end: run.loadEnd }));
  const idle = runs.map((run) => run.idle);
  const verdict = judgeLimit({ limit: LIMIT_MS, runs: times, fingerprint: machine, loads, idle });
  console.log(`${CRITERION} render judged ${JSON.stringify(verdict)}`);
  if (verdict.status === 'BLOCKED') throw Error(`BLOCKED: ${verdict.reason}`);
  const after = unfit(references, machine);
  if (after) {
    t.skip(`INCONCLUSIVE: the Mac left its fit state during the renders: ${after}`);
    return;
  }
  const loaded = idle.map((cores, k) => ({ run: k + 1, idle: cores })).filter(({ idle: cores }) => !(cores >= 1000));
  if (loaded.length) {
    t.skip(`INCONCLUSIVE: under one core was left idle over ${loaded.map(({ run, idle: cores }) => `run ${run} (${cores} thousandths)`).join(', ')}`);
    return;
  }
  if (verdict.status === 'FAIL') assert.fail(`FAIL: rendering every preset's variants is over 30 s: ${verdict.reason}; runs ${times.map(Math.round).join(', ')} ms`);
  assert.equal(verdict.status, 'PASS', `FAIL: judgeLimit read ${verdict.status} on a fit reference Mac with a core or more idle over every run (${idle.join(', ')} thousandths) and the load planted at ${planted}: ${verdict.reason}`);

  const bin = showBinary();
  const evidence = mkdtempSync(join(tmpdir(), 'deep-155-soak-'));
  t.after(() => rmSync(evidence, { recursive: true, force: true }));
  const takes = renderVariants('metal.scrape@1').map(({ level, bytes }) => ({ level, sha: keep(evidence, bytes) }));
  const media = soakDocument(takes, { seconds: SOAK_SECONDS, voices: VOICES, every: EVERY });
  const scenario = { evidence, calls: [{ call: 'media_mix', doc: media, segments: [{ from: 0, to: SEC }] }, { call: 'soak', media, seconds: SOAK_SECONDS }] };
  const mark = idleMark();
  const loadStart = loadavg()[0];
  const ran = spawnSync(bin, ['run'], {
    input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024,
    // deadline: the soak plays 600 s of real time; another 600 s covers planning 12,000 voices and the device's start and stop
    timeout: 2 * SOAK_SECONDS * 1000,
  });
  const soakIdle = idleSince(mark);
  const loadEnd = loadavg()[0];
  const replies = lastJson(ran.stdout)?.replies ?? [];
  const [mixed, soak] = replies;
  console.log(`${CRITERION} soak ${JSON.stringify({ status: ran.status, idle: soakIdle, loads: { start: loadStart, end: loadEnd }, soak: soak ?? null })}`);
  assert.equal(ran.status, 0, `FAIL: deep-show run exited ${ran.status}${ran.error ? ` (${ran.error.message})` : ''}:\n${ran.stderr.slice(-3000)}`);
  const voices = mixed?.mix?.voices;
  assert.ok(Array.isArray(voices), `FAIL: media_mix planned no voices for the soak's spawn: ${JSON.stringify(mixed).slice(0, 2000)}`);
  const thin = [];
  for (let second = 2; second < SOAK_SECONDS; second++) {
    const live = liveAt(voices, second * SEC);
    if (live !== VOICES) thin.push(`${second} s: ${live}`);
  }
  assert.deepEqual(thin, [], `FAIL: the spawn keeps ${VOICES} voices playing at every second of the soak`);
  if (soak?.outcome === 'refused' && ['no_output', 'device_failed', 'interrupted'].includes(soak.code))
    throw Error(`BLOCKED: this Mac's sound output couldn't play the soak: ${JSON.stringify(soak)}`);
  if (!(soakIdle >= 1000)) {
    t.skip(`INCONCLUSIVE: under one core was left idle over the soak (${soakIdle} thousandths)`);
    return;
  }
  assert.equal(soak?.outcome, 'played', `FAIL: the soak didn't play: ${JSON.stringify(soak)}`);
  assert.equal(soak.seconds, SOAK_SECONDS, `FAIL: the soak played ${soak.seconds} s, not ${SOAK_SECONDS}`);
  assert.equal(soak.stats?.underruns, 0, `FAIL: ${VOICES} spawned voices underran over ${SOAK_SECONDS} s: ${JSON.stringify(soak.stats)}`);
});
