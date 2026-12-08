import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, bakeNav, runTool } from './helpers.ts';
import { wallFaults } from './judges.ts';
import { FACE_PLUS_Y, SPHERE, sphereLevel, sphereParams, wallLevel, wallParams } from './level.ts';

describe(`${AC[3]} wall links climb the 3 m box wall.on names, naming the box and the face; the 6 m and unnamed boxes get none; a named sphere is refused`, () => {
  it(`${AC[3]} with wall.rise [1.3, 5.5], each floor node facing the 3 m box's +x face within reach has a wall link to the nearest node on its top naming the box and +x, and no wall link climbs the 6 m named box or the 3 m unnamed one`, async () => {
    const g = await bakeNav(wallParams(), wallLevel(), 2);
    expect(wallFaults(g), 'the wall level holds its wall links').toEqual([]);
  }, TIMEOUT);

  it(`${AC[3]} a sphere named in wall.on is refused, naming it`, async () => {
    const a = await runTool(sphereParams(), sphereLevel());
    expect(a.refused, `the navigate tool refuses the sphere named in wall.on: ${JSON.stringify(Object.keys(a.outputs))}`).not.toBeNull();
    expect(a.refused!, 'the refusal names the sphere').toContain(SPHERE);
  }, TIMEOUT);

  it(`${AC[3]} a planted baker that names the face of the top it reached (wall_face_of_top) fails, naming the link`, async () => {
    const g = await bakeNav(wallParams(), wallLevel(), 2, 'wall_face_of_top');
    const named = wallFaults(g).filter((f) => f.startsWith('the wall link') && f.includes(`and face ${FACE_PLUS_Y}, not`));
    expect(named.length, `the judge names a wall link with the face +y (${FACE_PLUS_Y}): ${JSON.stringify(wallFaults(g).slice(0, 3))}`).toBeGreaterThan(0);
  }, TIMEOUT);
});
