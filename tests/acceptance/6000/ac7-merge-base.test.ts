import { describe, it } from 'vitest';
import { HELD, TRIANGLES, look, room, yard } from './fixtures.ts';
import { AC, arr, drawing, frameOf, none, obj, requireMetal, runGpu, shown, useBin, useDir, useMergeBaseGpu, type JsonObject, type JsonValue } from './helpers.ts';
import { heldDrawFailures } from './judges.ts';

const gpu = useBin('deep-gpu');
const mergeBase = useMergeBaseGpu();
const dir = useDir();
const TARGETS = ['final', 'linear', 'ids'] as const;
const FIXTURES: Record<string, JsonObject> = {
  'the wall': room({ as: 'none', wall: true }), 'the zoomed room': room({ as: 'none', fov: 30 }), 'the roof': room({ as: 'none', roof: true, ground: false, ambient: false }),
  'the ground': yard({ as: 'none' }), 'the mirror floor': yard({ as: 'none', floor: 'mirror' }), 'the calm pond': yard({ as: 'none', floor: 'pond' }), 'the second camera': yard({ as: 'none', through: 'cam_b' }),
};
interface Counted { rows: JsonObject[]; maps: JsonValue[] }
function countedFrame(reply: JsonObject, what: string): Counted {
  const frame = frameOf(reply, what);
  const maps = arr(obj(frame['cascades'], `${what}: cascades`)['maps'], `${what}: its shadow maps`).map((m) => obj(m, `${what}: a shadow map`));
  return { rows: arr(frame['draws'], `${what}: draws`).map((d) => obj(d, `${what}: a draw`)), maps: maps.map((m) => [m['key']!, m['texel_m']!, m['clip']!]) };
}

describe(`${AC[7]} what the feature costs a frame`, () => {
  it(`${AC[7]} with no held item every fixture draws the merge base's frame byte for byte, and with one the room doesn't`, () => {
    requireMetal();
    const out = dir(); const base = mergeBase(); const names = Object.keys(FIXTURES);
    const draw = (bin: string): JsonObject[] => runGpu(bin, out, names.map((name) => drawing(out, FIXTURES[name]!, look())));
    const [before, after] = [draw(base.bin), draw(gpu())];
    const [held] = runGpu(gpu(), out, [drawing(out, room({ as: 'held', wall: true }), look())]);
    const wall = frameOf(before[0]!, 'the wall at the merge base');
    none([
      ...names.flatMap((name, i) => TARGETS.flatMap((target) => {
        const [is, was] = [frameOf(after[i]!, name)[target], frameOf(before[i]!, `${name} at the merge base`)[target]];
        return typeof was === 'string' && is === was ? [] : [`${name}: its ${target} target is ${shown(is)}, and ${shown(was)} at the merge base ${base.sha.slice(0, 12)}`];
      })),
      ...TARGETS.filter((target) => frameOf(held!, 'the held box at the wall')[target] === wall[target]).map((target) => `the wall with ${HELD} before it still draws the merge base's ${target} target`),
    ], 'the fixtures against the merge base');
  });

  it(`${AC[7]} a held box adds one depth clear and its own 12 triangles to its camera's passes, and nothing to a shadow map or to a second camera's passes`, () => {
    requireMetal();
    const out = dir();
    const scenes = (['cam_a', 'cam_b'] as const).flatMap((through) => (['held', 'none'] as const).map((as) => yard({ as, through })));
    const [heldA, bareA, heldB, bareB] = runGpu(gpu(), out, scenes.map((d) => drawing(out, d, look(), { counts: true, cascades: true }))).map((reply, i) => countedFrame(reply, `frame ${i}`));
    none([
      ...(bareA!.rows.length > 0 && bareA!.maps.length > 0 ? [] : [`the yard lists no draws or no shadow maps to compare: ${shown(bareA as unknown as JsonValue)}`]),
      ...heldDrawFailures(heldA!.rows, bareA!.rows, HELD, TRIANGLES),
      ...([['cam_a', heldA, bareA], ['cam_b', heldB, bareB]] as const).filter(([, held, bare]) => JSON.stringify(held!.maps) !== JSON.stringify(bare!.maps)).map(([cam]) => `${HELD} changes the shadow maps drawn for ${cam}`),
      ...(JSON.stringify(heldB!.rows) === JSON.stringify(bareB!.rows) ? [] : [`the second camera's frame issues ${shown(heldB!.rows, 900)}, and ${shown(bareB!.rows, 900)} without ${HELD}`]),
    ], 'the draws a held box adds');
  });
});
