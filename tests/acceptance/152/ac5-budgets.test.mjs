import test from 'node:test';
import {
  AC, DIMS, LOOKS, PACK_REL, SCENE_REL, SHOWPIECE, SIZE, benchReport, brief, budgetsFile, isObj, judgedLimit, list, median, mergeBaseBudgets, p95, printPack, settle, tag,
  timingProblem, validatedAgainst,
} from './helpers.mjs';

const TAG = tag(5);
const COST = tag(4);
const TASK = { id: 'canvas-print', command: ['node', 'benchmarks/canvas.mjs', 'print'], targets: { frame_gpu_p95_ms: SHOWPIECE.gpu_ms, frame_cpu_p95_ms: SHOWPIECE.cpu_ms, pack_check_ms: 1000 } };
const MARGIN = 0.5;
const RUNS = 5;
const TIMED_FRAMES = 300;
const BENCH_MS = 3 * 60 * 60_000;
const TIMED = { timeout: BENCH_MS + 10 * 60_000 };
const sameJson = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const sortedKeys = (o) => Object.fromEntries(Object.entries(isObj(o) ? o : {}).sort());
const positive = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0;
const ms = (x) => x.toFixed(3);

function taskProblems(entry) {
  if (!entry) return [`benchmarks/budgets.json holds no task ${TASK.id}, so nothing times print@1's looks or its check against the merge base`];
  const problems = [];
  if (!sameJson(entry.command, TASK.command)) problems.push(`${TASK.id} runs ${brief(entry.command)}, not ${TASK.command.join(' ')}`);
  if (!sameJson(sortedKeys(entry.targets), sortedKeys(TASK.targets))) problems.push(`${TASK.id} holds the targets ${brief(entry.targets)}, not the issue's: ${brief(TASK.targets)}`);
  if (entry.margin !== MARGIN) problems.push(`${TASK.id} compares with the merge base at a margin of ${brief(entry.margin)}, not the lane's ${MARGIN}`);
  if (!list(entry.criteria).includes(AC[5])) problems.push(`${TASK.id} doesn't name the criterion it proves, ${AC[5]}: ${brief(entry.criteria)}`);
  if (!/#152\b/.test(String(entry.initialReason))) problems.push(`${TASK.id}'s initialReason doesn't say why, naming #152`);
  return problems;
}

function reportProblems(report) {
  const problems = [];
  if (report.task !== TASK.id) problems.push(`the report names the task ${brief(report.task)}, not ${TASK.id}`);
  if (report.fingerprint?.build?.profile !== 'release') problems.push(`the timed binaries are not a release build: ${brief(report.fingerprint?.build)}`);
  const runs = list(report.runs);
  if (runs.length !== RUNS) problems.push(`the report holds ${runs.length} runs, not ${RUNS} after a warm-up`);
  runs.forEach((run, i) => {
    const at = `run ${i + 1}`;
    if (!positive(run?.pack_check_ms)) problems.push(`${at} gives no time for the pack's check (pack_check_ms): ${brief(run?.pack_check_ms)}`);
    if (![run?.loadStart, run?.loadEnd].every((load) => typeof load === 'number' && Number.isFinite(load))) problems.push(`${at} doesn't carry the load at its start and end`);
    const looks = isObj(run?.looks) ? run.looks : {};
    if (!sameJson(Object.keys(looks).sort(), [...LOOKS].sort())) problems.push(`${at} times the looks ${Object.keys(looks).join(', ') || 'none'}, not the fourteen`);
    for (const look of LOOKS) for (const dim of DIMS) {
      const timed = looks[look]?.[dim];
      const frames = list(timed?.frames);
      if (timed?.fixture !== SCENE_REL) problems.push(`${at}: ${look} ${dim} plays ${brief(timed?.fixture)}, not ${SCENE_REL}`);
      if (!sameJson(timed?.size, SIZE)) problems.push(`${at}: ${look} ${dim} isn't played at 1920 × 1080: ${brief(timed?.size)}`);
      if (frames.length < TIMED_FRAMES) problems.push(`${at}: ${look} ${dim} times ${frames.length} frames, not at least ${TIMED_FRAMES}`);
      if (!frames.every((f) => positive(f?.gpu_ms) && positive(f?.cpu_ms))) problems.push(`${at}: ${look} ${dim} has a frame that took no GPU or no CPU time, so it wasn't drawn`);
    }
  });
  return problems;
}

async function benchOnce() {
  const pack = printPack();
  if (pack.problems.length) return { problems: pack.problems };
  const missing = taskProblems(budgetsFile().tasks.find((task) => task.id === TASK.id));
  if (missing.length) return { problems: missing };
  const { report, problems } = await benchReport(TASK.command, BENCH_MS);
  if (problems.length) return { problems };
  const shape = reportProblems(report);
  if (shape.length) return { problems: shape };
  return { problems: [], pack, runs: report.runs, machine: report.fingerprint, loads: report.runs.map((run) => ({ start: run.loadStart, end: run.loadEnd })) };
}
let benched;
const bench = () => (benched ??= benchOnce());
const worst = (run, read) => Math.max(...LOOKS.flatMap((look) => DIMS.map((dim) => p95(run.looks[look][dim].frames.map(read)))));

test(`${TAG} budgets.json holds the task ${TASK.id} with the issue's numbers, the showpiece budget a frame and under 1 s for the pack's check, compared with the merge base at the lane's margin, and passes the lane's validator against the merge base's`, async () => {
  const current = budgetsFile();
  settle(TAG, taskProblems(current.tasks.find((task) => task.id === TASK.id)));
  settle(TAG, await validatedAgainst(current, mergeBaseBudgets()));
});

test(`${TAG} each print@1 look plays the 1080p test scene within the showpiece budget in 2D and 3D: each run's worst look's p95 frame within ${SHOWPIECE.gpu_ms} ms of GPU and ${SHOWPIECE.cpu_ms} ms of CPU, five runs on a reference Mac`, TIMED, async (t) => {
  const { problems, runs, loads, machine } = await bench();
  settle(TAG, problems);
  const gpu = await judgedLimit('the worst look\'s p95 frame GPU (ms)', TASK.targets.frame_gpu_p95_ms, runs.map((run) => worst(run, (f) => f.gpu_ms)), loads, machine);
  const cpu = await judgedLimit('the worst look\'s p95 frame CPU (ms)', TASK.targets.frame_cpu_p95_ms, runs.map((run) => worst(run, (f) => f.cpu_ms)), loads, machine);
  t.diagnostic(gpu.line);
  t.diagnostic(cpu.line);
  settle(TAG, [...gpu.problems, ...cpu.problems]);
});

test(`${TAG} checking the pack's version takes under 1 s: the pack's own check of ${PACK_REL}, five runs on a reference Mac`, TIMED, async (t) => {
  const { problems, runs, loads, machine } = await bench();
  settle(TAG, problems);
  const check = await judgedLimit('the pack\'s check (ms)', TASK.targets.pack_check_ms, runs.map((run) => run.pack_check_ms), loads, machine);
  t.diagnostic(check.line);
  settle(TAG, check.problems);
});

test(`${COST} the cost each print@1 look carries is measured: in 2D and 3D it lies between half the fastest run's median frame GPU ms and one and a half times the slowest run's p95, at 1080p on a reference Mac`, TIMED, async (t) => {
  const { problems, pack, runs, loads, machine } = await bench();
  settle(COST, problems);
  const readings = LOOKS.flatMap((look) => DIMS.map((dim) => {
    const gpu = runs.map((run) => run.looks[look][dim].frames.map((f) => f.gpu_ms));
    return { look, dim, stated: pack.looks[look].cost?.[dim], least: Math.min(...gpu.map(median)), most: Math.max(...gpu.map(p95)) };
  }));
  for (const r of readings) t.diagnostic(`${r.look} ${r.dim}: states ${brief(r.stated)} ms; measured a median of ${ms(r.least)} ms to a p95 of ${ms(r.most)} ms`);
  const unjudged = await timingProblem(loads, machine);
  if (unjudged) settle(COST, [`INCONCLUSIVE: the looks' GPU ms count only on a reference Mac at rest, and this reading is not one: ${unjudged}`]);
  settle(COST, readings.filter((r) => !(positive(r.stated) && r.stated >= 0.5 * r.least && r.stated <= 1.5 * r.most)).map((r) => `${r.look} states ${brief(r.stated)} ms of GPU in ${r.dim}, and the bench measures a median of ${ms(r.least)} ms to a p95 of ${ms(r.most)} ms: its cost isn't the measured one`));
});
