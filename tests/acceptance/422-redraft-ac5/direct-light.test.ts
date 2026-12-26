import { expect, test } from 'vitest';
import { TIMEOUT, useGpu } from '../178/helpers.ts';
import {
  AC, DARK_SKY, PLAIN_LOOK, box, camera, failsNaming, frameAt, framesOf, material, none, readIds, readLinear, runGpu, sessionDoc, sun,
  useDir, view3dCall, writeJson, type GpuPlanted, type JsonObject,
} from '../422/helpers.ts';
import { insideOutline, missedReference } from './match.ts';
import { CAMERA, LUX, MATERIALS, PANEL, PANELS, SUN, expectedPixels } from './panels.ts';

const bin = useGpu();
const dir = useDir();

function missedPanels(planted?: GpuPlanted): string[] {
  const items: Record<string, JsonObject> = { cam: camera(CAMERA.position, CAMERA.target, CAMERA.fov), sky: DARK_SKY, key: sun(LUX, SUN) };
  for (const [name, m] of Object.entries(MATERIALS)) items[`${name}_material`] = material({ base_color: [...m.base, 1], metallic: m.metallic, roughness: m.roughness });
  for (const panel of PANELS) items[panel.id] = box(PANEL, { pos: panel.pos, rot: panel.rot }, { material: `${panel.material}_material` });
  const doc = writeJson(dir(), 'panels', sessionDoc('bare-parts-under-one-sun', CAMERA.size, items));
  const [reply] = runGpu(bin(), dir(), [view3dCall({ doc, look: PLAIN_LOOK, size: CAMERA.size, frames: 1, capture: [0], targets: ['final', 'linear', 'ids'] })], planted);
  const frame = frameAt(framesOf(reply!, 'the panels'), 0, 'the panels');
  const drawn = readLinear(dir(), frame.linear, CAMERA.size, 'the linear target');
  const ids = readIds(dir(), frame, 'the object IDs');
  return PANELS.flatMap((panel) => {
    const expected = expectedPixels(panel);
    const judged = insideOutline(expected, ids.at, (id) => id === panel.id);
    expect(judged.length, `${panel.id} is drawn where the reference has its pixels`).toBeGreaterThan(0.9 * expected.length);
    return missedReference(panel.id, judged, drawn.at);
  });
}

test(`${AC[5]}: under one sun alone a dielectric, a colored dielectric, a colored metal and a part metal each match the CPU reference of the design's lobes within 1%`, () => {
  none(missedPanels(), 'every panel matches the reference within 1%');
}, TIMEOUT);

test(`${AC[5]}: a program that leaves out what the specular lobe adds back misses the reference of the colored metal and the part metal`, () => {
  failsNaming(missedPanels('uncompensated_lobe'), ['colored_metal', 'part_metal'], 'the program that leaves out what the specular lobe adds back');
}, TIMEOUT);
