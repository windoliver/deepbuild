import { spawnSync } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { SHEETS, SHEET_VIEW, sessionDoc, sheetItems } from './fixtures.ts';
import { AC, DRAWN, REPO, assembled, assetOf, benchmark, framesOf, inconclusive, load, none, requireMetal, runGpu, useBins, useOut, view3d, writeJson } from './helpers.ts';
import { budgetTaskFailures, chunkTimeOf, type BudgetTask, type JsonObject, type JsonValue } from './judges.ts';
import { SHEET } from './models.ts';
import { sheet } from './programs.ts';
import { budgetsText } from '../../../scripts/budget-tasks.mjs';

const ID = AC[7];
const FILE = 'tests/acceptance/214/ac7-budget.test.ts';
const LIMIT_MS = 0.1;
const TASK: BudgetTask = { id: 'mesh-logic-chunk', command: ['node', 'benchmarks/canvas-world.mjs', FILE], criterion: ID, file: FILE, targets: { chunk_12000_ms: LIMIT_MS } };
const FRAMES = 60;
const SETTLED = 10;
const RUNS = 5;
const bin = useBins(['deep-gpu']);
const out = useOut();
const five = <T>(of: () => T): T[] => Array.from({ length: RUNS }, of);

it(`${ID} rebuilding and uploading one 12,000-vertex chunk takes under 0.1 ms on a reference Mac, and under load the time is a reading`, async () => {
  requireMetal();
  const bench = await benchmark();
  const mac = bench.references[0]!;
  const atRest: JsonObject = { model: mac.model, chip: mac.chip, memoryBytes: mac.memoryBytes, power: 'ac', lowPowerMode: false, thermalState: 'nominal', macosBuild: '25A000' };
  const calm = five(() => ({ start: 1, end: 1 }));
  const busy = five(() => ({ start: availableParallelism() + 5, end: availableParallelism() + 5 }));
  const judged = (ms: number, fingerprint: JsonObject, loads: typeof calm): string => bench.judgeLimit({ limit: LIMIT_MS, runs: five(() => ms), fingerprint, loads }).status;
  expect({
    'within 0.1 ms on a reference Mac at rest': judged(0.06, atRest, calm), 'twice 0.1 ms on a reference Mac at rest': judged(0.2, atRest, calm),
    'within 0.1 ms at a load above the cores': judged(0.06, atRest, busy), 'within 0.1 ms off the reference Macs': judged(0.06, { ...atRest, model: 'Mac0,0' }, calm),
  }, 'the judge passes a time within the limit, fails one over it, and reads anything off a reference Mac at rest as a reading').toEqual({
    'within 0.1 ms on a reference Mac at rest': 'PASS', 'twice 0.1 ms on a reference Mac at rest': 'FAIL',
    'within 0.1 ms at a load above the cores': 'INCONCLUSIVE', 'within 0.1 ms off the reference Macs': 'INCONCLUSIVE',
  });

  const program = assembled(sheet());
  const dir = out();
  const doc = writeJson(dir, 'sheets', sessionDoc('two-sheets', SHEET_VIEW.size, sheetItems(program.sha)));
  const timedOn = (build: string, what: string): { ms: number; load: { start: number; end: number } } => {
    const start = load();
    const [reply] = runGpu(build, dir, [view3d({ doc, size: SHEET_VIEW.size, assets: assetOf(dir, program), frames: FRAMES, counts: true, timings: true })], what);
    const read = chunkTimeOf(framesOf(reply!, what), SHEETS, SHEET.movingChunk, SETTLED);
    none(read.failures, `${what}: each step rebuilds and uploads the one 12,000-vertex chunk that changed, and reports the time it took`);
    return { ms: read.ms!, load: { start, end: load() } };
  };
  const debug = timedOn(bin('deep-gpu'), 'the 12,000-vertex chunk on the debug build');

  const usage = spawnSync(process.execPath, ['benchmarks/canvas-world.mjs'], { cwd: REPO, encoding: 'utf8', timeout: 60_000, killSignal: 'SIGKILL' });
  const lanes = (await import(join(REPO, 'scripts', 'lanes.mjs'))) as { timed: string[] };
  const problems = budgetTaskFailures(JSON.parse(budgetsText(join(REPO, 'benchmarks', 'budgets.json'))) as JsonValue, TASK, lanes.timed, `${usage.stderr ?? ''}`);

  const machine = bench.fingerprint();
  const now = load();
  const here = bench.judgeLimit({ limit: LIMIT_MS, runs: five(() => 0), fingerprint: machine, loads: five(() => ({ start: now, end: now })) });
  if (here.status !== 'PASS') {
    none(problems, `${ID}: the budget's record for the window that compares it with the merge base`);
    inconclusive(`rebuilding and uploading one 12,000-vertex chunk took ${debug.ms.toFixed(4)} ms a frame on the debug build at a one-minute load of ${debug.load.start.toFixed(1)} to ${debug.load.end.toFixed(1)}, against ${LIMIT_MS} ms on a release build; a reading: ${here.reason ?? here.status}`);
  }
  const release = bin('deep-gpu', 'release');
  timedOn(release, 'the 12,000-vertex chunk on the release build, warming up');
  const taken = Array.from({ length: RUNS }, (_, k) => timedOn(release, `the 12,000-vertex chunk on the release build, run ${k + 1}`));
  const verdict = bench.judgeLimit({ limit: LIMIT_MS, runs: taken.map((t) => t.ms), fingerprint: machine, loads: taken.map((t) => t.load) });
  const said = `rebuilding and uploading one 12,000-vertex chunk took ${taken.map((t) => t.ms.toFixed(4)).join(', ')} ms a frame over ${RUNS} runs of a release build, against ${LIMIT_MS} ms, at one-minute loads of ${taken.map((t) => `${t.load.start.toFixed(1)}/${t.load.end.toFixed(1)}`).join(', ')}: ${verdict.status}${verdict.reason ? `, ${verdict.reason}` : ''}`;
  console.log(`${ID} ${said}`);
  none([...(verdict.status === 'FAIL' ? [said] : []), ...problems], `${ID}: the chunk's time and the budget's record`);
  if (verdict.status !== 'PASS') inconclusive(said);
}, 6 * DRAWN);
