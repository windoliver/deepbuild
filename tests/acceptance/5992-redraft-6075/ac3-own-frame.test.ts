import { describe, expect, it } from 'vitest';
import { openPool } from '../4285/helpers.ts';
import { headingOf, noseHeightOf, type Quat } from './course.ts';
import { PATH, YAWING_BESIDE_A_RISE } from './craft.ts';
import { TIMEOUT, distanceFlown, finishesEveryRun, fly, listOf, missesGate, pilot, playtest, stageOf, stickEntries } from './helpers.ts';

const SPAN = 10;
const flight = { bots: [pilot()], laps: 1, runs: 1, span: SPAN };

describe('#5992.95ca0f8e the pilot steers in the unit\'s own frame, not the world\'s', () => {
  it('#5992.95ca0f8e from a heading of -90 degrees under a line rising along +Z, the first yaw entry turns the unit left, the first pitch entry raises its nose and it passes gate 1', async () => {
    const reply = await fly(await openPool(), YAWING_BESIDE_A_RISE, pilot(), SPAN);
    const attitude = listOf<Quat>(reply, PATH.rot);
    const yaw = stickEntries(reply, 'left')[0];
    const pitch = stickEntries(reply, 'right')[0];
    expect(yaw, 'the pilot writes a yaw entry').toBeDefined();
    expect(pitch, 'the pilot writes a pitch entry').toBeDefined();
    expect(yaw!.x, 'the first yaw entry is positive, left by the vehicle body\'s sign').toBeGreaterThan(0);
    expect(headingOf(attitude[yaw!.step]!), 'the first yaw entry turns the unit left').toBeGreaterThan(headingOf(attitude[yaw!.step - 1]!));
    expect(noseHeightOf(attitude[pitch!.step]!), 'the first pitch entry raises the nose').toBeGreaterThan(noseHeightOf(attitude[pitch!.step - 1]!));

    const stage = await stageOf(YAWING_BESIDE_A_RISE);
    finishesEveryRun(await playtest(stage, flight), 1);
  }, TIMEOUT);

  it('#5992.95ca0f8e planted pilot-world-axes flies as far as gate 1 and writes both sticks, but sees no turn while the line lies ahead in world axes, so it misses gate 1 and fails, naming the goal', async () => {
    const own = await fly(await openPool(), YAWING_BESIDE_A_RISE, pilot(), SPAN);
    const stage = await stageOf(YAWING_BESIDE_A_RISE, 'pilot-world-axes');
    const planted = await fly(stage.pool, YAWING_BESIDE_A_RISE, pilot(), SPAN);
    const yaw = stickEntries(planted, 'left')[0];
    expect(yaw, 'the planted pilot writes a yaw entry').toBeDefined();
    expect(stickEntries(planted, 'right')[0], 'the planted pilot writes a pitch entry').toBeDefined();
    expect(yaw!.step, 'in world axes the line starts dead ahead, so the first yaw entry comes later than in the unit\'s frame').toBeGreaterThan(stickEntries(own, 'left')[0]!.step);
    const toGate = Math.hypot(...YAWING_BESIDE_A_RISE.gates['gate_1']!.max);
    expect(distanceFlown(planted), 'the planted pilot flies far enough to reach gate 1').toBeGreaterThan(toGate);
    missesGate(stage, await playtest(stage, flight), 'gate_1');
  }, TIMEOUT);
});
