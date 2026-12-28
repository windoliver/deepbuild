import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { availableParallelism, cpus, tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { judgeLimit, validateBudgets } from '../../../scripts/benchmark.mjs';
import { budgetsShownAt, budgetsText } from '../../../scripts/budget-tasks.mjs';

const ID = '#233.f4f81b7b';
const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const LOAD_ABOVE_CORES = new URL('./load-above-cores.mjs', import.meta.url).href;
const TASK = { id: 'canvas-math', command: ['node', 'benchmarks/canvas.mjs', 'math'], targets: { math_over_hand: 1.05, frame_expansions: 0 } };
const LIMIT = TASK.targets.math_over_hand;
const RUNS = 5;
const ONE_CORE = 1000;
const FLICKS = 705_600_000;
const SIZE = [1920, 1080];
const DOC = '01JB233D000000000000004688';
const KINDS = { ax: 'math.axes@1', curve: 'math.plot@1' };
const PACKS = ['math', 'verbs'].map((name) => ({ id: `deepbuild/${name}`, dir: join(REPO, 'packs', `${name}-1.0.0`) }));
const shown = (value) => JSON.stringify(value);

function mathDoc() {
  const items = {
    ax: { kind: KINDS.ax, params: { x_range: [-3, 3, 1], y_range: [0, 9, 3], x_length: 8, y_length: 5 } },
    curve: { kind: KINDS.curve, params: { axes: 'ax', f: 'x^2' } },
    mover: { kind: 'rect@1', params: { box: [0, 0, 40, 40], paint: { fill: { role: 'ink' } } }, at: { pos: [100, 900, 0] } },
  };
  return {
    format: 1, profile: 'figure', title: 'Axes, a parabola and a moving square', description: 'A math@1 document for its frame budget.',
    size: SIZE, transport: { span: '5s' }, packs: ['deepbuild/math@1.0.0'],
    items: Object.fromEntries(Object.entries(items).map(([id, item], k) => [id, { id, name: id, order: `a${k}`, ...item }])),
    channels: { move: { target: 'items/mover/at/pos/0', type: 'f32', keys: { k0: { t: '0s', value: 100, interp: 'linear' }, k1: { t: '5s', value: 1700 } } } },
  };
}

function frameAt055(planted) {
  const evidence = mkdtempSync(join(tmpdir(), 'deep-233-redraft-'));
  try {
    const scenario = {
      evidence, sessions: {}, panels: { main: { rect: [0, 0, ...SIZE] } }, docs: { [DOC]: { panel: 'main' } }, packs: PACKS,
      processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 }],
      calls: [
        { call: 'deep show', peer: { pid: 3002, start: 3_000 }, doc: DOC, document: mathDoc(), include: ['issues'] },
        { call: 'eval', doc: DOC, t: Math.round(0.5 * FLICKS) },
        { call: 'eval', doc: DOC, t: Math.round(0.55 * FLICKS) },
      ],
      ...(planted ? { planted } : {}),
    };
    const what = `deep-show run${planted ? ` planted ${planted}` : ''}`;
    const out = spawnSync(join(REPO, 'target', 'release', 'deep-show'), ['run'], { input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 600_000 }); // deadline: one check and two frames of a small document take seconds; ten minutes means it hung
    assert.equal(out.error, undefined, `${what} ran: ${out.error?.message}`);
    assert.equal(out.status, 0, `${what} exits 0: ${(out.stderr ?? '').slice(-2000)}`);
    const answer = JSON.parse(out.stdout.trim().split('\n').at(-1));
    const [presented, , frame] = answer.replies ?? [];
    assert.equal(presented?.outcome, 'presented', `${what}: the math@1 document is shown: ${shown(presented ?? answer).slice(0, 2000)}`);
    assert.equal(frame?.outcome, 'evaluated', `${what}: the frame at 0.55 s is evaluated: ${shown(frame ?? answer).slice(0, 2000)}`);
    return { presented, frame };
  } finally {
    rmSync(evidence, { recursive: true, force: true });
  }
}

const frameWork = (frame) => (frame.nodes ?? [])
  .filter((n) => n.run === 'ran' && (n.item in KINDS || n.operator === 'pack.expand'))
  .map((n) => `${n.operator} ran for ${n.item} (recipe ${n.kind ?? KINDS[n.item] ?? 'unnamed'}) in the frame at 0.55 s`);

function recordGaps() {
  const gaps = [];
  const current = JSON.parse(budgetsText(join(REPO, 'benchmarks', 'budgets.json')));
  const task = current.tasks.find((t) => t.id === TASK.id);
  if (!task) return [`benchmarks/budgets.json has no task ${TASK.id} for the perf lane to compare with the merge base`];
  if (shown(task.command) !== shown(TASK.command)) gaps.push(`${TASK.id} runs ${shown(task.command)}, not ${shown(TASK.command)}`);
  if (shown(task.targets) !== shown(TASK.targets)) gaps.push(`${TASK.id} holds the targets ${shown(task.targets)}, not ${shown(TASK.targets)}`);
  if (!task.criteria?.includes(ID)) gaps.push(`${TASK.id} doesn't name ${ID} among its criteria`);
  const mergeBase = spawnSync('git', ['merge-base', 'HEAD', 'origin/main'], { cwd: REPO, encoding: 'utf8', timeout: 60_000 }); // deadline: a local git read; a minute means it hung
  if (mergeBase.status !== 0) return [...gaps, `git merge-base HEAD origin/main: ${mergeBase.error?.message ?? mergeBase.stderr}`];
  const base = budgetsShownAt(REPO, mergeBase.stdout.trim());
  if (base.status !== 0) return [...gaps, `the merge base's benchmarks/budgets.json: ${base.stderr}`];
  try {
    validateBudgets(current, JSON.parse(base.stdout));
  } catch (error) {
    gaps.push(`the lane's validator refuses benchmarks/budgets.json against the merge base's: ${error.message}`);
  }
  return gaps;
}

