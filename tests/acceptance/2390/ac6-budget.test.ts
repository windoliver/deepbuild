import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { describe, expect, it } from 'vitest';
import { FIRST_PAGE, MANY_DOC, SET, manyCellAtlas, manyCellDocument } from './fixtures.ts';
import {
  AC, REPO, TIMEOUT, answerOf, cellsCall, inconclusive, lane, listProblems, loadNow, median, none, obj, pageOf, putEvidence, releaseBin, renderBackCall, repliesOf, scenario,
  show, snapshotOf, timingProblem, useBin, useTemp, type JsonObject, type Load, type Pt, type Shown,
} from './helpers.ts';
import { budgetsText, budgetsTextAt } from '../../../scripts/budget-tasks.mjs';

const ID = AC[6];
const TASK = { id: 'canvas-atlas-cells', command: ['node', 'benchmarks/canvas.mjs', 'atlas-cells'], targets: { cells_256_added_ms: 20, no_mode_cells_drawn: 0 } };
const LANE_MARGIN = 0.5;
const CALLS = 20;
const MODE_FIELDS = ['mode', 'drawn', 'cells', 'next'];
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
const bin = useBin('deep-show');
const temp = useTemp();
const WHAT = 'the first page of the 300-cell atlas';

const shownIn = (evidence: string): Shown[] => [{ doc: MANY_DOC, document: manyCellDocument(putEvidence(evidence, manyCellAtlas())) }];

function git(...args: string[]): string {
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')));
  const run = spawnSync('git', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env });
  expect(run.status, `git ${args.join(' ')}: ${run.stderr}`).toBe(0);
  return run.stdout;
}
function comparedCommit(): string {
  const base = git('merge-base', 'HEAD', 'origin/main').trim();
  return base === git('rev-parse', 'HEAD').trim() ? git('rev-parse', 'HEAD^1').trim() : base;
}
function mergeBaseRelease(): { sha: string; bin: string } {
  const sha = comparedCommit();
  const dir = join(REPO, 'target', 'acceptance-2390-base', sha.slice(0, 12));
  if (!existsSync(join(dir, '.exported'))) {
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    const tar = join(dir, '..', `${sha.slice(0, 12)}.tar`);
    git('archive', '--format=tar', '-o', tar, sha);
    const unpacked = spawnSync('tar', ['-xf', tar, '-C', dir], { encoding: 'utf8' });
    expect(unpacked.status, `the merge base ${sha.slice(0, 12)} unpacks into ${dir}: ${unpacked.stderr}`).toBe(0);
    rmSync(tar, { force: true });
    writeFileSync(join(dir, '.exported'), sha);
  }
  const args = ['build', '--locked', '--release', '--bin', 'deep-show'];
  const env: NodeJS.ProcessEnv = { ...process.env, CARGO_TARGET_DIR: join(dir, 'target'), ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}) };
  const built = spawnSync('cargo', args, { cwd: dir, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env });
  if (built.error) expect.fail(`BLOCKED: cargo could not run for the merge base (${built.error.message}); this is not a pass`);
  expect(built.status, `the merge base ${sha.slice(0, 12)}'s release deep-show builds in ${dir}: ${(built.stderr ?? '').slice(-3000)}`).toBe(0);
  return { sha, bin: join(dir, 'target', 'release', 'deep-show') };
}

function took(program: string, asks: JsonObject[], what: string): number {
  const evidence = temp();
  const staged = scenario(evidence, shownIn(evidence), asks);
  const start = performance.now();
  const answer = answerOf(program, staged, what);
  const wall = performance.now() - start;
  expect(answer.ok, `${what}: deep-show run answers the timed scenario: ${answer.said}`).toBe(true);
  expect(answer.replies.length, `${what}: one reply per call`).toBe(1 + asks.length);
  return wall;
}
const repeated = (call: JsonObject): JsonObject[] => Array.from({ length: CALLS }, () => call);
interface Reading { plain: number; load: Load }
function plainReading(program: string, size: Pt, what: string): Reading {
  const start = loadNow();
  const plain = took(program, repeated(renderBackCall(MANY_DOC, size)), `${what}: ${CALLS} render-backs with no mode`) / CALLS;
  return { plain, load: { start, end: loadNow() } };
}
function addedReading(program: string, size: Pt, what: string): Reading & { added: number } {
  const start = loadNow();
  const plain = took(program, repeated(renderBackCall(MANY_DOC, size)), `${what}: ${CALLS} render-backs with no mode`) / CALLS;
  const cells = took(program, repeated(cellsCall(MANY_DOC, SET)), `${what}: ${CALLS} replies of 256 cells`) / CALLS;
  return { plain, added: Math.max(0, cells - plain), load: { start, end: loadNow() } };
}
function plainReply(program: string, size: Pt, what: string): JsonObject {
  const evidence = temp();
  const [, reply] = repliesOf(program, evidence, shownIn(evidence), [renderBackCall(MANY_DOC, size)], what);
  return { snapshots: reply!['snapshots'] ?? null, visible: reply!['visible'] ?? null };
}
const verdictOf = (limit: number, runs: number[], loads: Load[]): JsonObject =>
  obj(lane('return b.judgeLimit({ limit: input.limit, runs: input.runs, fingerprint: b.fingerprint(), loads: input.loads });', { limit, runs, loads }), 'judgeLimit');

