import { isDeepStrictEqual } from 'node:util';
import { expect, it } from 'vitest';
import { inconclusive, requireMetal, sha256, useBuilds, useDir } from '../425/helpers.ts';
import { drawnHashes, fingerprintOfThisMachine } from './pictures.ts';
import { movedHashesReport, recordedHashes, tasteCallHeldFor425, tasteCallsBroughtFor425, whyNotItsOwnersCall } from './records.ts';

const bin = useBuilds(['default', 'test-meter']);
const dir = useDir();

const movedLine = (name: string, recorded: string | undefined, drawn: string): string => `${name}: recorded ${recorded}, drawn ${drawn}`;

it("AC3 #1297.a04bad6a every golden, taste and pixel hash of #422, #424 and #425 that moved is reported with the hash recorded and the hash drawn, and #425's TASTE.json holds its owner's call, not one #1297 re-recorded", () => {
  const recorded = recordedHashes();
  const held = tasteCallHeldFor425();
  const brought = tasteCallsBroughtFor425();
  const why = whyNotItsOwnersCall(held, brought);
  expect(why, why ?? '').toBeNull();

  const otherPictures = { ...held, screenshots: { ...held.screenshots, 'mesh-levels.png': sha256('the rock as another bias draws it') } };
  const calledAgain = { ...otherPictures, when: '2099-01-01T00:00:00Z' };
  const on = (message: string, call: typeof held) => whyNotItsOwnersCall(call, [{ message, call }, ...brought]);
  expect(on('The rock re-recorded as the new bias draws it', otherPictures), 'planted: new hashes under the old call').toContain('was re-recorded under the call of');
  expect(on('#1297: the rock re-recorded as the new bias draws it', calledAgain), "planted: #1297's own call").toContain("#1297's own change re-recorded");
  expect(on("#425 AC6: the taste call made again, after #1297's bias", calledAgain), "#425's owner makes the call again").toBeNull();

  requireMetal();
  const report = movedHashesReport();
  const machine = fingerprintOfThisMachine(bin('default'), dir());
  if (!isDeepStrictEqual(machine, report.fingerprint)) inconclusive(`the report was drawn on ${JSON.stringify(report.fingerprint)} and this machine is ${JSON.stringify(machine)}`);

  const drawn = drawnHashes(bin('default'), bin('test-meter'), dir());
  expect(Object.keys(drawn).sort(), 'every recorded picture is drawn').toEqual(Object.keys(recorded).sort());
  const moved = Object.entries(drawn).filter(([name, hash]) => hash !== recorded[name]).map(([name, hash]) => movedLine(name, recorded[name], hash)).sort();
  const reported = Object.entries(report.hashes).filter(([, entry]) => entry.moved).map(([name, entry]) => movedLine(name, entry.recorded, entry.drawn)).sort();
  console.log(`${moved.length} of ${Object.keys(drawn).length} hashes moved:\n${moved.join('\n')}`);
  expect(moved.filter((line) => !reported.includes(line)), 'moved hashes nobody reported').toEqual([]);
  expect(reported.filter((line) => !moved.includes(line)), 'reported moves the renderer does not draw').toEqual([]);
}, 3_600_000);
