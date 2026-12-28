import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AC, FORMULAS, REPO, TIMEOUT, arr, blocked, buildDeepShow, commitNumber, isObject, obj, rowOf, runLane, show, shippedLane, shippedSuite, world, type JsonObject, type JsonValue, type World } from './helpers.ts';

interface Formula { tolerance: number; source: string; input: (random: () => number) => JsonValue; reference: (input: JsonValue) => number[] }

async function formulaFile(name: string): Promise<Formula> {
  const path = join(REPO, 'parity', 'formulas', `${name}.mjs`);
  expect(existsSync(path), `parity/formulas/${name}.mjs is in the checkout`).toBe(true);
  const formula = (await import(pathToFileURL(path).href)) as Formula;
  expect(typeof formula.tolerance === 'number' && formula.tolerance > 0, `${name}'s tolerance is a positive number (${String(formula.tolerance)})`).toBe(true);
  expect(typeof formula.source === 'string' && formula.source.length > 0, `${name} states its source`).toBe(true);
  expect(typeof formula.input, `${name} exports input(random)`).toBe('function');
  expect(typeof formula.reference, `${name} exports reference(input)`).toBe('function');
  return formula;
}

function formulaFixtures(): JsonObject[] {
  const fixtures = arr(shippedSuite()['fixtures'], 'the shipped fixtures').filter((f): f is JsonObject => isObject(f) && String(f['name']).startsWith('parity/formula/'));
  expect(fixtures.map((f) => f['name']).sort(), 'the shipped suite has one formula fixture per reference formula').toEqual(FORMULAS.map((name) => `parity/formula/${name}`).sort());
  for (const f of fixtures) {
    expect(f['lanes'], `${String(f['name'])} runs in the quick lane`).toEqual(['quick']);
    expect(arr(f['twins'], 'twins'), `${String(f['name'])} has the shifted twin`).toContainEqual({ name: 'shifted', shift: true });
  }
  return fixtures;
}

function writeFormulaSuite(w: World, fixtures: JsonObject[], decisions: JsonObject[] = []): void {
  writeFileSync(w.suite, JSON.stringify({ lanes: { quick: shippedLane('quick') }, fixtures, waivers: [], expected_failures: [], ...(decisions.length ? { decisions } : {}) }, null, 2));
}

function formulaRow(record: JsonObject, name: string): { row: JsonObject; formula: JsonObject } {
  const row = rowOf(record, `parity/formula/${name}`);
  if (name === 'ltc-edge' && row['verdict'] === 'BLOCKED' && /adapter/i.test(String(row['reason']))) blocked(`ltc-edge needs a GPU adapter here: ${String(row['reason'])}`);
  return { row, formula: obj(row['formula'], `the formula field of ${name}'s row (${show(row, 800)})`) };
}

const largestGap = (ours: number[], reference: number[]): number => Math.max(...ours.map((value, i) => Math.abs(value - reference[i]!)));

