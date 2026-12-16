import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  REPO, baseSide, binPath, buildOn, caption, copiesShipped, freshDir, headSide, onceProblems, raster, refusalProblems, shown, tamper, targetDir,
  type Obj, type Ran, type Side,
} from '../4394/helpers.ts';
import { sideFontFolder } from '../4394-redraft-4841/helpers.ts';
import {
  APP_FONTS, BUILD_MS, FACE_AT_BASE, FACE_FILE, RENDER, RUN_MS, appShaped, canvasDoc, faceOf, formulaProblems, outlineDifferences,
  outlines,
} from './helpers.ts';

let head: Side;
let base: Side;
let face: Buffer = Buffer.alloc(0);
let app = '';
let bundled = '';
const made: string[] = [];

const prepare = (): void => {
  head = headSide();
  base = baseSide();
  face = faceOf(base);
  buildOn(head, [RENDER]);
  buildOn(base, [RENDER]);
  // deadline: scripts/app-bundle builds deep-app, which takes hours from an empty target on a loaded machine
  const r = spawnSync(join(REPO, 'scripts', 'app-bundle'), [], { cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 28, timeout: BUILD_MS, env: { ...process.env, CARGO_TARGET_DIR: targetDir() } });
  bundled = r.status === 0 ? '' : `scripts/app-bundle exited ${String(r.status)}${r.error ? ` (${r.error.message})` : ''}: ${(r.stderr ?? '').slice(-2000)}`;
  app = (r.stdout ?? '').trim().split('\n').at(-1) ?? '';
};
// deadline: deep-canvas-render at both sides and DeepBuild.app at head take hours to build on a loaded machine
beforeAll(prepare, BUILD_MS);

afterAll(() => {
  for (const d of made) rmSync(d, { recursive: true, force: true });
});

function theApp(): string {
  expect(bundled, `BLOCKED: scripts/app-bundle makes DeepBuild.app`).toBe('');
  expect(existsSync(join(app, 'Contents', 'MacOS', 'deep-app')), `${app} is DeepBuild.app with deep-app in Contents/MacOS`).toBe(true);
  return app;
}

function shaped(appFonts: string, exe: string, prefix: string, change: (fonts: string) => void = () => undefined): string {
  const s = appShaped(appFonts, exe, prefix);
  made.push(s.dir);
  change(s.fonts);
  return s.exe;
}

const line = (doc: Obj, extra: Obj = {}): Obj => ({ out: join(freshDir('png-5813'), 'out.png'), doc, look: 'clean', ...extra });

function refusalShape(run: Ran, file: string): string {
  const answer = run.answers[0];
  if (answer !== undefined) return shown({ ...answer, file: answer.file === file ? '<the face>' : answer.file });
  return `exit ${String(run.status)} with no answer line${run.stderr.includes(file) ? ', stderr naming the face' : ''}`;
}

function baseFontsWithFace(change: (fonts: string) => void): string {
  const dir = freshDir('base-fonts-5813');
  made.push(dir);
  const fonts = join(dir, 'fonts');
  mkdirSync(fonts);
  const from = sideFontFolder(base);
  for (const f of readdirSync(from)) copyFileSync(join(from, f), join(fonts, f));
  copyFileSync(join(base.src, FACE_AT_BASE), join(fonts, FACE_FILE));
  change(fonts);
  return fonts;
}

