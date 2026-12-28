import { describe, expect, it } from 'vitest';
import { failsNaming, none, requireMetal, useDir, useGpu } from '../../423/helpers.ts';
import { CLIP, POINTERS, pointerClipGlb } from './fixtures.ts';
import { AC, TIMEOUT, admittedMesh, arr, obj, probeOne, putFile, shown, viewOf, warningsOf, type JsonObject, type Planted } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const ITEM = 'leafy';
const ORDER = [POINTERS.baseColor, POINTERS.emissiveStrength, POINTERS.translation, POINTERS.weights, POINTERS.light, POINTERS.yfov];
const UNMAPPED: string[] = [POINTERS.light, POINTERS.yfov];

function pointerFailures(entry: JsonObject): string[] {
  const mesh = admittedMesh(entry, 'the pointer clip');
  const clips = arr(mesh['animations'], 'probe.mesh.animations').map((a, i) => obj(a, `animations[${i}]`));
  const clip = clips.find((a) => a['name'] === CLIP);
  expect(clip, `the probe lists the clip ${CLIP}: ${shown(mesh['animations'])}`).toBeDefined();
  expect(clip!['channels'], `${CLIP} holds the file's six channels`).toBe(6);
  const dropped = arr(clip!['dropped'], `${CLIP}.dropped`).map(String);
  const failures: string[] = [];
  for (const pointer of ORDER) {
    const isDropped = dropped.includes(pointer);
    if (UNMAPPED.includes(pointer) && !isDropped) failures.push(`${CLIP}'s dropped doesn't list ${pointer}, which no field of a mesh asset holds`);
    if (!UNMAPPED.includes(pointer) && isDropped) failures.push(`${CLIP}'s dropped lists ${pointer}, which the import maps to its field`);
  }
  for (const pointer of dropped) if (!ORDER.includes(pointer as (typeof ORDER)[number])) failures.push(`${CLIP}'s dropped lists ${pointer}, which the file doesn't hold`);
  return failures;
}

const probed = (planted?: Planted): JsonObject => probeOne(gpu(), dir(), pointerClipGlb(), 'the pointer clip', planted);

describe(`${AC[6]} KHR_animation_pointer channels map where the design has a field and are listed in dropped elsewhere`, () => {
  it(`${AC[6]} exactly the light's and the camera's pointers are in the clip's dropped, each with a warning naming the item`, () => {
    none(pointerFailures(probed()), 'the clip drops exactly the light and camera pointers');
    requireMetal();
    const warnings = warningsOf(viewOf(gpu(), dir(), 'doc-435-pointers', ITEM, putFile(dir(), pointerClipGlb()), { position: [0, 1, 4], target: [0.3, 0.3, 0], fov: 40 }), 'the pointer clip view')
      .filter((w) => w.what === 'animation_pointer');
    expect(warnings.map((w) => ({ item: w.item, animation: w.animation, pointer: w.pointer })).sort((a, b) => String(a.pointer).localeCompare(String(b.pointer))), `one animation_pointer warning per dropped pointer, naming the item: ${JSON.stringify(warnings)}`)
      .toEqual(UNMAPPED.map((pointer) => ({ item: ITEM, animation: CLIP, pointer })).sort((a, b) => a.pointer.localeCompare(b.pointer)));
  }, TIMEOUT);

  it(`${AC[6]} a planted importer that ignores pointers lists neither and fails, naming the first pointer`, () => {
    failsNaming(pointerFailures(probed('pointers_ignored')), [POINTERS.light], 'the clip under pointers_ignored');
  }, TIMEOUT);

  it(`${AC[6]} a planted importer that drops the four pointers it maps fails, naming the first pointer`, () => {
    failsNaming(pointerFailures(probed('pointers_all_dropped')), [POINTERS.baseColor], 'the clip under pointers_all_dropped');
  }, TIMEOUT);
});
