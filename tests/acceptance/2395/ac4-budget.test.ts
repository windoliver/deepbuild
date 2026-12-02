import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ROWS_PAGE, rowsDoc } from './fixtures.ts';
import {
  AC, DOC, REPO, Script, TIMEOUT, inconclusive, judge, lane, loadNow, presented, putEvidence, releaseBin, runShow, scenario, solidAtlas, timingProblem,
  toPanel, useTemp, viewOf, type JsonObject, type Load, type Panel, type Pt,
} from './helpers.ts';

const ID = AC[4];
const CRITERION = '#2395.425fda9c';
const FILE = 'tests/acceptance/2395/ac4-budget.test.ts';
const TASK = { id: 'canvas-row-hit', command: ['node', 'benchmarks/canvas.mjs', 'row-hit'], targets: { row_hit_ms: 2 } };
const PRESSES = 40;
const D = DOC(1);
const PANELS: Panel[] = [{ doc: D, rect: [0, 0, ROWS_PAGE[0] * 2, ROWS_PAGE[1] * 2] }];
const temp = useTemp();

function wallMs(bin: string, presses: number, what: string): number {
  const ev = temp();
  const doc = rowsDoc(putEvidence(ev, solidAtlas([4, 8], [[64, 112, 72], [236, 196, 64]])));
  const first = new Script();
  first.present(D, doc);
  const scope = first.scope('p1');
  const view = viewOf(runShow(bin, scenario(ev, PANELS, first.calls), `${what}: the scope`)[scope]!, 'panel p1');
  const s = new Script();
  const shown = s.present(D, doc);
  s.scope('p1');
  for (let k = 0; k < presses; k++) s.click('p1', toPanel(view, [20 + 9 * (k % 40), 30 + 7 * (k % 50)] as Pt));
  const started = performance.now();
  const r = runShow(bin, scenario(ev, PANELS, s.calls), what);
  const took = performance.now() - started;
  presented(r[shown]! as JsonObject, `${what}: the 10,000 rows`);
  return took;
}

describe(`${ID} the budget of a press over 10,000 rows`, () => {
  it(`${ID} budgets.json holds the task canvas-row-hit with the issue's 2 ms, compared with the merge base at the lane's margin so a document with no row set gains no work, it passes the lane's validator, and lanes.mjs times this file`, async () => {
    const current = JSON.parse(readFileSync(join(REPO, 'benchmarks', 'budgets.json'), 'utf8')) as { tasks: JsonObject[] };
    const entry = current.tasks.find((t) => t['id'] === TASK.id);
    expect(entry, `benchmarks/budgets.json has the task ${TASK.id}`).toBeDefined();
    expect(entry!['command'], `${TASK.id} runs its mode of the canvas bench`).toEqual(TASK.command);
    expect(entry!['targets'], `${TASK.id} holds the issue's number`).toEqual(TASK.targets);
    expect(entry!['margin'], `${TASK.id} compares with the merge base at the lane's margin`).toBe(0.5);
    expect(entry!['criteria'], `${TASK.id} names this criterion, so the budget window measures it`).toContain(CRITERION);
    expect(String(entry!['initialReason']), `${TASK.id} says why, naming #2395`).toMatch(/#2395\b/);
    const mergeBase = spawnSync('git', ['merge-base', 'HEAD', 'origin/main'], { cwd: REPO, encoding: 'utf8' });
    expect(mergeBase.status, `git merge-base HEAD origin/main: ${mergeBase.stderr}`).toBe(0);
    const base = spawnSync('git', ['show', `${mergeBase.stdout.trim()}:benchmarks/budgets.json`], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    expect(base.status, `the merge base's benchmarks/budgets.json: ${base.stderr}`).toBe(0);
    expect(lane('b.validateBudgets(input.current, input.base); return "valid";', { current: current as unknown as JsonObject, base: JSON.parse(base.stdout) as JsonObject }), 'the lane\'s validator accepts budgets.json against the merge base\'s').toBe('valid');
    const lanes = (await import(join(REPO, 'scripts', 'lanes.mjs'))) as { timed: string[] };
    expect(lanes.timed, `scripts/lanes.mjs runs ${FILE} as a timed file`).toContain(FILE);
  }, TIMEOUT);

  it(`${ID} a press over a set of 10,000 rows is hit-tested in under 2 ms, in five runs`, () => {
    const problem = timingProblem();
    if (problem) inconclusive(`a press's hit test counts only on a reference Mac at rest: ${problem}`);
    const bin = releaseBin('deep-show');
    wallMs(bin, PRESSES, 'AC4 the warm-up');
    const once = (k: number): { ms: number; load: Load } => {
      const start = loadNow();
      const pressed = wallMs(bin, PRESSES, `AC4 run ${k}, the presses`);
      const still = wallMs(bin, 0, `AC4 run ${k}, no press`);
      return { ms: Math.max(0, pressed - still) / (2 * PRESSES), load: { start, end: loadNow() } };
    };
    const runs = [1, 2, 3, 4, 5].map(once);
    judge(`${ID} a press or release over 10,000 rows (ms each)`, TASK.targets.row_hit_ms, runs.map((r) => r.ms), runs.map((r) => r.load));
  }, 4 * TIMEOUT);
});
