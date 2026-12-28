import { describe, expect, it } from 'vitest';
import {
  AC, TIMEOUT, contactIssues, contactsRows, missingFrames, none, place, putEvidence, readAll, refusedBefore, requireMetal, sceneDoc, shown, tilde,
  localOf, useBin, useDir, view3d, worldOf, worldPath, writeAsset, writeDoc, type JsonObject,
} from './helpers.ts';
import { sampleChannel } from '../../526/evaluation/rig.ts';
import { FEET, WALK_REPEATS, WALK_SPEED, arcLengthOf, atSpeed, clipOf, legSpan, localTime, pathItem, slidesOf, walkerGlb } from './walker.ts';

const FPS = 40;
const PATH_SPEED = 1.8;
const RATE = PATH_SPEED / WALK_SPEED;

const walkAtSpeed = (sha: string): JsonObject => sceneDoc({
  title: 'A walk along a curve at 1.8 m/s', span: `${(WALK_REPEATS / RATE).toFixed(1)}s`, fps: FPS, rig: { sha },
  clips: { walk: 'walk' }, items: { path: pathItem() },
  placements: { walking: place('walk', { repeat: { count: WALK_REPEATS, mode: 'wrap' }, root: { along: { curve: 'path', speed: PATH_SPEED } } }) },
});

describe(`${AC[2]} root: along a curve with a speed sets the rate to the path speed ÷ the clip's root speed`, () => {
  const gpu = useBin('deep-gpu');
  const show = useBin('deep-show');
  const dir = useDir();

  it(`${AC[2]} a walk whose root travels 1.5 m/s placed along a curve at 1.8 m/s passes animation.contacts at 5 cm/s`, () => {
    const glb = walkerGlb();
    const leg = atSpeed(clipOf(glb, 'walk'), 0, WALK_REPEATS, 0, PATH_SPEED);
    expect(leg.rate, 'the fixture: the rate is 1.8 ÷ 1.5').toBeCloseTo(RATE, 9);
    const frames = Math.round(legSpan(leg) * FPS);
    expect(slidesOf([leg], FPS, frames), 'the fixture: at rate 1.2 no foot under 3 cm moves faster than 5 cm/s').toEqual([]);
    expect(slidesOf([{ ...leg, rate: 1 }], FPS, frames).length, 'the fixture: at rate 1 the planted feet slide').toBeGreaterThan(0);
    const evidence = dir();
    const [row] = contactsRows(show(), evidence, [walkAtSpeed(putEvidence(evidence, glb))]);
    const raised = contactIssues(row!);
    none(row!.result === 'PASS' && !raised.length ? [] : [`${row!.result}, raising ${tilde(JSON.stringify(raised)).slice(0, 600)}; blocked ${tilde(shown(row!.blocked)).slice(0, 400)}`], 'animation.contacts on the walk at 1.8 m/s');
  }, TIMEOUT);

  it(`${AC[2]} the item runs the curve at 1.8 m/s and the clip plays at rate 1.2: the hips' arc length and each foot's place from the hips is the clip's pose at local time 1.2 t within 0.1 mm at 100 sampled times`, () => {
    requireMetal();
    const glb = walkerGlb();
    const leg = atSpeed(clipOf(glb, 'walk'), 0, WALK_REPEATS, 0, PATH_SPEED);
    const frames = Math.round(legSpan(leg) * FPS);
    const file = writeAsset(dir(), glb);
    const doc = writeDoc(dir(), 'walk-at-speed', walkAtSpeed(file.sha));
    const bones = ['hips', ...FEET];
    const [r] = readAll(gpu(), dir(), [view3d({ doc, files: [file], evaluate: bones.map(worldPath), frames, fps: FPS })]);
    const failures = [...refusedBefore(r!, 'the walk at 1.8 m/s'), ...missingFrames(r!, Array.from({ length: frames }, (_, n) => n), 'the walk at 1.8 m/s')];
    for (const f of r!.frames ?? []) {
      const t = f.frame / FPS;
      const at = `t = ${t.toFixed(3)} s`;
      const hips = worldOf(f, 'hips');
      if (!hips) failures.push(`walker#hips at ${at}: no 16-number world`);
      else if (!(Math.abs(arcLengthOf([hips[12]!, 0, hips[14]!]) - PATH_SPEED * t) <= 1e-3)) failures.push(`the item at ${at}: its arc length reads ${arcLengthOf([hips[12]!, 0, hips[14]!]).toFixed(6)} m, not ${(PATH_SPEED * t).toFixed(6)} m`);
      for (const foot of FEET) {
        const got = worldOf(f, foot);
        if (!got || !hips) { failures.push(`walker#${foot} at ${at}: no 16-number world to read against walker#hips`); continue; }
        const local = localOf(hips, got).slice(12, 15);
        const want = sampleChannel(leg.clip.feet[foot], localTime(leg, t));
        const off = Math.hypot(local[0]! - want[0]!, local[1]! - want[1]!, local[2]! - want[2]!);
        if (!(off <= 1e-4)) failures.push(`walker#${foot} at ${at}: at (${local.map((x) => x.toFixed(5)).join(', ')}) from the hips, ${off.toFixed(5)} m from the clip's pose at rate 1.2, local time ${localTime(leg, t).toFixed(4)} s (${want.map((x) => x.toFixed(5)).join(', ')})`);
      }
    }
    none(failures, 'the walk along the curve at 1.8 m/s');
  }, TIMEOUT);
});
