import { describe, expect, it } from 'vitest';
import {
  AC, ARM, LOWER_RATIOS, NO_LIMIT, POSED, RATIO, SAMPLING, TIMEOUT, armGlb, atRatio, crossJoint, dominantJoints, keptVertices, levelOf, logHash, measuredErrors, replayed, rigOf, runTool, skinHash, triangleSet, type Level,
} from './helpers.ts';

const mesh = armGlb();
const input = rigOf(mesh);
const dominant = dominantJoints(input);
const trianglesOf = (level: Level): number => level.rig.indices.length / 3;

function expectReplays(level: Level, what: string): void {
  expect(triangleSet(replayed(input.indices, level.log)), `${what}: the log replayed on the input's indices gives the level's triangles`).toEqual(triangleSet(level.rig.indices));
  expect(level.row['collapse_log'], `${what}: collapse_log is the log's SHA-256`).toBe(logHash(level.log));
  expect(level.row['cross_joint_collapses'], `${what}: cross_joint_collapses is the recount`).toBe(crossJoint(level.log, dominant).length);
}
function expectMeasured(level: Level, what: string): { bind: number; posed: number } {
  const mine = measuredErrors(input, level.rig, POSED.bend);
  expect(Math.abs(Number(level.row['bind_error']) - mine.bind), `${what}: bind_error ${String(level.row['bind_error'])} against ${mine.bind} measured here`).toBeLessThan(SAMPLING);
  expect(Math.abs(Number(level.row['posed_error']) - mine.posed), `${what}: posed_error ${String(level.row['posed_error'])} against ${mine.posed} measured here`).toBeLessThan(SAMPLING);
  expect(level.row['level'], `${what}: the receipt's level`).toBe(1);
  expect(input.jointNames, `${what}: the worst joint is a joint of the skin`).toContain(level.row['worst_joint']);
  return mine;
}

describe(`${AC[1]} a two-bone arm simplified to a tenth, its log replayed and its posed error measured here`, () => {
  it(`${AC[1]} aware: the 5,000-triangle arm at 10% replays to its triangles with 0 collapses across the elbow, and at a 90 degree bend stays within the job's error`, () => {
    expect({ triangles: input.indices.length / 3, joints: input.jointNames }, 'the arm').toEqual({ triangles: ARM.triangles, joints: ['shoulder', 'elbow'] });
    const level = levelOf(runTool(mesh, atRatio(RATIO, ARM.error)));
    expect(trianglesOf(level), 'triangles of the level').toBeLessThanOrEqual(RATIO * ARM.triangles);
    expect(trianglesOf(level), 'triangles of the level').toBeGreaterThan(0);
    expect(crossJoint(level.log, dominant), 'collapses across dominant joints').toEqual([]);
    expectReplays(level, 'aware');
    const mine = expectMeasured(level, 'aware');
    expect(mine.posed, 'the aware level\'s posed error, measured here').toBeLessThanOrEqual(ARM.error);
    expect(Number(level.row['posed_error']), 'the aware level\'s posed error, as the job records it').toBeLessThanOrEqual(ARM.error);
  }, TIMEOUT);

  it(`${AC[1]} ignore: the same ratio crosses the elbow, records those collapses, and records a posed error higher than the aware level's and past the job's error at the elbow`, () => {
    const aware = levelOf(runTool(mesh, atRatio(RATIO, ARM.error)));
    const ignore = levelOf(runTool(mesh, atRatio(RATIO, ARM.error, 'ignore')));
    expect(crossJoint(ignore.log, dominant).length, 'collapses across dominant joints under ignore').toBeGreaterThan(0);
    expectReplays(ignore, 'ignore');
    const mine = expectMeasured(ignore, 'ignore');
    expect(mine.posed, 'the webbed level\'s posed error, measured here').toBeGreaterThan(ARM.error);
    expect(Number(ignore.row['posed_error']), 'the webbed level\'s posed error, as the job records it').toBeGreaterThan(Math.max(ARM.error, Number(aware.row['posed_error'])));
    expect(ignore.row['worst_joint']).toBe('elbow');
  }, TIMEOUT);
});

describe(`${AC[2]} ${AC[3]} levels are indices over the input's own vertices`, () => {
  const ratios = LOWER_RATIOS.slice(0, 3);
  const three = () => runTool(mesh, { levels: ratios.map((ratio) => ({ ratio })), error: NO_LIMIT, skin: 'aware' });

  it(`${AC[2]} three levels of the arm share one set of vertex accessors, byte for byte the input's vertices in the input's order`, () => {
    const wrote = three();
    const levels = ratios.map((_, k) => levelOf(wrote, k + 1).rig);
    for (const level of levels) {
      expect(level.attributeBytes, `${level.name}'s vertex data`).toEqual(input.attributeBytes);
      expect(level.accessors, `${level.name}'s vertex accessors are lod1's`).toEqual(levels[0]!.accessors);
      expect(level.jointNames, `${level.name}'s skin`).toEqual(input.jointNames);
    }
    expect(new Set(levels.map((l) => l.indices.length)).size, 'each level has indices of its own').toBe(levels.length);
  }, TIMEOUT);

  it(`${AC[3]} the joints and weights of every kept vertex hash to the input's at each of the three levels`, () => {
    const wrote = three();
    ratios.forEach((_, k) => {
      const { rig } = levelOf(wrote, k + 1);
      const kept = keptVertices(rig);
      expect(kept.length, `${rig.name} keeps vertices`).toBeGreaterThan(0);
      expect(skinHash(rig, kept), `${rig.name}: the geometry hash of its ${kept.length} kept vertices' joints and weights`).toBe(skinHash(input, kept));
    });
  }, TIMEOUT);
});
