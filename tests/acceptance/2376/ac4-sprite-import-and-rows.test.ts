import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { decodePng } from '../161/helpers.ts';
import { PICTURE_CELL, SIXTY_FOUR, pictureOfSixtyFourColors } from './fixtures.ts';
import { AC, REPO, TIMEOUT, gridFailures, paletteAssetOf, runTool, sha256, type Json } from './helpers.ts';

const IMPORT = join(REPO, 'packages', 'jobs', 'import');
const ASSET_TOOLS = join(REPO, 'packages', 'jobs', 'asset-tools');
const sixtyFour = paletteAssetOf(SIXTY_FOUR);
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

async function toolsRegisteredBy(plugin: string): Promise<{ kind: string; d: Json }[]> {
  const tools: { kind: string; d: Json }[] = [];
  const deep = new Proxy({}, {
    get: (_t, name) => {
      if (name === 'then') return undefined;
      if (name === 'registerJobTool') return async (kind: unknown, d: unknown) => { tools.push({ kind: String(kind), d: JSON.parse(JSON.stringify(d ?? {})) as Json }); };
      return async () => undefined;
    },
  });
  const m = (await import(pathToFileURL(join(plugin, 'index.ts')).href)) as { default: (d: unknown) => Promise<void> };
  await m.default(deep);
  return tools;
}

async function entryOf(plugin: string, kind: string, tool: RegExp): Promise<string> {
  const tools = (await toolsRegisteredBy(plugin)).filter((t) => t.kind === kind);
  const found = tools.find((t) => tool.test(String(t.d['tool'])));
  expect(found ? '' : `${plugin.slice(REPO.length)} registers no tool matching ${tool} for ${kind}; it registers ${tools.map((t) => t.d['tool']).join(', ') || 'none'}`).toBe('');
  const run = found!.d['run'] as Json;
  return join(plugin, String(run['dir']), String(run['entry']));
}

function sheetJsonOf(frames: number, side: number): Buffer {
  return Buffer.from(JSON.stringify({
    frames: Array.from({ length: frames }, (_, k) => ({
      filename: `walk ${k}`, frame: { x: k * side, y: 0, w: side, h: side }, rotated: false, trimmed: false,
      spriteSourceSize: { x: 0, y: 0, w: side, h: side }, sourceSize: { w: side, h: side }, duration: 100,
    })),
    meta: { image: 'sheet.png', size: { w: frames * side, h: side }, frameTags: [{ name: 'walk', from: 0, to: frames - 1, direction: 'forward' }] },
  }));
}

function opaqueColorsOf(pngs: Buffer[]): string[] {
  const seen = new Set<string>();
  for (const bytes of pngs) {
    const { rgba } = decodePng(bytes);
    for (let i = 0; i < rgba.length; i += 4) if (rgba[i + 3] === 255) seen.add(`#${[rgba[i]!, rgba[i + 1]!, rgba[i + 2]!].map((v) => v.toString(16).padStart(2, '0')).join('')}`);
  }
  return [...seen].sort();
}

describe(`${AC[4]} the 64-color palette asset on the sprite import and sprite.rows`, () => {
  it(`${AC[4]} the sprite import takes the 64-color palette asset by ID and imports a sheet of 8 frames holding all 64 colors, every frame passing pixel.grid by that ID`, async () => {
    const entry = await entryOf(IMPORT, 'import', /^sprites?-import@\d+\.\d+\.\d+$/);
    const params = { from: 'sprites', file: '.json', layers: 'merge', palette: sha256(sixtyFour) };
    const ran = runTool(entry, params, { file: sheetJsonOf(8, PICTURE_CELL).toString('base64'), image: [pictureOfSixtyFourColors().toString('base64')], palette: [sixtyFour.toString('base64')] });
    expect(ran.refused, 'the sprite import with the 64-color palette isn\'t refused').toBeNull();
    const frames = Object.values(ran.outputs).filter((b) => b.subarray(0, 8).equals(PNG_SIGNATURE));
    expect(opaqueColorsOf(frames), 'the imported frames hold all 64 colors').toEqual([...SIXTY_FOUR].sort());
    const failures = await gridFailures(frames.map((bytes, i) => ({ name: `frame ${i + 1}`, bytes })), sha256(sixtyFour), PICTURE_CELL, [sixtyFour]);
    expect(failures, 'every imported frame passes pixel.grid by the 64-color palette\'s ID').toEqual([]);
  }, TIMEOUT);

  it(`${AC[4]} sprite.rows refuses the 64-color palette asset with palette.too_large_to_draw naming 64 and 32, and writes nothing`, async () => {
    const entry = await entryOf(ASSET_TOOLS, 'sprite.rows', /^.+@\d+\.\d+\.\d+$/);
    const params = { palette: sha256(sixtyFour), cell: [PICTURE_CELL, PICTURE_CELL], legend: { '.': 'none', a: 0, b: 63 }, frames: [Array.from({ length: PICTURE_CELL }, (_, y) => (y % 2 ? 'abababab' : 'a......b'))] };
    const ran = runTool(entry, params, { palette: [sixtyFour.toString('base64')] });
    expect(ran.refused ?? `not refused; it wrote ${Object.keys(ran.outputs).join(', ')}`, 'refused with palette.too_large_to_draw naming 64 and 32').toMatch(/palette\.too_large_to_draw(?=.*\b64\b)(?=.*\b32\b)/s);
    expect(Object.keys(ran.outputs), 'the refused sprite.rows writes nothing').toEqual([]);
  }, TIMEOUT);
});