describe('#5813 DeepBuild.app ships the math face once, from its font folder, and a formula drawn there keeps its outlines', () => {
  // deadline: four geometry lines of one formula, each in a fresh process
  it('#5813.859c0305 in the app, the formula drawn by deep-canvas-render from DeepBuild.app\'s own Contents/MacOS against its Contents/Resources/fonts has the merge base\'s outlines, part for part, and isn\'t drawn when that folder lacks NewCMMath-Regular.otf', { timeout: RUN_MS }, () => {
    const atBase = outlines(binPath(base, RENDER.bin), canvasDoc());
    expect(formulaProblems(atBase, "the merge base's deep-canvas-render"), 'the merge base draws the formula, part for part').toEqual([]);
    const moved = outlines(binPath(base, RENDER.bin), canvasDoc(1));
    expect(formulaProblems(moved, "the merge base's deep-canvas-render, the formula moved 1 u right")).toEqual([]);
    expect(outlineDifferences(moved, atBase).length, 'the comparison refuses the same formula moved 1 u right').toBeGreaterThan(0);
    const appFonts = join(theApp(), APP_FONTS);
    const inApp = outlines(shaped(appFonts, binPath(head, RENDER.bin), 'app-outlines'), canvasDoc());
    expect(formulaProblems(inApp, "deep-canvas-render in DeepBuild.app's shape"), 'the formula is drawn against the app\'s font folder').toEqual([]);
    expect(outlineDifferences(inApp, atBase), 'the formula drawn against the app\'s font folder has the merge base\'s outlines').toEqual([]);
    const without = outlines(shaped(appFonts, binPath(head, RENDER.bin), 'app-no-face', (fonts) => rmSync(join(fonts, FACE_FILE), { force: true })), canvasDoc());
    expect(without.parts.length, `with no ${FACE_FILE} in the app's font folder the formula isn't drawn, as none of its faces is compiled in: ${without.why}`).toBe(0);
  });

  // deadline: reading every file of DeepBuild.app for the face
  it('#5813.83bd2f3c DeepBuild.app ships NewCMMath-Regular.otf exactly once, as Contents/Resources/fonts/NewCMMath-Regular.otf with the face\'s 1,306,268 bytes, and the once check refuses a bundle whose binary compiles the face in beside it, and one missing it', { timeout: RUN_MS }, () => {
    const faces = new Map([[FACE_FILE, face]]);
    const twin = freshDir('twin-bundle-5813');
    made.push(twin);
    mkdirSync(join(twin, 'Contents', 'MacOS'), { recursive: true });
    mkdirSync(join(twin, APP_FONTS), { recursive: true });
    copyFileSync(binPath(base, RENDER.bin), join(twin, 'Contents', 'MacOS', RENDER.bin));
    copyFileSync(join(base.src, FACE_AT_BASE), join(twin, APP_FONTS, FACE_FILE));
    expect(onceProblems(copiesShipped(twin, faces)), "a bundle holding the merge base's deep-canvas-render beside the face ships it more than once").toEqual([expect.stringMatching(/ ships ([2-9]|\d{2,}) times/)]);
    rmSync(join(twin, 'Contents', 'MacOS'), { recursive: true, force: true });
    rmSync(join(twin, APP_FONTS, FACE_FILE));
    expect(onceProblems(copiesShipped(twin, faces)), 'a bundle missing the face ships it no times').toEqual([expect.stringMatching(/ ships 0 times/)]);
    const shipped = copiesShipped(theApp(), faces);
    expect(onceProblems(shipped), `DeepBuild.app ships ${FACE_FILE} once`).toEqual([]);
    expect(shipped[0]!.copies, `the one copy is the font folder's own file, byte for byte`).toEqual([join(app, APP_FONTS, FACE_FILE)]);
  });

  // deadline: eight raster lines, each in a fresh process
  it('#5813.83bd2f3c the app\'s font folder\'s NewCMMath-Regular.otf is checked against its SHA-256 like the other faces: tampered or missing, the formula is refused naming it, the same in two runs and the same way a tampered InterVariable.ttf refuses a caption', { timeout: RUN_MS }, () => {
    const tamperedAtBase = shaped(baseFontsWithFace((fonts) => tamper(join(fonts, FACE_FILE))), binPath(base, RENDER.bin), 'base-tampered');
    expect(refusalProblems(raster(tamperedAtBase, [line(canvasDoc())]), 0, FACE_FILE).length, "the check fails the merge base's deep-canvas-render, which draws the formula beside a tampered face").toBeGreaterThan(0);
    const appFonts = join(theApp(), APP_FONTS);
    expect(existsSync(join(appFonts, FACE_FILE)), `DeepBuild.app's font folder holds ${FACE_FILE}`).toBe(true);
    const exe = binPath(head, RENDER.bin);
    const intact = raster(shaped(appFonts, exe, 'app-intact'), [line(canvasDoc())]);
    expect(intact.answers[0]?.ok, `the formula is drawn against the app's intact font folder: ${shown(intact.answers[0] ?? intact.stderr)}`).toBe(true);
    const tampered = shaped(appFonts, exe, 'app-tampered', (fonts) => tamper(join(fonts, FACE_FILE)));
    expect(refusalProblems(raster(tampered, [line(canvasDoc(), { planted: 'font_skips_digest' })]), 0, FACE_FILE).length, 'the check fails the planted font_skips_digest loader, which reads the tampered face').toBeGreaterThan(0);
    const runs = [raster(tampered, [line(canvasDoc())]), raster(tampered, [line(canvasDoc())])];
    for (const run of runs) expect(refusalProblems(run, 0, FACE_FILE), `a formula beside a tampered ${FACE_FILE} is refused naming it`).toEqual([]);
    expect(refusalShape(runs[1]!, FACE_FILE), 'the second refusal is the first one').toBe(refusalShape(runs[0]!, FACE_FILE));
    const missing = raster(shaped(appFonts, exe, 'app-missing', (fonts) => rmSync(join(fonts, FACE_FILE))), [line(canvasDoc())]);
    expect(refusalProblems(missing, 0, FACE_FILE), `a formula beside a font folder missing ${FACE_FILE} is refused naming it`).toEqual([]);
    const inter = raster(shaped(appFonts, exe, 'app-inter', (fonts) => tamper(join(fonts, 'InterVariable.ttf'))), [line(caption('Area of the field'))]);
    expect(refusalProblems(inter, 0, 'InterVariable.ttf'), 'a caption beside a tampered InterVariable.ttf is refused naming it').toEqual([]);
    expect(refusalShape(runs[0]!, FACE_FILE), 'the math face is refused the way the other faces are').toBe(refusalShape(inter, 'InterVariable.ttf'));
  });
});
