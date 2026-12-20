import { describe, expect, it } from 'vitest';
import {
  AC, TIMEOUT, assetOf, failsNaming, filesOf, maxGap, missingFrames, none, place, readAll, refusedBefore, requireMetal, rigOf, sceneDoc, shown, shownMatrix,
  tilde, useBin, useDir, view3d, worldOf, worldPath, writeDoc, type Asset, type Frame, type JsonObject, type Matrix,
} from './helpers.ts';
import { ARM_R, BONES, FOREARM_LIMIT, HUMANOID_REQUIRED, humanoidGlb, humanoidWorlds, type JointOrder } from './rigs.ts';

const FPS = 10;
const FRAMES = 20;
const ORDERS: JointOrder[] = ['nodes', 'reversed'];
const FOREARM: JsonObject = { forearm_limit: { kind: 'limit', owner: 'walker#lower_arm_r', rot: [[-180, 180], [-180, 180], FOREARM_LIMIT] } };
const POSE = { masked: new Set(ARM_R), forearmLimit: FOREARM_LIMIT };
const BY_JOINT_INDEX = { masked: new Set(BONES.filter((_, i) => ARM_R.includes(BONES[BONES.length - 1 - i]!))), forearmLimit: FOREARM_LIMIT };

const maskedDoc = (asset: Asset, only: string[]): JsonObject => sceneDoc({
  title: 'An idle clip with a wave on the right arm and a limit on the right forearm', span: '2s', fps: FPS, rig: rigOf(asset),
  clips: { idle: 'idle', wave: 'wave' },
  placements: { idle: place('idle'), wave: place('wave', { only }) },
  constraints: FOREARM,
});

describe(`${AC[15]} masks, constraints and bone channels bind by bone ID, never by the order of the skin's joints`, () => {
  const gpu = useBin('deep-gpu');
  const dir = useDir();

  const posed = async (planted?: string): Promise<string[]> => {
    const glbs = ORDERS.map(humanoidGlb);
    const assets = await Promise.all(glbs.map((g) => assetOf(dir(), g, HUMANOID_REQUIRED)));
    const calls = assets.map((a, k) => view3d({ doc: writeDoc(dir(), `skin-${ORDERS[k]}`, maskedDoc(a, ['arm_r'])), files: filesOf(a), evaluate: BONES.map(worldPath), frames: FRAMES, fps: FPS }));
    const readings = readAll(gpu(), dir(), calls, planted);
    const all = Array.from({ length: FRAMES }, (_, n) => n);
    const failures = readings.flatMap((r, k) => [...refusedBefore(r, `the skin with its joints in ${ORDERS[k]} order`), ...missingFrames(r, all, `the skin with its joints in ${ORDERS[k]} order`)]);
    const frames = readings.map((r) => new Map<number, Frame>((r.frames ?? []).map((f) => [f.frame, f])));
    for (const n of all) {
      const t = n / FPS;
      const want = humanoidWorlds(glbs[0]!, t, POSE);
      for (const bone of BONES) {
        const got = frames.map((m) => (m.get(n) ? worldOf(m.get(n)!, bone) : null));
        const at = `walker#${bone} at t = ${t.toFixed(1)} s`;
        got.forEach((g: Matrix | null, k) => {
          if (!g) failures.push(`${at} in the ${ORDERS[k]}-order skin: no 16-number world`);
          else if (!(maxGap(g, want.get(bone)!) <= 1e-5)) failures.push(`${at} in the ${ORDERS[k]}-order skin: its world ${shownMatrix(g)} is ${maxGap(g, want.get(bone)!)} from the f64 reference ${shownMatrix(want.get(bone)!)}`);
        });
        if (got[0] && got[1] && !(maxGap(got[0], got[1]) <= 1e-6)) failures.push(`${at}: the two exports pose it ${maxGap(got[0], got[1])} apart`);
      }
    }
    return failures;
  };

  it(`${AC[15]} one skin exported twice, the second with its joints array reversed, poses every bone ID to the same world matrix within 1e-6, and within 1e-5 of an f64 reference, under only: [arm_r] and a limit {rot} on walker#lower_arm_r; a planted mask compile that sets bits by joint index moves other bones in the second file and fails, naming the first bone`, async () => {
    requireMetal();
    const glb = humanoidGlb('nodes');
    const first = BONES.find((b) => Array.from({ length: FRAMES }, (_, n) => n / FPS).some((t) => maxGap(humanoidWorlds(glb, t, BY_JOINT_INDEX).get(b)!, humanoidWorlds(glb, t, POSE).get(b)!) > 1e-6));
    expect(first, 'the fixture: bits set by joint index on the reversed skin move lower_arm_l first').toBe('lower_arm_l');
    expect(Array.from({ length: FRAMES }, (_, n) => n / FPS).some((t) => 20 + 30 * t > FOREARM_LIMIT[1]), 'the fixture: the wave turns the right forearm past the limit').toBe(true);
    none(await posed(), 'both exports against each other and the f64 reference');
    failsNaming(await posed('mask_bits_by_joint_index'), [`walker#${first!}`], 'mask_bits_by_joint_index');
  }, TIMEOUT);

  it(`${AC[15]} a mask naming the bone walker#tail, which this skin lacks, is refused at check, naming the address`, async () => {
    requireMetal();
    const asset = await assetOf(dir(), humanoidGlb('nodes'), HUMANOID_REQUIRED);
    const doc = writeDoc(dir(), 'tail-mask', maskedDoc(asset, ['walker#tail']));
    const [r] = readAll(gpu(), dir(), [view3d({ doc, files: filesOf(asset), evaluate: [worldPath('hips')], frames: 1, fps: FPS })]);
    const text = r!.refused ? tilde(shown(r!.refused)) : '';
    none(r!.refused && text.includes('walker#tail') ? [] : [r!.refused ? `refused without naming walker#tail: ${text}` : 'the mask naming walker#tail was drawn, not refused'], 'the mask naming a bone the skin lacks');
  }, TIMEOUT);
});
