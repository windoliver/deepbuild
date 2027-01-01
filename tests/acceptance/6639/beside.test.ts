import { expect, it } from 'vitest';
import { AC, coldStarts } from './helpers.ts';

it(`${AC[2]} a cold start that draws a cut, a blended and a transmitting material makes the merge base's pipelines by name, each as often`, async () => {
  const { base, change } = await coldStarts();
  expect(base.made, 'the merge base makes the cut, the see-through pipelines and the blend over glass for this scene').toMatchObject({ 'scene3d.cut_clear': 1, 'scene3d.blend': 2, 'scene3d.transmission': 1 });
  expect(change.made, 'what the device made, by name and count').toEqual(base.made);
  expect(change.pipelines, 'the device\'s own count of the pipelines it made').toBe(base.pipelines);
}, 3_600_000);

it(`${AC[3]} a scene with a cut, a blended and a transmitting material draws the merge base's bytes`, async () => {
  const { base, change } = await coldStarts();
  expect({ picture: change.picture, raised: change.raised }, 'the picture\'s SHA-256, and no error from the device').toEqual({ picture: base.picture, raised: [] });
}, 3_600_000);
