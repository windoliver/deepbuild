// AC9 #195.ad1ad2e5: Text "128" in the shipped 3 × 5 font at scale 2, in a 320 × 180 indexed look, covers exactly the
// cells its glyph rows list, each as a 2 × 2 block of target pixels, with glyph origins 8 target pixels apart (advance 4
// at scale 2), the same indices on two GPUs; a glyph whose row is 4 cells wide in the 3 × 5 font is refused at pack
// check, naming the font and the glyph; and a planted renderer that sets the font through the outline rasterizer leaves
// a cell soft or missing and fails, naming the pixel
//
// `deep-gpu run` draws a text@1 item `font: "pixel@1/3x5"`, `scale: 2`, at target pixel (40, 30) of #464's 320 × 180
// indexed look at scale 4 (`film2d`, `targets: ["indices"]`); the wanted pixels come from the glyph rows of
// packs/pixel-1.0.0/pack.json, origin g at x = 40 + 8g. The two-GPU leg compares with the record DEEPBUILD_SECOND_GPU_RECORD_195
// names, BLOCKED without it. The pack check is `deep-show run`'s `install_pack`, as #161's suite drives it.
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { failsNaming, none, requireGpu, shown, type JsonObject } from '../../464/helpers.ts';
import { useDir } from '../../467/helpers.ts';
import { runShow } from '../../161/helpers.ts';
import {
  AC9, GLYPH_STEP, PIXEL_DIR, PIXEL_ID, TEXT, TEXT_SCALE, TIMEOUT, coverageFailures, drawText, readInstall, sameOnTwoGpus,
  shippedFont, useBuilds, wantedPixels, type PixelFont,
} from './helpers.ts';

const built = useBuilds();
const dir = useDir();
const made: string[] = [];
afterAll(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });

function the3x5(): PixelFont {
  const font = shippedFont('3x5');
  expect([font.cell, font.advance, font.advance * TEXT_SCALE], 'the shipped 3 × 5 font: cell [3, 5], advance 4, so origins 8 target pixels apart at scale 2').toEqual([[3, 5], 4, GLYPH_STEP]);
  for (const g of TEXT) {
    const rows = font.glyphs[g] ?? [];
    expect(rows.map((r) => r.length), `glyph '${g}' is five rows of three cells`).toEqual([3, 3, 3, 3, 3]);
    expect(rows.join('').includes('#'), `glyph '${g}' lists at least one cell`).toBe(true);
  }
  return font;
}

function withWideGlyph(glyph: string): string {
  const to = mkdtempSync(join(tmpdir(), 'deep-195-pack-'));
  made.push(to);
  cpSync(PIXEL_DIR, to, { recursive: true });
  const manifest = JSON.parse(readFileSync(join(to, 'pack.json'), 'utf8')) as JsonObject;
  const glyphs = ((manifest['fonts'] as JsonObject)['3x5'] as JsonObject)['glyphs'] as Record<string, string[]>;
  glyphs[glyph] = ['####', ...glyphs[glyph]!.slice(1)];
  writeFileSync(join(to, 'pack.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  return to;
}

describe(`${AC9} text in the shipped 3 × 5 pixel font on a 320 × 180 indexed look`, () => {
  it(`${AC9} "128" at scale 2 covers exactly the cells its glyph rows list, each a 2 × 2 block of target pixels, with glyph origins 8 target pixels apart`, () => {
    const want = wantedPixels(the3x5());
    requireGpu();
    const { indices } = drawText(built('deep-gpu'), dir());
    none(coverageFailures(indices, want), `${AC9} "128" on the index target`);
  }, TIMEOUT);

  it(`${AC9} "128" gives the same indices on two GPUs`, () => {
    the3x5();
    requireGpu();
    const { indices } = drawText(built('deep-gpu'), dir());
    sameOnTwoGpus('text128', { text128: indices.hash }, `${AC9} "128" in pixel@1/3x5`);
  }, TIMEOUT);

  it(`${AC9} a planted renderer that sets the font through the outline rasterizer leaves a cell soft or missing and fails, naming the pixel`, () => {
    const want = wantedPixels(the3x5());
    requireGpu();
    const { indices } = drawText(built('deep-gpu'), dir(), 'pixel_font_outlined');
    failsNaming(coverageFailures(indices, want), [/pixel \(\d+, \d+\)/], `${AC9} the planted pixel_font_outlined`);
  }, TIMEOUT);

  it(`${AC9} the pack check admits the shipped pixel@1 and refuses a copy whose 3 × 5 glyph Q has a row 4 cells wide, naming the font and the glyph`, () => {
    expect(shippedFont('3x5').glyphs['Q']?.map((r) => r.length), 'the shipped 3 × 5 glyph Q is five rows of three cells').toEqual([3, 3, 3, 3, 3]);
    const show = built('deep-show');
    const install = (folder: string) => readInstall(runShow(show, { evidence: mkdtempSync(join(dir(), 'evidence-')), packs: [], calls: [{ call: 'install_pack', id: PIXEL_ID, dir: folder }, { call: 'packs' }] }));
    const shipped = install(PIXEL_DIR);
    expect(shipped.problem, 'deep-show run installs the shipped pack').toBe('');
    expect([shipped.outcome, shipped.version, shipped.issues.filter((i) => i['severity'] !== 'warning')], `the pack check admits ${PIXEL_ID}@1.0.0 with no error`).toEqual(['installed', '1.0.0', []]);
    const wide = install(withWideGlyph('Q'));
    expect(wide.problem, 'deep-show run takes the copy').toBe('');
    expect(wide.outcome, `the copy whose glyph Q has a row "####" is refused: ${shown(wide.issues)}`).toBe('refused');
    const at = wide.issues.filter((i) => i['path'] === 'fonts/3x5/glyphs/Q');
    expect(at.length, `an issue at fonts/3x5/glyphs/Q: ${shown(wide.issues)}`).toBeGreaterThan(0);
    const what = at.map((i) => String(i['what'] ?? '')).join('\n');
    expect(what, 'its what names the font 3x5').toContain('3x5');
    expect(what, 'its what names the glyph Q').toMatch(/(^|[^A-Za-z0-9])Q([^A-Za-z0-9]|$)/);
  }, TIMEOUT);
});
