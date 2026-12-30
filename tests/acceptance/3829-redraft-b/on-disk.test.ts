import { expect, it } from 'vitest';
import { CANVAS, CEILING, byteCount, kindsSection, readCanvasSkill } from './helpers.ts';

it('#3829.4575e2c2 the Kinds section of skills/deepbuild-canvas/SKILL.md as the checkout holds it is at most 10,000 bytes', () => {
  const section = kindsSection(readCanvasSkill());
  expect(section, `${CANVAS} has a section headed "## Kinds"`).toBeDefined();
  expect(byteCount(section ?? ''), `bytes of the Kinds section of ${CANVAS}`).toBeLessThanOrEqual(CEILING);
});
