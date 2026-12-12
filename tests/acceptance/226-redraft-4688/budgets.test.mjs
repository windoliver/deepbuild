import { PLANTED_LOAD } from './load.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { judgeLimit, references } from '../../../scripts/benchmark.mjs';
import { axes3d } from '../../../benchmarks/axes3d.mjs';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const LOAD = new URL('./load.mjs', import.meta.url).href;
const LIMIT = 1.05;
const MINUTE = 60_000;
const PLANT = 'axes_mod_maps_every_frame';
const shown = (value) => JSON.stringify(value);
const parsed = (line) => {
  try {
    return JSON.parse(line);
  } catch {
    return null;
  }
};

function measured() {
  const out = spawnSync(process.execPath, ['--import', LOAD, 'benchmarks/canvas.mjs', 'axes3d'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 200 * MINUTE }); // deadline: a release build of deep-gpu and six runs of the axes3d task; turns a hang into a failure
  assert.equal(out.status, 0, `node benchmarks/canvas.mjs axes3d exited ${out.status}${out.error ? ` (${out.error.message})` : ''}:\n${(out.stderr ?? '').slice(-4000)}`);
  const report = (out.stdout ?? '').trim().split('\n').reverse().map(parsed).find((line) => line?.task === 'canvas-axes3d');
  assert.ok(Array.isArray(report?.runs) && report.runs.length === 5, `canvas.mjs axes3d printed no report of five runs:\n${(out.stdout ?? '').slice(-2000)}`);
  return report;
}

function stillFrames(planted) {
  const gpu = join(ROOT, 'target', 'release', 'deep-gpu');
  assert.ok(existsSync(gpu), `BLOCKED: no release deep-gpu at ${gpu} after canvas.mjs axes3d built it`);
  const seen = [];
  const once = (bin, args, line) => {
    const argv = [...args, ...(planted ? ['--planted', PLANT] : [])];
    const out = spawnSync(join(ROOT, 'target', 'release', bin), argv, { input: `${JSON.stringify(line)}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 20 * MINUTE }); // deadline: one deep-gpu process of two 300-frame orbits or a 4-frame still view; turns a hang into a failure
    assert.equal(out.status, 0, `${bin} ${argv.join(' ')} exited ${out.status}${out.error ? ` (${out.error.message})` : ''}: ${(out.stderr ?? '').slice(-2000)}`);
    const answer = JSON.parse(out.stdout.trim().split('\n').at(-1));
    const call = line.calls.find((c) => c.counts === true);
    if (call) seen.push({ doc: JSON.parse(readFileSync(call.doc, 'utf8')), answer });
    return answer;
  };
  let runs = [];
  axes3d({ root: ROOT, release: () => ({}), once, runs: (measure) => (runs = [measure(false)]) });
  assert.equal(seen.length, 1, `axes3d drew ${seen.length} still views with counts, not one`);
  const [{ doc, answer }] = seen;
  const carriers = Object.values(doc.items).filter((item) => item.modifiers?.some((m) => m.kind === 'mod.axes@1')).map((item) => item.id);
  const frames = (answer.replies?.[0]?.frames ?? []).slice(1).map((frame) => frame.axes_mapped);
  assert.ok(frames.length === 3 && frames.every(Array.isArray), `the still view's frames 1 to 3 don't each say which items they mapped: ${shown(frames)}`);
  return { carriers, frames, count: runs[0]?.still_maps };
}

const stillWork = (frames) => frames.flatMap((ids, k) => (ids.length ? [`still frame ${k + 1} mapped ${ids.join(', ')}`] : []));

const fit = (machine) => references.some((reference) => ['model', 'chip', 'memoryBytes'].every((key) => machine?.[key] === reference[key]))
  && machine.power === 'ac' && machine.lowPowerMode === false && machine.thermalState === 'nominal' && Boolean(machine.macosBuild);

test('#226.6a40f5c8 the 3D axes draw at the cost of the same ticks, labels and planes as marks in 3D, and a still frame maps no item through mod.axes@1', { timeout: 240 * MINUTE }, (t) => { // deadline: the build, six measured runs and two still views, each bounded above
  const report = measured();
  const cores = cpus().length;
  const loads = report.runs.map((run) => ({ start: run.loadStart, end: run.loadEnd }));
  assert.ok(loads.every(({ start, end }) => start > cores && end > cores), `the load wasn't pinned above the ${cores} cores in the measuring run: ${shown(loads)}`);

  const plain = stillFrames(false);
  const planted = stillFrames(true);
  assert.ok(plain.carriers.length > 0, 'the still view has no item carrying mod.axes@1');
  const counts = report.runs.map((run) => run.still_maps);
  assert.ok(counts.every((n) => n === 0), `a still frame gains work: the five runs mapped ${shown(counts)} items in still frames 1 to 3; ${stillWork(plain.frames).join('; ')}`);
  assert.deepEqual(stillWork(plain.frames), [], 'a still frame maps an item through mod.axes@1');
  const plantWork = stillWork(planted.frames);
  assert.ok(planted.count > 0 && plantWork.length === 3 && planted.carriers.every((id) => planted.frames.every((ids) => ids.includes(id))),
    `the planted ${PLANT} should add work to every still frame, naming ${planted.carriers.join(', ')}: it mapped ${shown(planted.count)} (${plantWork.join('; ') || 'nothing'})`);

  const values = report.runs.map((run) => run.axes_over_marks);
  const idle = report.runs.map((run) => run.idle);
  const verdict = judgeLimit({ limit: LIMIT, runs: values, fingerprint: report.fingerprint, loads, idle });
  const reading = `the axes' p95 GPU frame over the marks' read ${shown(values)} against ${LIMIT}; idle ${shown(idle)} thousandths of a core; load ${PLANTED_LOAD} on ${cores} cores`;
  t.diagnostic(`${verdict.status}: ${reading}`);
  if (verdict.status === 'PASS') return;
  assert.notEqual(verdict.status, 'FAIL', `FAIL: ${verdict.reason}; ${reading}`);
  assert.notEqual(verdict.status, 'BLOCKED', `BLOCKED: ${verdict.reason}; ${reading}`);
  const margin = Math.max(0.05, (Math.max(...values) - Math.min(...values)) / LIMIT);
  const decided = values.every((v) => v <= LIMIT) || values.every((v) => v > LIMIT * (1 + margin));
  const counted = fit(report.fingerprint) && idle.every((left) => Number.isFinite(left) && left >= 1000);
  assert.ok(!(counted && decided), `the judge read the load: on a fit reference Mac with a core or more idle in every run it read ${verdict.status} (${verdict.reason}); ${reading}`);
  t.skip(`INCONCLUSIVE: ${verdict.reason}; ${reading}`);
});
