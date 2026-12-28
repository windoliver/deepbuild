import { afterAll, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  ARM, ARM_CAM, ARM_FRAMES, CALLOUT, DRAW_LIMIT, LEADER_END_PX, armDoc, at, blank, calloutParams, codesApart, fmt, framesOf, insideFrame, labelArea, leaderEndFailures,
  marksIn, mostChanged, none, picture, pixelHash, requireGpu, roleFailures, roleRgb, rowOf, runGpu, seenAt, textOverlay, useBins, view3d, writeJson,
  type ArmFrame, type Frame, type Pixels, type Row, type V2,
} from './helpers.ts';

const AC3 = 'AC3 #2511.c8df09f0';
const bin = useBins();
const SHOWN = ARM_FRAMES.filter((a) => a.kind === 'shown');
const HIDDEN = ARM_FRAMES.filter((a) => a.kind === 'hidden');
const LINE = roleRgb(ARM.line);
const when = (a: ArmFrame): string => `frame ${a.frame} (t = ${fmt(a.frame / ARM.fps, 2)} s)`;

interface Played { withCallout: Frame[]; bare: Frame[]; out: string }
let kept = '';
let played: Played | undefined;
afterAll(() => { if (kept) rmSync(kept, { recursive: true, force: true }); });
function theFilm(): Played {
  if (played) return played;
  requireGpu();
  kept ||= mkdtempSync(join(tmpdir(), 'deep-2511-callout-'));
  const every = { size: ARM_CAM.size, fps: ARM.fps, frames: ARM.frames, capture: 'every' as const };
  const replies = runGpu(bin('deep-gpu'), kept, [
    view3d({ doc: writeJson(kept, 'callout', armDoc({ [CALLOUT]: textOverlay(calloutParams()) })), ...every, overlays: true }),
    view3d({ doc: writeJson(kept, 'bare', armDoc()), ...every }),
  ]);
  const [withCallout, bare] = [framesOf(replies[0]!, 'the arm under its callout'), framesOf(replies[1]!, 'the arm without the callout')];
  for (const frames of [withCallout, bare]) expect(frames.map((f) => f.frame), 'one frame per frame of the film').toEqual(ARM_FRAMES.map((a) => a.frame));
  played = { withCallout, bare, out: kept };
  return played;
}
const rowAt = (film: Played, a: ArmFrame): Row => rowOf(film.withCallout[a.frame]!, CALLOUT, when(a));
const pictures = (film: Played, a: ArmFrame): [Pixels, Pixels] => [picture(film.out, film.withCallout[a.frame]!, `${when(a)} with the callout`), picture(film.out, film.bare[a.frame]!, `${when(a)} without it`)];

function theFilmHoldsBothKindsOfTime(): void {
  expect(SHOWN.length, 'the fixture: times with the named anchor and the callout\'s point inside the safe frame').toBeGreaterThanOrEqual(20);
  expect(HIDDEN.length, 'the fixture: times with both outside the safe frame').toBeGreaterThanOrEqual(20);
  const [firstOut, lastOut] = [HIDDEN[0]!.frame, HIDDEN[HIDDEN.length - 1]!.frame];
  expect(SHOWN.filter((a) => a.frame < firstOut).length, 'the fixture: the anchor is inside the safe frame before it leaves').toBeGreaterThanOrEqual(5);
  expect(SHOWN.filter((a) => a.frame > lastOut).length, 'the fixture: the anchor comes back inside the safe frame').toBeGreaterThanOrEqual(5);
  expect(HIDDEN.filter((a) => insideFrame(a.tip[0], a.tip[1]) >= 1).length, 'the fixture: times with the anchor outside the safe frame and still inside the frame').toBeGreaterThanOrEqual(5);
  for (const a of ARM_FRAMES) expect(a.depth, `the fixture: the arm is in front of the camera at ${when(a)}`).toBeGreaterThan(1);
}
function aLeaderElsewhereMisses(): void {
  const rest = seenAt(0, ARM.tip);
  const misses = (other: (a: ArmFrame) => V2): number => Math.min(...SHOWN.filter((a) => a.frame >= 4).map((a) => { const o = other(a); return Math.hypot(o[0] - a.tip[0], o[1] - a.tip[1]); }));
  expect(misses((a) => a.point), 'the fixture: the callout\'s own point, the arm\'s origin, projects over 10 px from the named anchor').toBeGreaterThan(10);
  expect(misses(() => [rest.x, rest.y]), 'the fixture: the arm\'s slide and turn carry the named anchor over 10 px from where it started').toBeGreaterThan(10);
  expect(leaderEndFailures(SHOWN[0]!.point, SHOWN[0]!.tip, 'a leader drawn to the arm\'s origin').length, 'the judge fails a leader that ends on the arm\'s origin').toBeGreaterThan(0);
  for (const a of SHOWN) {
    const [x0, y0, w, h] = labelArea(a.place);
    const clear = Math.hypot(Math.max(x0 - a.tip[0], 0, a.tip[0] - x0 - w), Math.max(y0 - a.tip[1], 0, a.tip[1] - y0 - h));
    expect(clear, `the fixture: at ${when(a)} the named anchor projects 20 px or more clear of the callout's text`).toBeGreaterThanOrEqual(20);
  }
}

