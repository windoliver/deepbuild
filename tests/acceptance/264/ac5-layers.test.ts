import { describe, expect, it } from 'vitest';
import {
  AC, TIMEOUT, assetsOf, checkCall, checkedOf, errorsOf, frameAt, framesOf, layersInput, refusalOf, requireMetal, runGpu, show, textureInput,
  useGpu, useTemp, view3dCall, writeAsset, writeJson, type Asset,
} from './helpers.ts';
import { KTX2, KTX2_SIZE, MAP, MAPS, TILE_OP, textureCountOperator, tileDoc, writeMap, writeSolid } from './fixtures.ts';

const gpu = useGpu();
const temp = useTemp();
const DECODED_CAP = 64 * 1024 * 1024;
const BIG = 2048;

describe(`${AC[5]} a layered texture of 25 maps`, () => {
  it(`${AC[5]} 25 maps of 512² sampled at each layer equal each map sampled alone by pixel hash, and layer 30 reads layer 24`, () => {
    requireMetal();
    const out = temp();
    const maps = Array.from({ length: MAPS }, (_, k) => writeMap(out, k));
    const shas = maps.map((m) => m.sha);
    const assets = assetsOf(maps);
    const layered = (layer: number) => view3dCall({ doc: writeJson(out, `layer-${layer}`, tileDoc(`layer-${layer}-264`, layersInput(shas), layer)), size: [MAP, MAP], assets });
    const alone = (k: number) => view3dCall({ doc: writeJson(out, `alone-${k}`, tileDoc(`alone-${k}-264`, textureInput(shas[k]!), null)), size: [MAP, MAP], assets });
    const layers = Array.from({ length: MAPS }, (_, k) => k);
    const replies = runGpu(gpu(), out, [...layers.map(layered), layered(30), ...layers.map(alone)], 'AC5 the layers and the maps alone');
    const hash = (k: number, what: string): string | null => frameAt(framesOf(replies[k]!, what), 0, what).hash;
    const alones = layers.map((k) => hash(MAPS + 1 + k, `map ${k} alone`));
    expect(new Set(alones).size, 'the fixture: the 25 maps draw 25 different pictures').toBe(MAPS);
    const differ = layers.filter((k) => hash(k, `layer ${k}`) !== alones[k]).map((k) => `layer ${k}`);
    expect(differ, 'each layer sampled from the layered texture equals its map sampled alone').toEqual([]);
    expect(hash(MAPS, 'layer 30'), 'layer 30 is clamped into the count and reads layer 24').toBe(alones[MAPS - 1]);
  }, TIMEOUT);

  it(`${AC[5]} maps of two sizes or two formats are refused before any frame, naming the first layer that differs`, () => {
    requireMetal();
    const out = temp();
    const a = writeMap(out, 0);
    const b = writeMap(out, 1);
    const small = writeMap(out, 2, MAP / 2);
    const png = writeMap(out, 3, KTX2_SIZE);
    const ktx = writeAsset(out, KTX2(), 'ktx2');
    const cases: [string, Asset[], number][] = [['sizes', [a, b, small], 2], ['formats', [png, ktx], 1]];
    const replies = runGpu(gpu(), out, cases.map(([name, list]) => view3dCall({
      doc: writeJson(out, name, tileDoc(`${name}-264`, layersInput(list.map((m) => m.sha)), 0)), size: [MAP, MAP], assets: assetsOf(list),
    })), 'AC5 the mismatched layers');
    const wrong = cases.flatMap(([name, , k], i) => {
      const r = refusalOf(replies[i]!, `AC5 layers of two ${name}`);
      const path = `items/${TILE_OP}/params/inputs/maps/from/texture/layers/${k}`;
      return r.code === 'operator_type' && new RegExp(`${path}(?![0-9])`).test(r.reason) ? [] : [`layers of two ${name}: expected operator_type naming ${path}, got ${show(r.raw, 600)}`];
    });
    expect(wrong, wrong.join('\n')).toEqual([]);
  }, TIMEOUT);

  it(`${AC[5]} a layered texture counts once against the operator's 8 textures and each layer in full against the decoded-image cap`, () => {
    requireMetal();
    const out = temp();
    const small = Array.from({ length: MAPS }, (_, k) => writeMap(out, k, 64));
    const singles = Array.from({ length: 8 }, (_, k) => writeSolid(out, 64, [20 * k, 128, 255 - 20 * k]));
    const assets = assetsOf([...small, ...singles]);
    const layers = small.map((m) => m.sha);
    const bigs = Array.from({ length: 4 }, (_, k) => writeSolid(out, BIG, [60 * k, 90, 200]));
    const replies = runGpu(gpu(), out, [
      checkCall(textureCountOperator('eight', singles.slice(0, 7).map((m) => m.sha), layers), { class: 'showpiece', assets }),
      checkCall(textureCountOperator('nine', singles.map((m) => m.sha), layers), { class: 'showpiece', assets }),
      view3dCall({ doc: writeJson(out, 'big', tileDoc('big-264', layersInput(bigs.map((m) => m.sha)), 0, [256, 256])), size: [256, 256], assets: assetsOf(bigs) }),
    ], 'AC5 the counts');
    const eight = checkedOf(replies[0], 'AC5 seven maps and a layered texture');
    expect(eight.outcome, `seven maps and a 25-layer texture are 8 textures, and check: ${show(eight.issues)}`).toBe('accepted');
    const nine = checkedOf(replies[1], 'AC5 eight maps and a layered texture');
    expect(nine.outcome, `eight maps and a layered texture are 9 textures: ${show(nine.raw, 800)}`).toBe('refused');
    expect(errorsOf(nine, 'operator_limit').length, `refused operator_limit: ${show(nine.issues)}`).toBeGreaterThan(0);
    const big = refusalOf(replies[2]!, 'AC5 four 2048² layers');
    const bytes = Number(big.raw['decoded_bytes']);
    expect([big.code, bytes >= 4 * BIG * BIG * 4 && bytes > DECODED_CAP],
      `four 2048² layers count in full, past the 64 MiB decoded-image cap: over_budget with decoded_bytes: ${show(big.raw, 600)}`).toEqual(['over_budget', true]);
  }, TIMEOUT);
});