function benchReport() {
  const args = ['--import', LOAD_ABOVE_CORES, 'benchmarks/canvas.mjs', 'math'];
  const r = spawnSync(process.execPath, args, { cwd: REPO, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, timeout: 7_200_000 }); // deadline: two release builds, then a warm-up and five rounds of two 5 s frame budgets; two hours means it hung
  assert.equal(r.error, undefined, `node benchmarks/canvas.mjs math ran: ${r.error?.message}`);
  assert.equal(r.status, 0, `node benchmarks/canvas.mjs math exits 0: ${(r.stderr ?? '').slice(-3000)}`);
  const report = JSON.parse((r.stdout ?? '').trim().split('\n').at(-1) || 'null');
  assert.equal(report?.task, TASK.id, `the report names its task: ${shown(report).slice(0, 2000)}`);
  assert.equal(report.fingerprint?.build?.profile, 'release', 'the timed binaries are a release build');
  assert.equal(report.runs?.length, RUNS, `${RUNS} runs after a warm-up`);
  return report;
}

test(`${ID} a math@1 document costs nothing per frame beyond its expansion and draws in the frame time of its expansion written by hand, under the frame-budget rule; a planted pack that expands again each frame adds work and fails, naming the recipe`, { timeout: 9_000_000 }, (t) => { // deadline: the bench's two-hour bound plus two deep-show runs
  assert.deepEqual(recordGaps(), [], 'the budget the perf lane compares with the merge base');
  if (process.platform !== 'darwin') return t.skip(`INCONCLUSIVE: the frame budget is drawn on macOS's Metal device; this is ${process.platform}`);

  const report = benchReport();
  const cores = Math.max(cpus().length, availableParallelism());
  const added = report.runs.flatMap((r, k) => (r.frame_expansions === 0 ? [] : [`run ${k + 1}: frame_expansions ${shown(r.frame_expansions)}`]));
  assert.deepEqual(added, [], 'the math@1 document expands at check, never in a frame');
  const drawn = report.runs.flatMap((r, k) => (r.math_p95_ms > 0 && r.hand_p95_ms > 0 && Number.isFinite(r.math_over_hand) ? [] : [`run ${k + 1}: ${shown(r)}`]));
  assert.deepEqual(drawn, [], 'each run draws both documents and reads their GPU p95s');
  const unplanted = report.runs.flatMap((r, k) => (r.loadStart > cores && r.loadEnd > cores ? [] : [`run ${k + 1}: ${r.loadStart} to ${r.loadEnd}`]));
  assert.deepEqual(unplanted, [], `the bench read the planted load, above the ${cores} cores, at each run's start and end`);

  const ratios = report.runs.map((r) => r.math_over_hand);
  const loads = report.runs.map((r) => ({ start: r.loadStart, end: r.loadEnd }));
  const idle = report.runs.map((r) => r.idle);
  const verdict = judgeLimit({ limit: LIMIT, runs: ratios, fingerprint: report.fingerprint, loads, idle });
  const line = `${ID} the math@1 document's median GPU p95 over its hand-written expansion's, per run: ${ratios.map((x) => x.toFixed(4)).join(', ')} against ${LIMIT}; `
    + `idle cores per run (thousandths) ${shown(idle)}; load at each run's start and end ${shown(loads)} on ${cores} cores: ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}`;
  console.log(line);

  const right = frameAt055();
  const expanded = Object.keys(KINDS).filter((id) => Object.keys(right.presented.expansions?.find((e) => e.instance === id)?.derived ?? {}).length > 0);
  assert.deepEqual(expanded, Object.keys(KINDS), `each math@1 instance expands at check into items: ${shown(right.presented.expansions ?? null).slice(0, 1500)}`);
  assert.deepEqual(frameWork(right.frame), [], 'a frame of the math@1 document runs nothing for its instances beyond the items they expand into');
  const plantedFrame = frameAt055('math_expands_each_frame').frame;
  const planted = frameWork(plantedFrame);
  const ran = (plantedFrame.nodes ?? []).filter((n) => n.run === 'ran').map((n) => `${n.operator}:${n.item ?? '-'}`);
  assert.ok(planted.length > 0, `the planted pack that expands again each frame adds work to the frame: it ran ${ran.length} nodes, none for ax or curve and no pack.expand: ${ran.slice(0, 60).join(', ')}`);
  assert.ok(planted.some((w) => /recipe math\.(axes|plot)\b/.test(w)), `the planted pack's added work names the recipe: ${planted.join('; ')}`);

  if (verdict.status === 'PASS') return;
  assert.notEqual(verdict.status, 'FAIL', `FAIL: ${line}`);
  assert.equal(verdict.status, 'INCONCLUSIVE', `${verdict.status}: ${line}`);
  const fit = judgeLimit({ limit: 1, runs: Array(RUNS).fill(1), fingerprint: report.fingerprint, loads: Array(RUNS).fill({ start: 0, end: 0 }), idle: Array(RUNS).fill(ONE_CORE) }).status === 'PASS';
  const spare = idle.every((c) => Number.isFinite(c) && c >= ONE_CORE);
  const spread = String(verdict.reason ?? '').startsWith('the five runs are neither');
  if (fit && spare && !spread) assert.fail(`the judge read the load: on a fit reference Mac, every run leaving a core or more idle, ${line}`);
  t.skip(`INCONCLUSIVE: ${line}`);
});
