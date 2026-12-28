import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { AC5, FIXTURES, MINUTE, NODE, REPO, blocked, cleanup, makeWorld, parsed, plantedFailure, requireWindows, run, shown } from './helpers.ts';

afterEach(cleanup, 3 * MINUTE);

const UNRUN = ['INCONCLUSIVE', 'BLOCKED'];

async function neitherStandsIn(merge: 'mergeRecords' | 'reads-each-record-alone'): Promise<void> {
  requireWindows();
  const w = makeWorld();
  const merged = await run(NODE, [join(FIXTURES, 'merge-records.mjs'), w.dir, merge], { env: w.env, cwd: REPO, ms: 3 * MINUTE });
  const states = parsed(merged.stdout.trim().split('\n').at(-1) ?? '');
  if (merged.code !== 0 || !states) return blocked(`scripts/lanes.mjs wrote and merged no lane records under the test's home: ${shown(merged)}`);
  const stoodIn = [
    ...(UNRUN.includes(String(states.macOnly)) ? [] : [`a Mac's PASS of the unit lane, with no record from a Windows machine, read ${String(states.macOnly)} on Windows' behalf`]),
    ...(UNRUN.includes(String(states.windowsOnly)) ? [] : [`a Windows machine's PASS of the unit lane, with no record from a Mac, read ${String(states.windowsOnly)} on the Mac's behalf`]),
  ];
  expect(stoodIn.length, `${AC5} merged on a Windows machine by ${merge}, a record of one platform stood in for the other's: ${stoodIn.join('; ')}`).toBe(0);
  expect(states.both, `${AC5} a lane both a Mac and a Windows machine ran and passed reads PASS: a merge that passes nothing proves nothing`).toBe('PASS');
}

describe(`${AC5} A Windows run of a check never reads PASS on a Mac's behalf, or the reverse`, () => {
  it(`${AC5} on a Windows machine, scripts/lanes.mjs's mergeRecords reads a lane only a Mac passed, and a lane only a Windows machine passed, as INCONCLUSIVE or BLOCKED, and a lane both passed as PASS`, () => neitherStandsIn('mergeRecords'), 5 * MINUTE);

  it(`${AC5} (wrong program) a merge that reads each record's own state, whatever platform wrote it, fails, naming the Mac's PASS read on Windows' behalf and the reverse`, async () => {
    expect(await plantedFailure(() => neitherStandsIn('reads-each-record-alone'))).toMatch(/a Mac's PASS of the unit lane, with no record from a Windows machine, read PASS on Windows' behalf; a Windows machine's PASS of the unit lane, with no record from a Mac, read PASS on the Mac's behalf/);
  }, 5 * MINUTE);
});
