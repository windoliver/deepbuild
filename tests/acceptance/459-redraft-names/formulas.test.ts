import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  AC, FORMULAS, REPO, TIMEOUT, arr, blocked, buildDeepShow, commitId, isObject, obj, quickWorld, rowOf, runLane, shippedFixture,
  shippedSuite, show, writeQuickSuite, type JsonObject, type JsonValue,
} from './helpers.ts';

interface FormulaFile { tolerance: number; source: string; input: (random: () => number) => JsonValue; reference: (input: JsonValue) => number[] }

const fixtureName = (formula: string): string => `parity/formula/${formula}.formula`;

async function formulaFile(formula: string): Promise<FormulaFile> {
  const path = join(REPO, 'parity', 'formulas', `${formula}.mjs`);
  expect(existsSync(path), `parity/formulas/${formula}.mjs exists`).toBe(true);
  const module = (await import(pathToFileURL(path).href)) as FormulaFile;
  expect(typeof module.tolerance === 'number' && module.tolerance > 0, `${formula} states a positive tolerance`).toBe(true);
  expect(typeof module.source === 'string' && module.source.length > 0, `${formula} names its source`).toBe(true);
  expect(typeof module.input === 'function' && typeof module.reference === 'function', `${formula} exports input and reference`).toBe(true);
  return module;
}

function shippedFormulas(shipped: JsonObject): JsonObject[] {
  return FORMULAS.map((formula) => {
    const fixture = shippedFixture(shipped, fixtureName(formula));
    expect(fixture['lanes'], fixtureName(formula)).toEqual(['quick']);
    expect(arr(fixture['twins'], `${fixtureName(formula)}'s twins`), fixtureName(formula)).toContainEqual({ name: 'shifted', shift: true });
    return fixture;
  });
}

async function formulaFiles(): Promise<Map<string, FormulaFile>> {
  return new Map(await Promise.all(FORMULAS.map(async (f) => [f, await formulaFile(f)] as const)));
}
function fileOf(files: Map<string, FormulaFile>, formula: string): FormulaFile {
  const file = files.get(formula);
  if (!file) throw new Error(`no formula file read for ${formula}`);
  return file;
}

const numbersIn = (text: string): number[] => (text.match(/-?\d+(?:\.\d+)?(?:e[-+]?\d+)?/gi) ?? []).map(Number);
const namesNumber = (text: string, value: number): boolean => numbersIn(text).some((n) => Math.abs(n - value) <= 1e-6 * Math.abs(value));
const sameNumbers = (a: JsonValue | undefined, b: number[]): boolean =>
  Array.isArray(a) && a.length === b.length && a.every((v, i) => typeof v === 'number' && Math.abs(v - (b[i] ?? NaN)) <= 1e-9 * Math.max(1, Math.abs(b[i] ?? NaN)));

function blockedRows(record: JsonObject): string[] {
  return FORMULAS.map((f) => rowOf(record, fixtureName(f))).filter((row) => row['verdict'] === 'BLOCKED').map((row) => `${String(row['fixture'])}: ${String(row['reason'])}`);
}

