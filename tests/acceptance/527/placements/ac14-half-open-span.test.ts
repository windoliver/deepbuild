import { describe, it } from 'vitest';
import {
  AC, FLICKS, TIMEOUT, aboutZ, failsNaming, localOf, missingFrames, none, place, readAll, refusedBefore, requireMetal, sceneDoc, useBin, useDir, view3d,
  worldOf, worldPath, writeAsset, writeDoc, type Reading,
} from './helpers.ts';
import { BEND_DEG, HOLD_DEG, armGlb } from './rigs.ts';

const BONES = ['upper_arm', 'lower_arm'];
const HOLD = 'hold_40';
const BEND = 'bend_90';
const READS: [number, string, number][] = [[FLICKS - 1, 'one flick before 1 s', HOLD_DEG], [FLICKS, '1 s', BEND_DEG], [FLICKS + 1, 'one flick after 1 s', BEND_DEG]];
const holder = (deg: number): string => (Math.abs(deg - HOLD_DEG) < 0.5 ? `${HOLD}'s pose` : Math.abs(deg - BEND_DEG) < 0.5 ? `${BEND}'s pose` : 'neither placement\'s pose');

function elbowFailures(r: Reading, how: string): string[] {
  const failures = [...refusedBefore(r, how), ...missingFrames(r, READS.map(([n]) => n), how)];
  for (const [n, label, want] of READS) {
    const f = (r.frames ?? []).filter((x) => x.frame === n).at(-1);
    if (!f) continue;
    const [upper, lower] = [worldOf(f, 'upper_arm'), worldOf(f, 'lower_arm')];
    if (!upper || !lower) { failures.push(`${how}: the elbow walker#lower_arm at ${label} has no 16-number world`); continue; }
    const got = aboutZ(localOf(upper, lower));
    if (!(Math.abs(got - want) <= 1e-3)) failures.push(`${how}: at ${label} the elbow walker#lower_arm reads ${got.toFixed(4)}°, ${holder(got)}, where ${want}° is wanted`);
  }
  return failures;
}

describe(`${AC[14]} placement A on [0, 1 s) and placement B from 1 s, B listed before A`, () => {
  const gpu = useBin('deep-gpu');
  const dir = useDir();

  it(`${AC[14]} the elbow reads 40° one flick before 1 s and 90° at 1 s and one flick after, played through those flicks and reached by seeks; a planted evaluator whose span includes its end reads 40° at 1 s and fails, naming ${HOLD}`, () => {
    requireMetal();
    const file = writeAsset(dir(), armGlb());
    const doc = writeDoc(dir(), 'elbow-spans', sceneDoc({
      title: 'An elbow held at 40° until 1 s, then at 90°', span: '2s', fps: 10, rig: { sha: file.sha },
      clips: { hold: 'hold', bend: 'bend' },
      placements: { [BEND]: place('bend', { start: '1s' }), [HOLD]: place('hold', { span: '1s' }) },
    }));
    const evaluate = BONES.map(worldPath);
    const calls = [
      view3d({ doc, files: [file], evaluate, from: FLICKS - 1, frames: 3, fps: FLICKS }),
      view3d({ doc, files: [file], evaluate, from: 0, frames: 4, fps: FLICKS, seeks: [[0, FLICKS + 1], [FLICKS + 1, FLICKS], [FLICKS, FLICKS - 1]] }),
    ];
    const read = (planted?: string): string[] => {
      const [played, sought] = readAll(gpu(), dir(), calls, planted);
      return [...elbowFailures(played!, `${planted ?? 'the program'}, played`), ...elbowFailures(sought!, `${planted ?? 'the program'}, seeked`)];
    };
    none(read(), 'the elbow across the flick where one placement ends and the next starts');
    failsNaming(read('span_includes_end'), [HOLD], 'span_includes_end');
  }, TIMEOUT);
});