describe(`${AC[4]} each reference formula matches our implementation within the tolerance its file states, on 1,000 seeded inputs in the quick lane`, () => {
  it(`${AC[4]} with no outside tool installed, every formula fixture passes within its file's tolerance on 1,000 seeded inputs, pinned at its first run, and its shifted twin fails`, async () => {
    const files = new Map(await Promise.all(FORMULAS.map(async (name) => [name, await formulaFile(name)] as const)));
    const w = world();
    writeFormulaSuite(w, formulaFixtures());
    buildDeepShow();
    const record = runLane(w, 'quick', commitNumber(1));
    for (const name of FORMULAS) {
      const file = files.get(name)!;
      const { row, formula } = formulaRow(record, name);
      expect(row['verdict'], `${name} passes (${show(row, 800)})`).toBe('PASS');
      expect({ name: formula['name'], tolerance: formula['tolerance'], pinned: formula['pinned'], inputs: formula['inputs'] }, `${name}'s formula field`).toEqual({ name, tolerance: file.tolerance, pinned: file.tolerance, inputs: 1000 });
      expect(formula['seed'] ?? null, `${name}'s formula field names its seed`).not.toBeNull();
      const maxError = formula['max_error'] as number;
      expect(maxError, `${name}'s largest error is within its tolerance`).toBeLessThanOrEqual(file.tolerance);
      const worst = obj(formula['worst'], `${name}'s worst input`);
      const ours = arr(worst['ours'], `${name}'s worst ours`) as number[];
      const reference = arr(worst['reference'], `${name}'s worst reference`) as number[];
      const recomputed = file.reference(worst['input'] as JsonValue);
      expect(reference.length, `${name}'s worst reference has the formula file's outputs`).toBe(recomputed.length);
      recomputed.forEach((value, i) => expect(Math.abs(reference[i]! - value), `${name}'s worst reference[${i}] is what parity/formulas/${name}.mjs computes`).toBeLessThanOrEqual(1e-12 * Math.max(1, Math.abs(value))));
      expect(Math.abs(largestGap(ours, reference) - maxError), `${name}'s max_error is its worst input's largest gap`).toBeLessThanOrEqual(1e-12 * Math.max(1, maxError));
      const twins = arr(row['twins'], `${name}'s twins`);
      expect(twins.find((t) => isObject(t) && t['name'] === 'shifted'), `${name}'s shifted twin fails`).toMatchObject({ name: 'shifted', verdict: 'FAIL' });
    }
  }, TIMEOUT);

  it(`${AC[4]} a planted run that widens a pinned tolerance is INVALID naming the formula and both tolerances, unless your decision names the wider tolerance`, async () => {
    const files = new Map(await Promise.all(FORMULAS.map(async (name) => [name, await formulaFile(name)] as const)));
    const w = world();
    const fixtures = formulaFixtures();
    writeFormulaSuite(w, fixtures);
    buildDeepShow();
    const first = runLane(w, 'quick', commitNumber(2));
    for (const name of FORMULAS) expect(formulaRow(first, name).formula['pinned'], `${name}'s first run pins its file's tolerance`).toBe(files.get(name)!.tolerance);

    const widened = runLane(w, 'quick', commitNumber(3), 'widens_tolerance');
    const wider = new Map<string, JsonObject>();
    for (const name of FORMULAS) {
      const file = files.get(name)!;
      const { row, formula } = formulaRow(widened, name);
      wider.set(name, formula);
      const tolerance = formula['tolerance'] as number;
      expect(formula['pinned'], `${name} stays pinned at its file's tolerance`).toBe(file.tolerance);
      expect(Math.abs(tolerance - 10 * file.tolerance), `${name}'s planted run is at ten times its tolerance (${String(tolerance)})`).toBeLessThanOrEqual(1e-9 * 10 * file.tolerance);
      expect(row['verdict'], `${name}'s widened run is refused (${show(row, 800)})`).toBe('INVALID');
      const reason = String(row['reason']);
      expect(reason.startsWith('tolerance_widened'), `${name}'s reason begins tolerance_widened: ${reason}`).toBe(true);
      for (const named of [name, String(file.tolerance), String(tolerance)]) expect(reason, `${name}'s reason names ${named}`).toContain(named);
    }

    const decided = wider.get('exposure')!;
    writeFormulaSuite(w, fixtures, [{ formula: decided['name'] as string, tolerance: decided['tolerance'] as number }]);
    const afterDecision = runLane(w, 'quick', commitNumber(4), 'widens_tolerance');
    expect(formulaRow(afterDecision, 'exposure').row['verdict'], 'your decision loosens exposure\'s tolerance, so its widened run passes').toBe('PASS');
    for (const name of FORMULAS.filter((n) => n !== 'exposure')) {
      const { row } = formulaRow(afterDecision, name);
      expect(row['verdict'], `${name}, which no decision names, stays refused (${show(row, 800)})`).toBe('INVALID');
      expect(String(row['reason']).startsWith('tolerance_widened'), `${name}'s reason begins tolerance_widened: ${String(row['reason'])}`).toBe(true);
    }
  }, TIMEOUT);
});
