import { copyFileSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, DARK_SKY, SHA, TIMEOUT, asItem, assetsOf, box, clone, coreColor, criterion, evidenceDir, frameOf, inconclusive, ortho, requireGpu, runGpu, sceneDoc,
  sourcePass, unlit, useBin, useDir, view3dCall, writeAsset, writeJson, type JsonObject,
} from './helpers.ts';
import { LEVELS_WGSL, fxLevels, levelsFixturePixel } from './fixtures.ts';
import { TOON_ID, TOON_SIZE, toonFigure, toonManifest, writePack } from './packs.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();
const LEVELS_SIZE: [number, number] = [512, 256];

function levelsFigure(source: ReturnType<typeof writeAsset>): JsonObject {
  const items: Record<string, JsonObject> = { cam: ortho(LEVELS_SIZE[0], 64), sky: DARK_SKY };
  for (let k = 0; k < 8; k++) {
    for (const [row, y] of [[0, 8], [1, 24]] as const) {
      const [r, g, b] = levelsFixturePixel(k * 8, y);
      items[`m${row}${k}`] = unlit([r / 255, g / 255, b / 255]);
      items[`b${row}${k}`] = box([0.95, 0.95, 0.1], [-3.5 + k, row === 0 ? 0.55 : -0.55, 0], { material: `m${row}${k}` });
    }
  }
  const shipped = fxLevels();
  const inputs = clone(shipped['inputs'] as JsonObject);
  inputs['src'] = coreColor;
  items['levels'] = asItem(sourcePass('levels-in-the-subset', inputs, source, 'wgsl', { cost: shipped['cost']! }));
  return sceneDoc('levels-shown-205', LEVELS_SIZE, items);
}

describe(`${AC[17]} one taste call on the renderer's own screenshots`, () => {
  it(`${AC[17]} the levels fixture and a toon@1 figure drawn with its material, outline and scatter graphs, taken from the renderer's own output, and the recorded taste call says they look right`, () => {
    requireGpu();
    const out = dir();
    const source = writeAsset(out, LEVELS_WGSL, 'wgsl');
    const pack = writePack(out, 'toon-1.0.0', toonManifest());
    const [levels, toon] = runGpu(gpu(), out, [
      view3dCall(writeJson(out, 'levels.json', levelsFigure(source)), LEVELS_SIZE, { assets: assetsOf(source) }),
      view3dCall(writeJson(out, 'toon.json', toonFigure('toon-shown-205')), TOON_SIZE, { packs: [{ id: TOON_ID, dir: pack }] }),
    ]);
    const keep = evidenceDir();
    const shots = [['levels', levels], ['toon', toon]].map(([name, reply]) => {
      const f = frameOf(reply as JsonObject, `the ${String(name)} figure`);
      expect(f['final'], `the ${String(name)} figure's final target is written, named by its SHA-256`).toMatch(SHA);
      const kept = join(keep, `${String(name)}-${String(f['final'])}.png`);
      copyFileSync(join(out, `${String(f['final'])}.png`), kept);
      console.log(`screenshot for the taste call: ${kept}`);
      return String(f['final']);
    });
    const path = process.env['DEEPBUILD_TASTE_205'];
    if (!path || !existsSync(path)) inconclusive(`no taste call is recorded on these screenshots (${shots.join(', ')}); record yours in a file named by DEEPBUILD_TASTE_205`);
    const record = JSON.parse(readFileSync(path, 'utf8')) as { criterion?: string; by?: string; screenshots?: string[]; call?: string };
    const same = JSON.stringify([...(record.screenshots ?? [])].sort()) === JSON.stringify([...shots].sort());
    if (record.criterion !== criterion(17) || record.by !== 'you' || !same) inconclusive(`the recorded taste call at ${path} isn't yours on these screenshots (${shots.join(', ')})`);
    expect(record.call, 'your taste call').toBe('looks_right');
  }, TIMEOUT);
});
