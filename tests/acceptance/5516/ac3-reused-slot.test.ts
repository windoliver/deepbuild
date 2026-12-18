import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DOC, criterion, isFirstPressOf, isObject, isReleaseOf, isStickOf, isTriggerOf, listed, none, prebuildShow, press, same, stick, useTemp, type Entry, type JsonObject } from './helpers.ts';
import { BACK_AT, JUMP, LAST_STEP, LOST_AT, RATES, foldProgram, heldLostAndReplaced, heldPiece } from './fixtures.ts';
import { exportBundle, useWeb, type Page, type Probed } from './web.ts';

const CRITERION = 'Reuse slot 0 with a replacement already pressing south and the same tilt as the removed pad. Its first sample produces one fresh press and the new tilt. Unchanged subsequent samples produce no new press. Replay without controllers reaches the same held levels and logic state at each recorded step.';
const AC = criterion(3, CRITERION);

prebuildShow();
const temp = useTemp();
const web = useWeb();

const AT_RETURN = [press(JUMP), stick('left', 64, 0)];
const sorted = (entries: Entry[]): string[] => entries.map((e) => JSON.stringify(e.value)).sort();

function replacementFailures(entries: Entry[], hz: number): string[] {
  const failures: string[] = [];
  const at = entries.filter((e) => e.step === BACK_AT);
  if (!same(sorted(at), AT_RETURN.map((v) => JSON.stringify(v)).sort())) failures.push(`${hz} Hz: the replacement's first sample at step ${BACK_AT}, south held and the left stick at full tilt right, writes ${listed(at)}; want exactly one press of jump and one left stick (64, 0)`);
  const later = entries.filter((e) => e.step > BACK_AT && (isFirstPressOf(e, JUMP) || isStickOf(e, 'left') || isTriggerOf(e, 'r2') || isReleaseOf(e, JUMP)));
  if (later.length) failures.push(`${hz} Hz: the replacement's unchanged samples after step ${BACK_AT} write ${listed(later)}; want no new press, release, stick or trigger entry`);
  return failures;
}

interface Levels { jump: number; left: [number, number]; r2: number }
function levelsAt(entries: Entry[], step: number): Levels {
  const levels: Levels = { jump: 0, left: [0, 0], r2: 0 };
  for (const e of entries) {
    if (e.step > step || !isObject(e.value)) continue;
    const v = e.value as JsonObject;
    if (isFirstPressOf(e, JUMP)) levels.jump = 1;
    if (isReleaseOf(e, JUMP)) levels.jump = 0;
    if (v['stick'] === 'left') levels.left = [Number(v['x']), Number(v['y'])];
    if (v['trigger'] === 'r2') levels.r2 = Number(v['value']);
  }
  return levels;
}

async function stepByStep(page: Page, what: string): Promise<Probed[]> {
  const seen: Probed[] = [];
  for (let k = 1; k <= LAST_STEP; k++) {
    await page.runTo(k, what);
    seen.push(await page.probe(`${what}, step ${k}`));
  }
  return seen;
}

describe(`${AC} a replacement pad in the lost pad's slot`, () => {
  it(`${AC} at 30, 60 and 120 Hz display schedules the replacement's first sample at step 60 writes one fresh press of jump and the left stick (64, 0), and its unchanged samples write no new press`, async () => {
    const out = join(temp(), 'bundle');
    const program = foldProgram();
    exportBundle(temp(), DOC(3), heldPiece(program), [program], [], out, 'the held-actions fixture');
    const tracks = new Map<number, Entry[]>();
    const failures: string[] = [];
    for (const hz of RATES) {
      const page = await web.open(out, `the held-actions fixture at ${hz} Hz`);
      await page.start([heldLostAndReplaced()], hz);
      await page.runTo(LAST_STEP, `${hz} Hz`);
      const played = await page.probe(`${hz} Hz, step ${LAST_STEP}`);
      tracks.set(hz, played.entries);
      failures.push(...replacementFailures(played.entries, hz));
    }
    none(failures, `pad 0 lost at step ${LOST_AT} and replaced in slot 0 at step ${BACK_AT}`);
    const key = (entries: Entry[]): string[] => entries.map((e) => `${e.t} ${e.control} ${JSON.stringify(e.value)}`);
    for (const hz of RATES) expect(key(tracks.get(hz)!), `the track at ${hz} Hz equals the track at 60 Hz: the observation step stays fixed`).toEqual(key(tracks.get(60)!));
  });

  it(`${AC} replaying the recorded track without controllers reaches the same held levels and logic state at each recorded step`, async () => {
    const program = foldProgram();
    const liveOut = join(temp(), 'live');
    exportBundle(temp(), DOC(4), heldPiece(program), [program], [], liveOut, 'the held-actions fixture');
    const livePage = await web.open(liveOut, 'the held-actions fixture played live');
    await livePage.start([heldLostAndReplaced()], 60);
    const live = await stepByStep(livePage, 'live, with the pad lost and replaced');
    const track = live[live.length - 1]!.entries;
    const failures = replacementFailures(track, 60);
    const before = levelsAt(track, BACK_AT - 1);
    const after = levelsAt(track, BACK_AT);
    if (before.jump !== 0 || !same(before.left, [0, 0]) || before.r2 !== 0) failures.push(`live: the held levels after the loss and before the replacement are ${JSON.stringify(before)}; want jump 0, the left stick (0, 0) and r2 0`);
    if (after.jump !== 1 || !same(after.left, [64, 0])) failures.push(`live: the held levels at step ${BACK_AT} are ${JSON.stringify(after)}; want jump held and the left stick (64, 0)`);
    none(failures, `the live run, whose track holds ${listed(track)}`);

    const replayOut = join(temp(), 'replay');
    exportBundle(temp(), DOC(4), heldPiece(program), [program], track.map((e) => e.raw), replayOut, 'the held-actions fixture with the live track');
    const replayPage = await web.open(replayOut, 'the held-actions fixture replayed');
    await replayPage.start([], 60);
    const replay = await stepByStep(replayPage, 'replayed without controllers');
    const recorded = [...new Set(track.map((e) => Math.ceil(e.step)))].filter((k) => k >= 1 && k <= LAST_STEP);
    expect(recorded.length, 'the live track records entries at several steps').toBeGreaterThan(3);
    const differ: string[] = [];
    for (const k of recorded) {
      const a = live[k - 1]!;
      const b = replay[k - 1]!;
      if (a.logic === null) differ.push(`step ${k}: the live run's probe() names no step hash for the logic item rules`);
      if (!same(a.logic, b.logic)) differ.push(`step ${k}: the logic item's step hash is ${String(a.logic)} live and ${String(b.logic)} replayed`);
      if (!same(levelsAt(a.entries, k), levelsAt(b.entries, k))) differ.push(`step ${k}: the held levels are ${JSON.stringify(levelsAt(a.entries, k))} live and ${JSON.stringify(levelsAt(b.entries, k))} replayed`);
    }
    none(differ, 'the replay without controllers against the live run, at each recorded step');
  });
});
