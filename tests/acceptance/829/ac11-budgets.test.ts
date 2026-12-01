import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { fortyCards, rowOfTents } from './cards.ts';
import {
  REPO, arr, dieline, docId, fmt, foldCheck, inconclusive, isObject, judgeLimit, load, none, num, obj, passes, popupDocument, presented, receiptOf, rowOf, run, scenario, show, timingOf,
  timingProblem, useShow, validateBudgets, verdict, type JsonObject,
} from './helpers.ts';

const AC11 = 'AC11 #829.bc21281b';
const ID = '#829.bc21281b';
const bins = useShow();
const TASK = 'popup-fold-and-dieline';
const FOLD_CHECK_MS = 2_000;
const EXPORT_S = 10;
const [TEN, BOOK] = [docId(1), docId(2)];

function reading(bin: string): { checkMs: number; exportS: number } {
  const evidence = bins.folder();
  const ten = popupDocument('A spread with ten cards', [rowOfTents('ten', 10, 0.15)], evidence);
  const forty = popupDocument('A six-spread book with 40 cards', fortyCards(), evidence);
  const [shownTen, judged, shownBook, exported] = run(bin, scenario(evidence, [TEN, BOOK], [
    show(TEN, ten.document), verdict(1), show(BOOK, forty.document), dieline(BOOK, join(bins.folder(), 'book.pdf')),
  ], [{ doc: TEN, check: foldCheck(ten) }]), 'the ten-card spread and the 40-card book');
  presented(shownTen!, 'the spread with ten cards');
  const row = rowOf(judged!, 1, 'the spread with ten cards');
  none(passes(row, 'the fold check of the spread with ten cards'), 'the ten cards fold flat, so the time is a whole check\'s');
  const checkMs = timingOf(row, 'check_ms');
  expect(checkMs, 'the fold check reports timing.check_ms').not.toBeNull();
  presented(shownBook!, 'the six-spread book');
  const receipt = receiptOf(exported!, 'the 40-card book\'s export');
  expect(receipt.sheets.reduce((count, sheet) => count + sheet.pieces.length, 0), 'the export lays out all 40 cards').toBe(40);
  const exportS = num(obj(receipt.raw['timing'], 'receipt.timing')['wall'], 'receipt.timing.wall, in seconds');
  return { checkMs: checkMs!, exportS };
}

describe(`${AC11} the fold check's and the dieline export's budgets`, () => {
  it(`${AC11} the fold check on a spread with ten cards runs in under 2 s and a six-spread book with 40 cards exports in under 10 s, recorded against the merge base and judged on the reference Mac`, async () => {
    expect([rowOfTents('ten', 10).cards.length, fortyCards().length, fortyCards().reduce((count, s) => count + s.cards.length, 0)], 'the fixtures: ten cards on one spread; six spreads holding 40 cards').toEqual([10, 6, 40]);
    const once = reading(bins.debug());

    const current = JSON.parse(readFileSync(join(REPO, 'benchmarks', 'budgets.json'), 'utf8')) as JsonObject;
    const task = arr(current['tasks'], 'budgets.json: tasks').filter(isObject).find((t) => t['id'] === TASK);
    expect(task, `benchmarks/budgets.json has the task ${TASK}`).toBeDefined();
    expect(task!['margin'], `${TASK} compares with the merge base at the lane's margin`).toBe(0.5);
    expect(task!['criteria'], `${TASK} names this criterion, so the budget window measures it`).toContain(ID);
    expect(String(task!['initialReason']), `${TASK} says why, naming #829`).toMatch(/#829\b/);
    const mergeBase = spawnSync('git', ['merge-base', 'HEAD', 'origin/main'], { cwd: REPO, encoding: 'utf8' });
    expect(mergeBase.status, `git merge-base HEAD origin/main: ${mergeBase.stderr}`).toBe(0);
    const base = spawnSync('git', ['show', `${mergeBase.stdout.trim()}:benchmarks/budgets.json`], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    expect(base.status, `the merge base's benchmarks/budgets.json: ${base.stderr}`).toBe(0);
    await expect(validateBudgets(current, JSON.parse(base.stdout) as JsonObject), 'the lane\'s validator accepts budgets.json against the merge base\'s').resolves.toBeUndefined();

    const said = `the fold check on ten cards took ${fmt(once.checkMs)} ms (limit ${FOLD_CHECK_MS}) and the 40-card book exported in ${fmt(once.exportS)} s (limit ${EXPORT_S})`;
    const problem = await timingProblem();
    if (problem) inconclusive(`one reading, debug build, load ${fmt(load())}: ${said}; a timing is judged only on a reference Mac at rest: ${problem}`);
    const release = bins.release();
    reading(release);
    const runs: { checkMs: number; exportS: number }[] = [];
    const loads: { start: number; end: number }[] = [];
    for (let k = 0; k < 5; k++) {
      const start = load();
      runs.push(reading(release));
      loads.push({ start, end: load() });
    }
    console.log(`${ID} five release runs: fold check ${runs.map((r) => fmt(r.checkMs)).join(', ')} ms; export ${runs.map((r) => fmt(r.exportS)).join(', ')} s`);
    const verdicts = [await judgeLimit(FOLD_CHECK_MS, runs.map((r) => r.checkMs), loads), await judgeLimit(EXPORT_S, runs.map((r) => r.exportS), loads)];
    expect(verdicts.map((v) => v['status']), `the fold check against ${FOLD_CHECK_MS} ms and the export against ${EXPORT_S} s: ${JSON.stringify(verdicts)}`).not.toContain('FAIL');
    if (verdicts.some((v) => v['status'] !== 'PASS')) inconclusive(`the five runs at loads ${JSON.stringify(loads)}: ${JSON.stringify(verdicts)}`);
  });
});