describe(`${ID} what a reply of 256 cells adds to a render-back snapshot, and a render-back with no mode beside the merge base's`, () => {
  it(`${ID} budgets.json holds the task canvas-atlas-cells with the issue's 20 ms and no cell drawn with no mode, naming this criterion, and passes the lane's validator against the merge base's`, () => {
    const current = JSON.parse(budgetsText(join(REPO, 'benchmarks', 'budgets.json'))) as { tasks: JsonObject[] };
    const task = current.tasks.find((t) => t['id'] === TASK.id);
    expect(task, `benchmarks/budgets.json has the task ${TASK.id}`).toBeDefined();
    expect(task!['command'], `${TASK.id} runs its mode of the canvas bench`).toEqual(TASK.command);
    expect(task!['targets'], `${TASK.id} holds the issue's numbers`).toEqual(TASK.targets);
    expect(task!['margin'], `${TASK.id} compares with the merge base at the lane's margin`).toBe(LANE_MARGIN);
    expect(task!['criteria'], `${TASK.id} names this criterion, so the budget window measures it`).toContain(ID);
    expect(String(task!['initialReason']), `${TASK.id} says why, naming #2390`).toMatch(/#2390\b/);
    const base = JSON.parse(budgetsTextAt(REPO, git('merge-base', 'HEAD', 'origin/main').trim())) as JsonObject;
    expect(lane('b.validateBudgets(input.current, input.base); return "valid";', { current: current as unknown as JsonObject, base }), 'the lane\'s validator accepts budgets.json against the merge base\'s').toBe('valid');
  }, TIMEOUT);

  it(`${ID} a reply of 256 cells adds under 20 ms to a render-back snapshot of the same size, and a render-back with no mode gains no work over the merge base's`, () => {
    const debug = bin();
    const evidence = temp();
    const [, cells] = repliesOf(debug, evidence, shownIn(evidence), [cellsCall(MANY_DOC, SET)], WHAT);
    const page = pageOf(cells!, evidence, WHAT);
    none(listProblems(page, FIRST_PAGE), `${WHAT}: the reply that is timed shows 256 cells`);
    const size: Pt = [page.picture.width, page.picture.height];
    const [, plain] = repliesOf(debug, evidence, shownIn(evidence), [renderBackCall(MANY_DOC, size)], `a render-back with no mode at ${size.join(' × ')} px`);
    const snapshot = snapshotOf(plain!, evidence, `a render-back with no mode at ${size.join(' × ')} px`);
    expect([snapshot.picture.width, snapshot.picture.height], 'the render-back with no mode gives a snapshot of the size of the 256 cells\' snapshot').toEqual(size);
    expect(MODE_FIELDS.filter((field) => plain![field] !== undefined), `a render-back with no mode carries none of the mode's reply fields: ${show(plain, 600)}`).toEqual([]);
    expect(snapshot.sha, 'the two timed sides draw two pictures, so the measure sees what it times').not.toBe(page.sha);

    const one = addedReading(debug, size, 'one reading, debug build');
    const said = `one reading, debug build, load ${one.load.start.toFixed(1)} to ${one.load.end.toFixed(1)}: a reply of 256 cells adds ${one.added.toFixed(2)} ms to a render-back snapshot of ${size.join(' × ')} px, which takes ${one.plain.toFixed(2)} ms (target ${TASK.targets.cells_256_added_ms} ms)`;
    console.log(`${ID} ${said}`);
    const problem = timingProblem();
    if (problem) inconclusive(`${said}; a budget is judged only on a reference Mac at rest, on release builds of the change and of the merge base, and neither was built or timed here: ${problem}`);

    const change = releaseBin('deep-show');
    const base = mergeBaseRelease();
    expect(plainReply(change, size, 'the change\'s render-back with no mode'), `a render-back with no mode answers the snapshot and the table the merge base ${base.sha.slice(0, 12)} answers`).toEqual(plainReply(base.bin, size, 'the merge base\'s render-back with no mode'));
    addedReading(change, size, 'warm-up, the change');
    plainReading(base.bin, size, 'warm-up, the merge base');
    const runs = [1, 2, 3, 4, 5].map((k) => {
      const first = k % 2 === 1;
      const before = first ? plainReading(base.bin, size, `run ${k}, the merge base`) : null;
      const here = addedReading(change, size, `run ${k}, the change`);
      const there = before ?? plainReading(base.bin, size, `run ${k}, the merge base`);
      return { added: here.added, gained: Math.max(0, here.plain - there.plain), base: there.plain, load: { start: Math.max(here.load.start, there.load.start), end: Math.max(here.load.end, there.load.end) } };
    });
    const loads = runs.map((run) => run.load);
    const verdicts = {
      'what a reply of 256 cells adds (ms)': verdictOf(TASK.targets.cells_256_added_ms, runs.map((run) => run.added), loads),
      'what a render-back with no mode gains over the merge base\'s (ms)': verdictOf(LANE_MARGIN * median(runs.map((run) => run.base)), runs.map((run) => run.gained), loads),
    };
    console.log(`${ID} five release runs against the merge base ${base.sha.slice(0, 12)}: ${JSON.stringify(verdicts)}`);
    for (const [name, verdict] of Object.entries(verdicts)) expect(verdict['status'], `${name}: ${JSON.stringify(verdict)}`).not.toBe('FAIL');
    const open = Object.entries(verdicts).filter(([, verdict]) => verdict['status'] !== 'PASS');
    if (open.length) inconclusive(`five release runs: ${JSON.stringify(Object.fromEntries(open))}`);
  }, 4 * TIMEOUT);
});