describe(`${AC[4]} each reference formula matches our implementation within the tolerance its file states, and only your decision loosens it`, () => {
  it(`${AC[4]} in the quick lane with no outside tool installed, each formula matches ours on 1,000 seeded inputs within its file's tolerance, pinned at its first run, and its shifted twin fails`, async () => {
    const shipped = shippedSuite();
    const fixtures = shippedFormulas(shipped);
    const files = await formulaFiles();
    buildDeepShow();
    const w = quickWorld(shipped, fixtures);
    const record = runLane(w, 'quick', { commit: commitId(11) });
    const unrun = blockedRows(record);
    for (const formula of FORMULAS) {
      const row = rowOf(record, fixtureName(formula));
      if (row['verdict'] === 'BLOCKED') continue;
      const { tolerance, reference } = fileOf(files, formula);
      expect(row['verdict'], show(row, 2000)).toBe('PASS');
      const measured = obj(row['formula'], `${fixtureName(formula)}'s formula field`);
      expect({ name: measured['name'], tolerance: measured['tolerance'], pinned: measured['pinned'], inputs: measured['inputs'] }, show(measured)).toEqual({ name: formula, tolerance, pinned: tolerance, inputs: 1000 });
      expect(typeof measured['seed'] === 'number' || typeof measured['seed'] === 'string', `${formula} records its seed: ${show(measured)}`).toBe(true);
      const maxError = measured['max_error'];
      expect(typeof maxError === 'number' && maxError <= tolerance, `${formula}'s max_error is within ${tolerance}: ${show(measured)}`).toBe(true);
      const worst = obj(measured['worst'], `${formula}'s worst input`);
      const expected = reference(worst['input'] as JsonValue);
      expect(sameNumbers(worst['reference'], expected), `${formula}'s worst reference is the formula file's reference of its input: ${show(worst)}`).toBe(true);
      const ours = arr(worst['ours'], `${formula}'s worst ours`) as number[];
      const largest = Math.max(...ours.map((v, i) => Math.abs(v - (expected[i] ?? NaN))));
      expect(Math.abs(largest - (maxError as number)) <= 1e-9 * Math.max(1, largest), `${formula}'s max_error is its worst input's error ${largest}: ${show(measured)}`).toBe(true);
      expect(arr(row['twins'], `${formula}'s twins`).map((t) => obj(t, 'a twin')).map((t) => [t['name'], t['verdict']]), formula).toContainEqual(['shifted', 'FAIL']);
    }
    if (unrun.length) blocked(`these formulas didn't run here: ${unrun.join('; ')}`);
  }, TIMEOUT);

  it(`${AC[4]} a planted run that widens each formula's tolerance tenfold is INVALID tolerance_widened, naming the formula and both tolerances, unless the suite's decisions name that formula and tolerance`, async () => {
    const shipped = shippedSuite();
    const fixtures = shippedFormulas(shipped);
    const files = await formulaFiles();
    buildDeepShow();
    const w = quickWorld(shipped, fixtures);
    const pinned = runLane(w, 'quick', { commit: commitId(21) });
    const unrun = blockedRows(pinned);

    const widened = runLane(w, 'quick', { commit: commitId(22), planted: 'widens_tolerance' });
    for (const formula of FORMULAS) {
      const row = rowOf(widened, fixtureName(formula));
      if (unrun.some((u) => u.startsWith(fixtureName(formula)))) continue;
      const reason = String(row['reason'] ?? '');
      expect(row['verdict'], show(row, 2000)).toBe('INVALID');
      expect(reason.startsWith('tolerance_widened') && reason.includes(formula), `the reason begins tolerance_widened and names ${formula}: ${reason}`).toBe(true);
      const { tolerance } = fileOf(files, formula);
      expect(namesNumber(reason, tolerance) && namesNumber(reason, 10 * tolerance), `the reason names ${tolerance} and ${10 * tolerance}: ${reason}`).toBe(true);
    }

    const exposure = fileOf(files, 'exposure').tolerance;
    writeQuickSuite(w, shipped, fixtures, { decisions: [{ formula: 'exposure', tolerance: 10 * exposure }] });
    const decided = runLane(w, 'quick', { commit: commitId(23), planted: 'widens_tolerance' });
    const exposureRow = rowOf(decided, fixtureName('exposure'));
    expect(String(exposureRow['reason'] ?? ''), `your decision loosens exposure's tolerance: ${show(exposureRow, 2000)}`).not.toMatch(/^tolerance_widened/);
    const decidedTolerance = isObject(exposureRow['formula']) ? exposureRow['formula']['tolerance'] : undefined;
    expect(typeof decidedTolerance === 'number' && Math.abs(decidedTolerance - 10 * exposure) <= 1e-9 * 10 * exposure, `exposure ran at the decided tolerance: ${show(exposureRow, 2000)}`).toBe(true);
    for (const formula of FORMULAS.filter((f) => f !== 'exposure' && !unrun.some((u) => u.startsWith(fixtureName(f))))) {
      const row = rowOf(decided, fixtureName(formula));
      expect(row['verdict'] === 'INVALID' && String(row['reason'] ?? '').startsWith('tolerance_widened'), `a decision on exposure loosens no other formula: ${show(row, 1500)}`).toBe(true);
    }
    if (unrun.length) blocked(`these formulas didn't run here: ${unrun.join('; ')}`);
  }, TIMEOUT);
});
