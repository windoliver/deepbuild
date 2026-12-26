import { expect, it } from 'vitest';
import { useBuild, useFolders } from '../../1938/helpers.ts';
import { BODY_BONES } from '../../526/gpu/walker.ts';
import { AC6, PROFILES, SOURCE, TIMEOUT, degreesBetween, exportWalker, importHeadless, ownName, skinIn, walkIn } from './helpers.ts';

const deepShow = useBuild();
const folder = useFolders();
const CLOSES = 0.5;

it(`${AC6} the rigged walker's file for each free headless importer holds its skin and its walk untouched: the joints in order, the inverse bind matrices, every vertex's joints and weights, and every key of every channel`, () => {
  const files = exportWalker(deepShow(), folder());
  for (const profile of PROFILES) {
    expect(skinIn(files[profile], `the ${profile} file`), `the ${profile} file's skin is the asset's`).toEqual(skinIn(SOURCE, 'the asset'));
    expect(walkIn(files[profile], `the ${profile} file`), `the ${profile} file's walk is the asset's`).toEqual(walkIn(SOURCE, 'the asset'));
  }
}, TIMEOUT);

it(`${AC6} each headless import makes one skeleton of the walker's joints whose walk moves and ends within 0.5° of its first frame, a loop where the importer holds the flag; with an importer or the private runner missing it is BLOCKED`, () => {
  const dir = folder();
  const files = exportWalker(deepShow(), dir);
  for (const profile of PROFILES) {
    const { skins, clips } = importHeadless(files[profile], dir, profile);
    expect(skins.map((joints) => joints.map((j) => ownName(files[profile], j)).sort()), `the ${profile} import's skeletons`).toEqual([[...BODY_BONES].sort()]);
    expect(clips.map((c) => c.name), `the ${profile} import's clips`).toEqual([expect.stringMatching(/^walk/)]);
    const walk = clips[0]!;
    for (const joint of skins[0]!) {
      const name = ownName(files[profile], joint);
      const frames = walk.worlds[String(joint)] ?? [];
      const turned = frames.map((frame) => degreesBetween(frames[0]!, frame));
      expect(Math.max(0, ...turned), `the ${profile} import's walk turns ${name}`).toBeGreaterThan(CLOSES);
      expect(turned.at(-1), `the ${profile} import's walk brings ${name} back to its first frame, in degrees`).toBeLessThanOrEqual(CLOSES);
    }
    if (profile === 'godot') expect(walk.loop, `the ${profile} import holds the walk as a loop`).toBe(true);
  }
}, TIMEOUT);
