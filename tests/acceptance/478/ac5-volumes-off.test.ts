import { describe, it } from 'vitest';
import {
  AC, type JsonObject, bankDoc, hashOf, mistDoc, none, only, refusalNames, refusalOf, requireMetal, runGpu, shown, useDir, useGpu, view3dCall, volume, volumesOf,
  writeJson,
} from './helpers.ts';

const ID = AC[5];
const bin = useGpu();
const dir = useDir();
const SIZE: [number, number] = [320, 200];

describe(`${ID} where volumes are off`, () => {
  it(`${ID} a document draws its fog and height fog byte for byte as the same document with no volume items, as today's mist`, () => {
    requireMetal();
    const out = dir();
    const off = (name: string, doc: JsonObject): JsonObject => view3dCall({ doc: writeJson(out, name, doc), size: SIZE, rung: 'effects_off', volumes: true });
    const [withVolumes, withoutVolumes, mist] = runGpu(bin(), out, [
      off('with-volumes', mistDoc()), off('without-volumes', mistDoc({ volumes: false })), off('mist', mistDoc({ volumes: false, froxels: false })),
    ]);
    const a = only(withVolumes!, 'with volume items'); const b = only(withoutVolumes!, 'with no volume items'); const c = only(mist!, 'with no volume items and no grid');
    const key = volumesOf(a, 'with volume items');
    const failures: string[] = [];
    if (key.on) failures.push('the frame drawn at the effects_off rung reports volumes on');
    if (key.fog !== 'mist') failures.push(`the frame's key says its fog drew as ${key.fog}, not mist`);
    if (hashOf(a, 'with volume items') !== hashOf(b, 'with no volume items')) failures.push(`the document with volume items (${a.pixel_hash}) differs from the same document with none (${b.pixel_hash})`);
    if (hashOf(a, 'with volume items') !== hashOf(c, 'today\'s mist')) failures.push(`the document with volume items (${a.pixel_hash}) differs from today's mist, the same document with no volume items and no grid (${c.pixel_hash})`);
    none(failures, 'fog and height fog with volumes off');
  }, 1_800_000);

  it(`${ID} a cloud layer that names a puff group draws it, and the frame's key names it`, () => {
    requireMetal();
    const out = dir();
    const off = (name: string, doc: JsonObject): JsonObject => view3dCall({ doc: writeJson(out, name, doc), size: SIZE, rung: 'effects_off', volumes: true });
    const [layer, bankOnly, empty] = runGpu(bin(), out, [off('layer', bankDoc()), off('bank-only', bankDoc({ layer: false })), off('empty', bankDoc({ layer: false, bank: false }))]);
    const a = only(layer!, 'the layer naming its bank'); const b = only(bankOnly!, 'the bank alone'); const e = only(empty!, 'neither');
    const failures: string[] = [];
    if (hashOf(b, 'the bank alone') === hashOf(e, 'neither')) failures.push('the fixture\'s puff bank draws nothing in view');
    if (hashOf(a, 'the layer naming its bank') !== hashOf(b, 'the bank alone')) failures.push(`the layer whose fallback is the bank (${a.pixel_hash}) doesn't draw as the bank alone (${b.pixel_hash})`);
    const key = volumesOf(a, 'the layer naming its bank');
    if (key.items['layer'] !== 'bank') failures.push(`the frame's key says the layer drew ${JSON.stringify(key.items['layer'])}, not its fallback bank`);
    none(failures, 'the cloud layer with volumes off');
  }, 1_800_000);

  it(`${ID} a figure or a data view that names a volume is refused, naming it`, () => {
    requireMetal();
    const out = dir();
    const doc = (cls: string): JsonObject => ({ ...mistDoc({ volumes: false }), id: `mist-${cls}`, budget: { class: cls }, items: { ...(mistDoc({ volumes: false })['items'] as JsonObject), haze: { id: 'haze', name: 'haze', order: 'a900', layer: 'main', ...volume({ kind: 'fog', shape: 'world', density: 0.01 }) } } });
    const replies = runGpu(bin(), out, ['figure', 'data_view'].map((cls) => view3dCall({ doc: writeJson(out, cls, doc(cls)), size: SIZE })));
    const failures: string[] = [];
    ['figure', 'data_view'].forEach((cls, i) => {
      const r = refusalOf(replies[i]!, `a ${cls} with a fog volume`);
      if (!refusalNames(r, 'haze')) failures.push(`the ${cls}'s refusal doesn't name the volume haze: ${shown(r)}`);
    });
    none(failures, 'volumes in a figure and a data view');
  }, 1_800_000);
});
