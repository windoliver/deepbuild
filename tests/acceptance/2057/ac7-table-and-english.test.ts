import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, REPO, TIMEOUT, binOf, markFailures, none, numbersDoc, prebuild, rebuildTable, sha256, show, shownIn, str, useTemp, type Expected, type NumberCase, type Rebuild,
} from './helpers.ts';

prebuild();
const temp = useTemp();
const RELEASE = '48.2';
const PLANTED_ROW = 'cldr_table_de_row_edited';

function rebuilt(run: Rebuild, what: string): void {
  if (run.status === 2) throw Error(`BLOCKED: ${what}: the release's files could not be had (${run.stderr.slice(-800)}); this is not a pass`);
  expect(run.report, `${what}: scripts/cldr-number-marks.mjs --check prints one JSON report line; stdout ${run.stdout.slice(-800)}; stderr ${run.stderr.slice(-800)}`).toBeDefined();
}

describe(`${AC[7]} the CLDR number table rebuilds to its checked-in bytes`, () => {
  it(`${AC[7]} rebuilding the table from the release's files gives the checked-in bytes, whose header names the release and its sources' sha256`, () => {
    const run = rebuildTable([]);
    rebuilt(run, 'AC7 the rebuild');
    const report = run.report!;
    const table = str(report['table'], 'AC7 the report\'s table path');
    const path = join(REPO, table);
    expect(existsSync(path), `AC7 the checked-in table ${table} exists`).toBe(true);
    const tracked = spawnSync('git', ['ls-files', '--error-unmatch', table], { cwd: REPO, encoding: 'utf8' });
    expect(tracked.status, `AC7 ${table} is checked in`).toBe(0);
    const bytes = readFileSync(path);
    expect([run.status, report['same'], report['differs']], `AC7 the rebuild gives the checked-in bytes: ${show(report)}`).toEqual([0, true, []]);
    expect(report['sha256'], `AC7 the rebuild's hash is the checked-in table's`).toBe(sha256(bytes));
    const header = bytes.toString('utf8').split('\n').slice(0, 20).join('\n');
    expect(header, `AC7 the table's header names CLDR ${RELEASE}`).toContain(RELEASE);
    expect(header, 'AC7 the table\'s header carries the sha256 of its source files').toMatch(/\b[0-9a-f]{64}\b/);
  }, TIMEOUT);
  it(`${AC[7]} a planted hand edit of the de row fails the rebuild check, naming de`, () => {
    const run = rebuildTable(['--planted', PLANTED_ROW]);
    rebuilt(run, `AC7 the rebuild against planted ${PLANTED_ROW}`);
    expect([run.status, run.report!['same']], `AC7 planted ${PLANTED_ROW}: the check fails: ${show(run.report)}`).toEqual([1, false]);
    expect(run.report!['differs'], `AC7 planted ${PLANTED_ROW}: the check names de and only de`).toEqual(['de']);
  }, TIMEOUT);
});

const FIXED: [number, NumberCase['format'], string][] = [
  [0, { precision: 0 }, '0'],
  [12345.6, { precision: 1, group: 'none' }, '12345.6'],
  [999, { precision: 0 }, '999'],
  [1000, { precision: 0 }, '1,000'],
  [1234.5, { precision: 1 }, '1,234.5'],
  [12345.6, { precision: 1, sign: 'always' }, '+12,345.6'],
  [1234567.8, { precision: 1, group: 'locale' }, '1,234,567.8'],
  [0.25, { precision: 2 }, '0.25'],
  [-42.5, { precision: 1 }, '−42.5'],
  [987654321, { precision: 0 }, '987,654,321'],
];
const PERCENT: [number, NumberCase['format'], string][] = [
  [0.25, { precision: 0 }, '25%'],
  [0, { precision: 0 }, '0%'],
  [1, { precision: 0 }, '100%'],
  [0.5, { precision: 1 }, '50.0%'],
  [12.34, { precision: 0 }, '1,234%'],
  [0.125, { precision: 1 }, '12.5%'],
  [0.003, { precision: 1 }, '0.3%'],
  [-0.25, { precision: 0 }, '−25%'],
  [2.5, { precision: 0 }, '250%'],
  [0.999, { precision: 1 }, '99.9%'],
];
const COMPACT: [number, NumberCase['format'], string][] = [
  [999, {}, '999'],
  [1000, { precision: 1 }, '1.0K'],
  [1500, { precision: 1 }, '1.5K'],
  [12345, { precision: 1 }, '12.3K'],
  [999999, { precision: 1 }, '1.0M'],
  [2500000, { precision: 1 }, '2.5M'],
  [3e9, { precision: 0 }, '3B'],
  [4.2e12, { precision: 1 }, '4.2T'],
  [1234, { precision: 2 }, '1.23K'],
  [0.5, { precision: 1 }, '0.5'],
];
const DURATION: [number, NumberCase['format'], string][] = [
  [0.25, {}, '250 ms'],
  [1500, { unit: 'ms' }, '1.5 s'],
  [1.5, {}, '1.5 s'],
  [2, {}, '2 s'],
  [59.9, {}, '59.9 s'],
  [60, {}, '1 min 00 s'],
  [125, {}, '2 min 05 s'],
  [3599, {}, '59 min 59 s'],
  [3600, {}, '1 h 00 min'],
  [7384, {}, '2 h 03 min'],
];
const NOTATIONS = { fixed: FIXED, percent: PERCENT, compact: COMPACT, duration: DURATION };
const FORTY = Object.entries(NOTATIONS).flatMap(([notation, rows]) =>
  rows.map(([value, format, text], i) => ({ id: `${notation}${i}`, value, format: { ...format, notation }, text })));

describe(`${AC[7]} English output doesn't change by a byte`, () => {
  it(`${AC[7]} the English strings of 40 numbers across the fixed, percent, compact and duration notations are byte-identical to the merge base's`, () => {
    expect(FORTY.length).toBe(40);
    const doc = numbersDoc('english-forty', FORTY.map(({ id, value, format }) => ({ id, value, format })));
    const shown = shownIn(binOf(), temp(), doc, ['en'], 'AC7 the forty English numbers');
    const expected: Expected[] = FORTY.map(({ id, text }) => ({ locale: 'en', id, text }));
    none(markFailures(shown, expected), 'AC7 the forty English numbers against the merge base\'s strings');
  }, TIMEOUT);
});
