import { describe, it } from 'vitest';
import { AC, caught, checkExport, fails, none, outcomeOf, passes, planted } from './helpers.ts';
import { CAP, FLAT, LIT, NOISE } from './spheres.ts';

const angleDeg = (v: number[], w: number[]): number => {
  const dot = v.reduce((s, x, i) => s + x * w[i]!, 0) / (Math.hypot(...v) * Math.hypot(...w));
  return Math.acos(Math.max(-1, Math.min(1, dot))) * 180 / Math.PI;
};

async function lightingProblems(): Promise<string[]> {
  const lighting = await checkExport('packages/jobs/meshgen/check/lighting.mjs', 'lighting');
  const problems: string[] = [];
  const lit = await outcomeOf('the sphere lit from above in its base colour', problems, () => lighting(LIT, {}));
  const found = fails('the sphere lit from above in its base colour', lit, problems);
  if (lit) {
    const explained = lit['explained'];
    const direction = lit['direction'];
    if (typeof explained !== 'number' || !(explained > 0.9)) problems.push(`the lit sphere's explained is ${JSON.stringify(explained)}, not over 0.9`);
    if (!Array.isArray(direction) || direction.length !== 3 || !direction.every((d) => typeof d === 'number')) problems.push(`the lit sphere's direction is ${JSON.stringify(direction)}, not [x, y, z]`);
    else if (!(angleDeg(direction as number[], [0, 1, 0]) < 5)) problems.push(`the lit sphere's light direction ${JSON.stringify(direction)} is ${angleDeg(direction as number[], [0, 1, 0]).toFixed(2)} degrees from up, not within 5`);
    if (lit['map'] !== 'lit_sphere_base') problems.push(`the lit sphere's map is ${JSON.stringify(lit['map'])}, not lit_sphere_base`);
    if (found.length && !found.some((line) => line.includes('lit_sphere_base'))) problems.push(`the lit sphere's failure doesn't name the map lit_sphere_base: ${found.join(' | ')}`);
  }
  for (const [label, glb] of [['the flat base colour sphere', FLAT], ['the painted noise sphere', NOISE], ['the red cap over white gills sphere', CAP]] as const) {
    passes(label, await outcomeOf(label, problems, () => lighting(glb, {})), problems);
  }
  return problems;
}

describe(`${AC[6]} asset.lighting finds light painted into a base colour map`, () => {
  it(`${AC[6]} a one-hue sphere lit 0.2 + 0.3 x (1 + n.up) fails with explained over 0.9 and a direction within 5 degrees of up, naming the map, while the flat, noise and red cap over white gills spheres pass`, async () => {
    none(await lightingProblems());
  });

  it(`${AC[6]} planted lighting-ungrouped fits the red cap over white gills as one group and the criterion catches it`, async () => {
    caught(await planted('lighting-ungrouped', lightingProblems), 'red cap over white gills');
  });
});