function hiddenFailures(row: Row, a: ArmFrame, hashWith: string, hashWithout: string): string[] {
  const failures: string[] = [];
  const still = insideFrame(a.tip[0], a.tip[1]) >= 1 ? ', still inside the frame' : '';
  if (row.at !== null) failures.push(`${when(a)}: arm#tip projects outside the safe frame at ${at(a.tip)}${still}, but the callout shows at ${at(row.at)}`);
  if (row.leader === undefined) failures.push(`${when(a)}: the callout's row reports no leader`);
  else if (row.leader !== null) failures.push(`${when(a)}: arm#tip projects outside the safe frame at ${at(a.tip)}${still}, but the leader draws to ${at(row.leader)}`);
  if (hashWith !== hashWithout) failures.push(`${when(a)}: arm#tip projects outside the safe frame at ${at(a.tip)}${still}, but the frame hashes ${hashWith} with the callout and ${hashWithout} without it: the callout or its leader draws`);
  return failures;
}

describe(`${AC3} a callout anchored to a part, its leader and its hiding`, () => {
  it(`${AC3} the callout draws at its part's point and its leader ends on the named anchor's projection at every time it shows`, () => {
    theFilmHoldsBothKindsOfTime();
    aLeaderElsewhereMisses();
    const film = theFilm();
    const failures: string[] = [];
    for (const a of SHOWN) {
      const row = rowAt(film, a);
      if (row.problem) { failures.push(row.problem); continue; }
      if (row.at === null) { failures.push(`${when(a)}: arm#tip projects inside the safe frame at ${at(a.tip)}, but the callout is hidden`); continue; }
      const off = Math.hypot(row.at[0] - a.place[0], row.at[1] - a.place[1]);
      if (off > LEADER_END_PX) failures.push(`${when(a)}: the callout draws at ${at(row.at, 3)}, ${fmt(off, 3)} px from its point's projection plus its offset ${at(a.place, 3)}`);
      if (row.leader === undefined) { failures.push(`${when(a)}: the callout's row reports no leader`); continue; }
      failures.push(...leaderEndFailures(row.leader, a.tip, when(a)));
      const [withIt, bare] = pictures(film, a);
      const most = mostChanged(withIt, bare, a.tip);
      if (most < 48) failures.push(`${when(a)}: around arm#tip's projection ${at(a.tip)} the frame with the callout is within ${most} code values of the frame without it: no leader ends there`);
      const marks = marksIn(withIt, bare, labelArea(a.place), LINE);
      if (marks < 6) failures.push(`${when(a)}: the callout's text draws ${marks} pixels by its place ${at(a.place)}`);
    }
    none(failures, `the callout on its part and its leader within ${LEADER_END_PX} px of arm#tip`);
  }, DRAW_LIMIT);

  it(`${AC3} the leader draws in the role its line names`, () => {
    theFilmHoldsBothKindsOfTime();
    const wall = blank(3, 3, [124, 124, 124]);
    expect(codesApart(LINE, roleRgb('ink')), 'the fixture: the named role is far from the default role, ink').toBeGreaterThan(60);
    expect(roleFailures(blank(3, 3, roleRgb('ink')), wall, [1.5, 1.5], ARM.line, LINE, 'a leader in the default role').length, 'the judge fails a leader drawn in ink where another role is named').toBeGreaterThan(0);
    expect(roleFailures(blank(3, 3, LINE), wall, [1.5, 1.5], ARM.line, LINE, 'a leader in its role'), 'the judge passes a leader drawn in the named role').toEqual([]);
    const film = theFilm();
    const failures: string[] = [];
    for (const a of SHOWN) {
      const [withIt, bare] = pictures(film, a);
      failures.push(...roleFailures(withIt, bare, a.tip, ARM.line, LINE, when(a)));
    }
    none(failures, `the leader in the role ${ARM.line}`);
  }, DRAW_LIMIT);

  it(`${AC3} the callout and its leader hide together at every time the named anchor is outside the safe frame, and show again once it is back inside`, () => {
    theFilmHoldsBothKindsOfTime();
    const never: Row = { at: [300, 60], leader: [470, 160] };
    const lineLeft: Row = { at: null, leader: [470, 160] };
    expect([hiddenFailures(never, HIDDEN[0]!, 'a', 'a').length > 0, hiddenFailures(lineLeft, HIDDEN[0]!, 'a', 'b').length > 0, hiddenFailures({ at: null, leader: null }, HIDDEN[0]!, 'a', 'a').length],
      'the judge fails a callout that stays and a leader that outlives its callout, and passes both hidden').toEqual([true, true, 0]);
    const film = theFilm();
    const failures: string[] = [];
    for (const a of HIDDEN) {
      const row = rowAt(film, a);
      if (row.problem) { failures.push(row.problem); continue; }
      failures.push(...hiddenFailures(row, a, pixelHash(film.withCallout[a.frame]!, when(a)), pixelHash(film.bare[a.frame]!, when(a))));
    }
    for (const a of SHOWN) {
      const row = rowAt(film, a);
      if (row.problem) { failures.push(row.problem); continue; }
      if (row.at === null || !row.leader) failures.push(`${when(a)}: arm#tip projects inside the safe frame at ${at(a.tip)}, but ${row.at === null ? 'the callout is hidden' : 'its leader is hidden'}`);
    }
    none(failures, 'the callout hidden with its leader exactly while arm#tip is outside the safe frame');
  }, DRAW_LIMIT);
});
