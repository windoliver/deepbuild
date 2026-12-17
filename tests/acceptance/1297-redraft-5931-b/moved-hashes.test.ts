import { describe, expect, it } from 'vitest';
import { inconclusive, none, requireMetal, useBuilds, useDir } from '../425/helpers.ts';
import { AC3, REPORT, misreported, readReport, recordedBeforeTheFix } from './helpers.ts';
import { draw422, draw424, draw425, fingerprintOfThisMachine } from './pictures.ts';

const bin = useBuilds(['default', 'test-meter']);
const dir = useDir();

describe(`${AC3} the report of moved hashes`, () => {
  it(`${AC3} every golden and taste picture of #422, #424 and #425, drawn now, is in ${REPORT} with the hash its issue held, the hash it draws and whether it moved`, () => {
    requireMetal();
    const out = dir();
    const report = readReport();
    const here = fingerprintOfThisMachine(bin('default'), out);
    if (JSON.stringify(here) !== JSON.stringify(report.fingerprint)) inconclusive(`${REPORT} holds the hashes drawn on ${JSON.stringify(report.fingerprint)}; this machine is ${JSON.stringify(here)}`);
    const recorded = recordedBeforeTheFix();
    const drawn = { ...draw422(bin('default'), out), ...draw424(bin('default'), out), ...draw425(bin, out) };
    expect(Object.keys(drawn).sort(), 'this run draws each picture the three issues hold by hash').toEqual(Object.keys(recorded).sort());
    console.log(`${AC3}: drawn now\n${Object.keys(drawn).sort().map((picture) => `  ${picture}  ${drawn[picture]}${drawn[picture] === recorded[picture] ? '' : '  moved'}`).join('\n')}`);
    none(misreported(report, recorded, drawn), `${REPORT} reports every picture as it is drawn`);
  }, 3_600_000);
});
