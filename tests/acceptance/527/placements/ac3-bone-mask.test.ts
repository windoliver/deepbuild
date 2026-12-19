import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  AC, TIMEOUT, assetOf, bitEqual, filesOf, maxGap, missingFrames, none, readAll, refusedBefore, requireMetal, shownMatrix, useBin, useDir, view3d,
  worldOf, worldPath, writeJson, type Frame, type JsonObject,
} from './helpers.ts';
import { ARM_R, BONES, HUMANOID_REQUIRED, humanoidGlb, humanoidWorlds } from './rigs.ts';

const FILM = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'parity', 'animation', 'bone-mask.film');
const FPS = 10;
const FRAMES = 20;
const ONLY = new Set(ARM_R);

describe(`${AC[3]} a placement with only: [arm_r] (parity/animation/bone-mask.film)`, () => {
  const gpu = useBin('deep-gpu');
  const dir = useDir();

  it(`${AC[3]} the wave placed with only: [arm_r] over the idle clip turns upper_arm_r, lower_arm_r, hand_r and finger_r to the wave's pose within 1e-5 of an f64 reference, and every other bone's world equals the idle clip alone bit for bit at 20 sampled times`, async () => {
    requireMetal();
    const film = JSON.parse(readFileSync(FILM, 'utf8')) as JsonObject;
    const glb = humanoidGlb('nodes');
    const asset = await assetOf(dir(), glb, HUMANOID_REQUIRED);
    const rig = (film['assets'] as { rig: { sha256: string; bone_map: string } }).rig;
    expect([rig.sha256, rig.bone_map], "the fixture names this suite's rig and the bone_map job's output for it").toEqual([asset.file.sha, asset.boneMap!.sha]);
    const everywhere = humanoidWorlds(glb, 1, { masked: new Set(BONES), forearmLimit: null });
    const idle = humanoidWorlds(glb, 1, { masked: new Set(), forearmLimit: null });
    expect(BONES.filter((b) => maxGap(everywhere.get(b)!, idle.get(b)!) < 1e-3), 'the fixture: the wave moves every bone away from the idle clip').toEqual([]);
    const { wave: _wave, ...idleOnly } = film['placements'] as Record<string, JsonObject>;
    const masked = writeJson(dir(), 'bone-mask', film);
    const alone = writeJson(dir(), 'bone-mask-idle', { ...film, id: 'bone-mask-idle', placements: idleOnly });
    const [m, b] = readAll(gpu(), dir(), [masked, alone].map((doc) => view3d({ doc, files: filesOf(asset), evaluate: BONES.map(worldPath), frames: FRAMES, fps: FPS })));
    const all = Array.from({ length: FRAMES }, (_, n) => n);
    const failures = [
      ...refusedBefore(m!, 'the masked wave'), ...refusedBefore(b!, 'the idle clip alone'),
      ...missingFrames(m!, all, 'the masked wave'), ...missingFrames(b!, all, 'the idle clip alone'),
    ];
    const byFrame = new Map<number, Frame>((b!.frames ?? []).map((f) => [f.frame, f]));
    for (const f of m!.frames ?? []) {
      const t = f.frame / FPS;
      const want = humanoidWorlds(glb, t, { masked: ONLY, forearmLimit: null });
      for (const bone of BONES) {
        const at = `walker#${bone} at t = ${t.toFixed(1)} s`;
        const got = worldOf(f, bone);
        if (!got) { failures.push(`${at}: no 16-number world`); continue; }
        if (ONLY.has(bone)) {
          const d = maxGap(got, want.get(bone)!);
          if (!(d <= 1e-5)) failures.push(`${at}: its world ${shownMatrix(got)} is ${d} from the wave's pose ${shownMatrix(want.get(bone)!)}`);
          continue;
        }
        const base = byFrame.get(f.frame) && worldOf(byFrame.get(f.frame)!, bone);
        if (!base || !bitEqual(got, base)) failures.push(`${at}: its world ${shownMatrix(got)} is not the idle clip's ${base ? shownMatrix(base) : 'unread world'} bit for bit`);
      }
    }
    none(failures, 'the arm-only wave over the idle clip');
  }, TIMEOUT);
});
