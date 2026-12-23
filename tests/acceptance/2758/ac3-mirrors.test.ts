import { describe, it } from 'vitest';
import { BALL, CAM_A, MIRROR, POND, drawing, leftOutFailures, missingReflection, yard } from './fixtures.ts';
import { AC, failsNaming, none, requireMetal, runGpu, shotsOf, useBin, useDir, type JsonObject } from './helpers.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();
const TARGETS: JsonObject = { targets: ['final', 'linear', 'ids', 'reflection'] };
const MIRRORS = [['mirror', MIRROR], ['pond', POND]] as const;

describe(`${AC[3]} the reflection of a ball camera A leaves out`, () => {
  it(`${AC[3]} on a floor with a mirror at strength 1 and on a calm water part, the ball's reflection through camera A is the one with leaves_out empty, byte for byte outside the grown silhouette`, () => {
    requireMetal();
    const out = dir();
    none(MIRRORS.flatMap(([floor, mirror]) => {
      const { left, kept, bare } = shotsOf(out, {
        left: drawing(out, yard({ floor, leavesOut: [BALL.id] }), TARGETS), kept: drawing(out, yard({ floor, leavesOut: [] }), TARGETS), bare: drawing(out, yard({ floor, ball: false }), TARGETS),
      }, (calls) => runGpu(gpu(), out, calls));
      return [...leftOutFailures(left, kept, CAM_A), ...missingReflection(left, bare, kept, CAM_A)].map((f) => `on ${mirror}, ${f}`);
    }), 'the mirror floor and the calm pond through camera A');
  });

  it(`${AC[3]} a planted mirror pass that leaves out what its camera leaves out loses the reflection on the floor and on the water, naming each mirror`, () => {
    requireMetal();
    const out = dir();
    for (const [floor, mirror] of MIRRORS) {
      const { kept } = shotsOf(out, { kept: drawing(out, yard({ floor, leavesOut: [] }), TARGETS) }, (calls) => runGpu(gpu(), out, calls));
      const { planted } = shotsOf(out, { planted: drawing(out, yard({ floor, leavesOut: [BALL.id] }), TARGETS) }, (calls) => runGpu(gpu(), out, calls, 'leaves_out_reaches_mirrors'));
      failsNaming(leftOutFailures(planted, kept, CAM_A), `the ball's reflection in the mirror ${mirror}`, `a mirror pass of ${mirror} that leaves out what camera A leaves out`);
    }
  });
});
