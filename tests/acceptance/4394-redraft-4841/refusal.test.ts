import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  baseSide, binPath, buildOn, caption, freshDir, glyphFonts, headSide, raster, refusalProblems, shown, tamper, type Obj, type Pack,
  type Side,
} from '../4394/helpers.ts';
import { packBeside, sideFontFolder } from './helpers.ts';

let head: Side;
let base: Side;
const packs: Pack[] = [];

const RENDER = { crate: 'deep-marks-render', bin: 'deep-canvas-render' };
const CJK = caption('面积和周长', 'zh-Hans');
const ARABIC = caption('مساحة الحقل', 'ar');
const LATIN = caption('Area of the field');

beforeAll(() => {
  head = headSide();
  base = baseSide();
  buildOn(head, [RENDER]);
  buildOn(base, [RENDER]);
}, 4 * 3_600_000);

afterAll(() => {
  for (const p of packs) rmSync(p.dir, { recursive: true, force: true });
});

function pack(side: Side, prefix: string, change: (fonts: string) => void): Pack {
  const p = packBeside(binPath(side, RENDER.bin), prefix, sideFontFolder(side));
  packs.push(p);
  change(p.fonts);
  return p;
}

function line(doc: Obj, extra: Obj = {}): Obj {
  return { out: join(freshDir('png'), 'out.png'), doc, look: 'clean', ...extra };
}

const outsidePack = (answer: Obj, fonts: string): string[] =>
  glyphFonts(answer).filter((f) => f === null || !(f.startsWith(`${fonts}/`) || f.startsWith('crates/deep-text/fonts/')) || /^\/(System|Library)\//.test(f)).map(String);

describe('#4394 AC3 a tampered or missing pack file is refused deterministically against the embedded SHA-256 digests, with no system-font fallback', () => {
  it('AC3 a Han caption beside a pack whose NotoSansSC-Regular.otf has one byte flipped is refused naming that file, the same way in two runs', () => {
    const p = pack(head, 'ac3-tampered', (fonts) => tamper(join(fonts, 'NotoSansSC-Regular.otf')));
    const runs = [raster(p.exe, [line(CJK)]), raster(p.exe, [line(CJK)])];
    for (const run of runs) expect(refusalProblems(run, 0, 'NotoSansSC-Regular.otf')).toEqual([]);
    expect(shown(runs[0]!.answers[0] ?? runs[0]!.status), 'the second refusal is the first one').toBe(shown(runs[1]!.answers[0] ?? runs[1]!.status));
  }, 600_000);

  it('AC3 an Arabic caption beside a pack missing NotoSansArabic-Regular.ttf, and a Latin caption beside one whose InterVariable.ttf is tampered, are each refused naming the file', () => {
    const missing = pack(head, 'ac3-missing', (fonts) => rmSync(join(fonts, 'NotoSansArabic-Regular.ttf')));
    const inter = pack(head, 'ac3-inter', (fonts) => tamper(join(fonts, 'InterVariable.ttf')));
    expect(refusalProblems(raster(missing.exe, [line(ARABIC)]), 0, 'NotoSansArabic-Regular.ttf')).toEqual([]);
    expect(refusalProblems(raster(inter.exe, [line(LATIN)]), 0, 'InterVariable.ttf')).toEqual([]);
  }, 600_000);

  it('AC3 an intact pack draws the Han caption from the pack\'s own NotoSansSC-Regular.otf and no font outside it', () => {
    const p = pack(head, 'ac3-intact', () => undefined);
    const run = raster(p.exe, [line(CJK)]);
    expect(run.answers[0]?.ok, `the caption draws: ${shown(run.answers[0])} ${run.stderr.slice(-400)}`).toBe(true);
    expect(outsidePack(run.answers[0]!, p.fonts)).toEqual([]);
    expect(glyphFonts(run.answers[0]!).some((f) => f?.endsWith('/NotoSansSC-Regular.otf'))).toBe(true);
  }, 600_000);

  it('AC3 (planted) a loader that skips the digest draws the tampered NotoSansSC-Regular.otf, and the refusal check fails it', () => {
    const p = pack(head, 'ac3-twin-skip', (fonts) => tamper(join(fonts, 'NotoSansSC-Regular.otf')));
    const run = raster(p.exe, [line(CJK, { planted: 'font_skips_digest' })]);
    expect(run.answers[0]?.ok, `SURFACE MISSING: the planted font_skips_digest loader draws: ${shown(run.answers[0])}`).toBe(true);
    expect(refusalProblems(run, 0, 'NotoSansSC-Regular.otf')).toHaveLength(1);
  }, 600_000);

  it('AC3 (planted) a loader that falls back to a system font for a missing NotoSansSC-Regular.otf draws from outside the pack, and the refusal check fails it', () => {
    const p = pack(head, 'ac3-twin-system', (fonts) => rmSync(join(fonts, 'NotoSansSC-Regular.otf')));
    const run = raster(p.exe, [line(CJK, { planted: 'font_system_fallback' })]);
    expect(run.answers[0]?.ok, `SURFACE MISSING: the planted font_system_fallback loader draws: ${shown(run.answers[0])}`).toBe(true);
    expect(refusalProblems(run, 0, 'NotoSansSC-Regular.otf')).toHaveLength(1);
    expect(outsidePack(run.answers[0]!, p.fonts).length).toBeGreaterThan(0);
  }, 600_000);

  it('AC3 (planted) the merge base\'s deep-canvas-render, which ignores the pack, draws beside a tampered one, and the refusal check fails it', () => {
    const p = pack(base, 'ac3-twin-base', (fonts) => tamper(join(fonts, 'NotoSansSC-Regular.otf')));
    const run = raster(p.exe, [line(CJK)]);
    expect(run.answers[0]?.ok, `the base draws: ${shown(run.answers[0])}`).toBe(true);
    expect(refusalProblems(run, 0, 'NotoSansSC-Regular.otf')).toHaveLength(1);
  }, 600_000);
});
