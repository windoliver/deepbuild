import { expect, it } from 'vitest';
import { BUILD_BOUND, CEILING, byteCount, generatedCanvasSkill, kindsSection } from './helpers.ts';

it("#3829.4575e2c2 the Kinds section of the canvas skill scripts/canvas-skill.mjs writes from deep-show's kinds dump is at most 10,000 bytes", async () => {
  const section = kindsSection(await generatedCanvasSkill());
  expect(section, 'the generated canvas skill has a section headed "## Kinds"').toBeDefined();
  expect(byteCount(section ?? ''), 'bytes of the Kinds section of the generated canvas skill').toBeLessThanOrEqual(CEILING);
}, BUILD_BOUND + 900_000);
