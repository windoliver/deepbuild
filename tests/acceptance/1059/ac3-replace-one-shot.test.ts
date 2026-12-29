import { describe, it } from 'vitest';
import { AC, TIMEOUT, bitEqual, drawnScene, gaugeOf, none, playRun, statesCall, useBin, useDir } from './helpers.ts';
import { worldOf } from '../527/placements/helpers.ts';
import { firstFixture } from './programs.ts';
import { BONES, statesRigGlb } from './rig.ts';

const INFLUENCE: [number, number][] = [
  [406, 0.5], ...Array.from({ length: 7 }, (_, i): [number, number] => [412 + i, 1]), [424, 0.5], ...Array.from({ length: 31 }, (_, i): [number, number] => [430 + i, 0]),
];
const AFTER = 460;

describe(`${AC[3]} a 0.5 s attack one-shot with blend: replace started at step 400`, () => {
  const gpu = useBin('deep-gpu');
  const dir = useDir();

  it(`${AC[3]} its influence reads 0.5 at step 406, 1 from 412 to 418, 0.5 at 424 and 0 from 430, and the pose at step 460 is the pose with no one-shot, bit for bit; a one-shot that holds its last pose fails, naming the one-shot`, () => {
    const glb = statesRigGlb();
    const shot = drawnScene(dir(), glb, { title: 'The first fixture with its attack one-shot', seconds: 9, program: firstFixture(), table: 'first', oneShot: true });
    const plain = drawnScene(dir(), glb, { title: 'The first fixture with no one-shot', seconds: 9, program: firstFixture(), table: 'first', oneShot: false });
    const [withShot, without] = playRun(gpu(), dir(), [statesCall(shot, AFTER + 1), statesCall(plain, AFTER + 1)]);
    const failures: string[] = [];
    for (const [k, want] of INFLUENCE) {
      const f = withShot!.get(k);
      const got = f ? gaugeOf(f, 'g_attack') : null;
      if (got === null || !(Math.abs(got - want) <= 1e-6)) failures.push(`the one-shot attack at step ${k}: influence ${got}, not ${want} within 1e-6`);
    }
    const a = withShot!.get(AFTER);
    const b = without!.get(AFTER);
    for (const bone of BONES) {
      const [x, y] = [a && worldOf(a, bone), b && worldOf(b, bone)];
      if (!x || !y || !bitEqual(x, y)) failures.push(`the one-shot attack at step ${AFTER}: walker#${bone} is ${JSON.stringify(x)} with it and ${JSON.stringify(y)} without it, not the same bits`);
    }
    none(failures, 'the replace one-shot');
  }, TIMEOUT);
});
