import { describe, expect, it } from 'vitest';
import {
  CRITERIA, DOC, READ_FRAMES, READING_ARRAY, READOUT, TIMEOUT, VELOCITY_BODY, baseBin, evalCall, plantedIn, prebuildBase, prebuildShow,
  presented, runShow, scenario, show, showBin, showCall, useTemp, valuesOf, velocityReadingScene, velocityReadoutScene, type Planted4305,
} from './helpers.ts';

prebuildShow(['full']);
prebuildBase();
const ID = CRITERIA[3];
const temp = useTemp();
const TEXT = 'items/vy/params/text';
const COLUMN = 'items/probe/params/columns/y';

function readoutAt(bin: string, what: string, planted?: Planted4305): string[] {
  const d = DOC(4330);
  const replies = runShow(bin, plantedIn(scenario(temp(), [d], [showCall(d, velocityReadoutScene()), ...READ_FRAMES.map((f) => evalCall(d, f, [TEXT]))]), planted), what);
  presented(replies[0], what);
  return READ_FRAMES.map((f, i) => show(valuesOf(replies[i + 1], `${what}: frame ${f}`)[TEXT]));
}

function readoutProblems(here: string[], base: string[]): string[] {
  return READ_FRAMES.flatMap((f, i) => (here[i] === base[i] ? [] : [`output ${READOUT} (${VELOCITY_BODY} velocity): frame ${f} reads ${here[i]}, the merge base reads ${base[i]}`]));
}

function readingOf(bin: string, what: string): string {
  const d = DOC(4331);
  const replies = runShow(bin, scenario(temp(), [d], [showCall(d, velocityReadingScene()), evalCall(d, 0, [COLUMN])]), what);
  presented(replies[0], what);
  return JSON.stringify(valuesOf(replies[1], what)[COLUMN]);
}

describe(`${ID} a body's velocity, read by an output or a reading, gets the merge base's values`, () => {
  it(`${ID} an output reading ${VELOCITY_BODY}'s velocity gets that body's values equal to the merge base's`, () => {
    const base = readoutAt(baseBin('show'), 'the velocity readout at the merge base');
    expect(base.some((t) => t !== show('0') && t !== 'undefined'), `the merge base's readout moves as the body falls: ${base.join(', ')}`).toBe(true);
    expect(readoutProblems(readoutAt(showBin('full'), 'the velocity readout here'), base), 'the readout against the merge base').toEqual([]);
  }, 2 * TIMEOUT);

  it(`${ID} a reading naming ${READING_ARRAY} gets that body's values equal to the merge base's`, () => {
    const base = readingOf(baseBin('show'), 'the velocity reading at the merge base');
    const here = readingOf(showBin('full'), 'the velocity reading here');
    expect(here === base, `${READING_ARRAY} equals the merge base's: here ${here.slice(0, 300)}, the merge base ${base.slice(0, 300)}`).toBe(true);
  }, 2 * TIMEOUT);

  it(`${ID} (twin) a planted bake that keeps poses alone for every body fails, naming the output`, () => {
    const base = readoutAt(baseBin('show'), 'the velocity readout at the merge base');
    const problems = readoutProblems(readoutAt(showBin('full'), 'the velocity readout, planted play_bake_poses_only', 'play_bake_poses_only'), base);
    expect(problems.length, 'play_bake_poses_only fails the judge that passes the real bake').toBeGreaterThan(0);
    expect(problems.some((p) => p.startsWith(`output ${READOUT} `)), `a failure names the output: ${problems.join('; ')}`).toBe(true);
  }, 2 * TIMEOUT);
});
