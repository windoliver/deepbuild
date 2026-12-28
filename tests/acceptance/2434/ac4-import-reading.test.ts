import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  BOUND_SIN_COS_FEATURE, BY_ROW, CRITERIA, EIGHT, F32_SIN_FEATURE, NEVER, REMAINDERS, TIMEOUT, allowFileOf, allowRows, hostBinary, importReading,
  importedNames, mainUndefinedSymbols, mathImports, none, plantedTargetDir, prebuild, referenceMac, scratch, undefinedSymbols,
} from './helpers.ts';

prebuild();

const READING = CRITERIA[4];
const BOUND = CRITERIA[5];
const importedBy = (binary: string): string[] => mathImports(undefinedSymbols(binary));

function plantedImports(planted: string): { target: string; added: string[] } {
  referenceMac();
  const target = plantedTargetDir();
  const clean = importedBy(hostBinary());
  expect(clean.includes(planted), `the checkout's own build imports no ${planted}`).toBe(false);
  return { target, added: importedBy(join(target, 'debug', 'deep-physics')).filter((f) => !clean.includes(f)) };
}

describe(`${READING} scripts/physics-build.mjs reads the host binary's undefined symbols`, () => {
  it(`${READING} the reading passes this checkout's build, which imports none of the eight (${EIGHT.join(', ')}) nor any other trigonometric, exponential, logarithm or power function, each other math function it imports allowed by a row that says why; a binary that isn't there never passes`, () => {
    referenceMac();
    const binary = hostBinary();
    const reading = importReading();
    expect(reading.status, `node scripts/physics-build.mjs passes the checkout's build: ${reading.out.slice(-3000)}`).toBe(0);
    expect(/^PASS\b/m.test(reading.out) && reading.failed.length === 0, `it prints a PASS line and no FAIL line: ${reading.out.slice(-3000)}`).toBe(true);
    const symbols = undefinedSymbols(binary);
    const imported = mathImports(symbols);
    none(imported.filter((f) => EIGHT.includes(f)).map((f) => `the host binary imports ${f} from the system library`), 'none of the eight functions is imported');
    none(imported.filter((f) => NEVER.includes(f)).map((f) => `the host binary imports ${f} from the system library`), 'no trigonometric, exponential, logarithm or power function is imported');
    const rows = allowRows();
    none(rows.filter((r) => NEVER.includes(r.function)).map((r) => `a row allows ${r.function}, which no row can`), 'no row allows a function of those four families');
    none(imported.filter((f) => BY_ROW.includes(f) && !rows.some((r) => r.function === f)).map((f) => `${f} is imported and no row of scripts/physics-imports.json allows it`), 'every other math function the binary imports is allowed by a row that says why');
    none(rows.filter((r) => !importedNames(symbols).includes(r.function)).map((r) => `the row for ${r.function} is stale: the binary doesn't import it`), 'every row allows a function the binary imports');
    const absent = importReading([], { CARGO_TARGET_DIR: scratch('no-binary') });
    expect([absent.status === 0, /^PASS\b/m.test(absent.out)], `with no host binary to read the reading never passes: ${absent.out.slice(-3000)}`).toEqual([false, false]);
  }, TIMEOUT);

  it(`${READING} run on main's build, its undefined symbols as nm printed them at the base, the reading fails, naming acosf first and each of the eight`, () => {
    referenceMac();
    const symbols = mainUndefinedSymbols();
    const main = mathImports(readFileSync(symbols, 'utf8'));
    expect(EIGHT.filter((f) => !main.includes(f)), 'main\'s build imports each of the eight').toEqual([]);
    const reading = importReading(['--undefined', symbols]);
    expect([reading.status, /^PASS\b/m.test(reading.out)], `the reading fails main's build (exit 1, no PASS line): ${reading.out.slice(-3000)}`).toEqual([1, false]);
    expect(reading.failed[0], `the first FAIL line names acosf: ${reading.out.slice(-3000)}`).toBe('acosf');
    none(main.filter((f) => NEVER.includes(f) && !reading.failed.includes(f)).map((f) => `no FAIL line names ${f}`), 'each trigonometric, exponential, logarithm and power function main\'s build imports, the eight among them, is named on its own FAIL line');
  }, TIMEOUT);

  it(`${READING} a planted allow row for a function the binary no longer imports fails as stale, and the float remainder passes by its row alone`, () => {
    referenceMac();
    const rows = allowRows();
    const imported = importedBy(hostBinary());
    expect(imported.includes('acosf'), 'the binary no longer imports acosf').toBe(false);
    const stale = importReading(['--allow', allowFileOf([...rows, { function: 'acosf', why: 'planted: a row for a function the binary no longer imports' }], 'stale-row')]);
    expect(stale.status, `the planted row fails the reading (exit 1): ${stale.out.slice(-3000)}`).toBe(1);
    expect(stale.lineOf('acosf'), `the FAIL line names acosf and says its row is stale: ${stale.out.slice(-3000)}`).toMatch(/\bstale\b/);
    const remainders = imported.filter((f) => REMAINDERS.includes(f));
    if (remainders.length === 0) return;
    const unallowed = importReading(['--allow', allowFileOf(rows.filter((r) => !REMAINDERS.includes(r.function)), 'no-remainder-row')]);
    expect(unallowed.status, `without its row the float remainder fails the reading (exit 1): ${unallowed.out.slice(-3000)}`).toBe(1);
    none(remainders.filter((f) => !unallowed.failed.includes(f)).map((f) => `no FAIL line names ${f}`), 'the float remainder is allowed by its row alone: without the row its import fails, naming it');
  }, TIMEOUT);

  it(`${READING} a planted backend that calls f32::sin by method (--features ${F32_SIN_FEATURE}) fails the reading, naming sinf`, () => {
    const { target, added } = plantedImports('sinf');
    expect(added, 'the planted build imports sinf, which the checkout\'s own build doesn\'t').toContain('sinf');
    const reading = importReading([], { CARGO_TARGET_DIR: target });
    expect(reading.status, `the reading fails the planted build (exit 1): ${reading.out.slice(-3000)}`).toBe(1);
    expect(reading.failed, `a FAIL line names sinf: ${reading.out.slice(-3000)}`).toContain('sinf');
  }, TIMEOUT);
});

describe(`${BOUND} a planted bound.rs that calls the platform's sin_cos is caught by the import reading`, () => {
  it(`${BOUND} a planted bound.rs that turns degrees into a quaternion with the platform's sin_cos (--features ${BOUND_SIN_COS_FEATURE}) is caught by the import reading, naming sin`, () => {
    const { target, added } = plantedImports('sin');
    expect(added, 'the planted build imports sin, which the checkout\'s own build doesn\'t').toContain('sin');
    const reading = importReading([], { CARGO_TARGET_DIR: target });
    expect(reading.status, `the reading fails the planted build (exit 1): ${reading.out.slice(-3000)}`).toBe(1);
    expect(reading.failed, `a FAIL line names sin: ${reading.out.slice(-3000)}`).toContain('sin');
  }, TIMEOUT);
});
