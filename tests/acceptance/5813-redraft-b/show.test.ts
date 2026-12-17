import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { baseSide, binPath, buildOn, headSide, sha256, type Side } from '../4394/helpers.ts';
import { packBeside, sideFontFolder } from '../4394-redraft-4841/helpers.ts';
import { bundleBytes, exportWeb, manifestOf, none, receiptOf, useTemp, useWeb } from '../1042/helpers.ts';
import { decodePng, type Image } from '../1042/judges.ts';
import type { Browser } from '../1042/web.ts';
import {
  BUILD_MS, FACE_FILE, OTHER_MATH_FACE, RUN_MS, SHOW, bundledFaceProblems, faceOf, filmDoc, heldWindows, inkProblems, layPlayers, sameWithin,
  stillOrWhy, windowsOf,
} from './helpers.ts';

let head: Side;
let base: Side;
let face: Buffer = Buffer.alloc(0);
let windows: Buffer[] = [];
const temp = useTemp();
const web = useWeb();
const packs: string[] = [];

const prepare = (): void => {
  head = headSide();
  base = baseSide();
  face = faceOf(base);
  windows = windowsOf(face);
  layPlayers(base);
  buildOn(head, [SHOW]);
  buildOn(base, [SHOW]);
};
// deadline: deep-show at head and at the merge base takes hours to build on a loaded machine
beforeAll(prepare, BUILD_MS);

afterAll(() => {
  for (const d of packs) rmSync(d, { recursive: true, force: true });
});

function headShow(change: (fonts: string) => void = () => undefined): string {
  const pack = packBeside(binPath(head, SHOW.bin), 'show-5813', sideFontFolder(head));
  packs.push(pack.dir);
  change(pack.fonts);
  return pack.exe;
}

const MANIFEST = /(<script type="application\/json" id="deep-bundle">)([\s\S]*?)(<\/script>)/;

function bundleWithFace(out: string, to: string, bytes: Buffer): void {
  cpSync(out, to, { recursive: true });
  const page = readFileSync(join(to, 'index.html'), 'utf8');
  const m = MANIFEST.exec(page);
  expect(m, `the copy's index page carries its manifest`).not.toBeNull();
  const raw = JSON.parse(m![2]!) as { fonts: { file: string; sha256: string }[]; files: { path: string; sha256: string }[] };
  const sha = sha256(bytes);
  const entry = raw.fonts.find((f) => f.file === FACE_FILE);
  expect(entry, `the copy's manifest names ${FACE_FILE}`).toBeDefined();
  entry!.sha256 = sha;
  raw.files.push({ path: `${sha}.otf`, sha256: sha });
  writeFileSync(join(to, `${sha}.otf`), bytes);
  writeFileSync(join(to, 'index.html'), page.replace(MANIFEST, (_all, open: string, _old: string, close: string) => `${open}${JSON.stringify(raw).replaceAll('</', '<\\/')}${close}`));
}

async function drawn(browser: Browser, origin: string, folder: string, what: string): Promise<Image | string> {
  const page = await browser.page(`${origin}/${folder}/index.html`);
  try {
    // deadline: bounds the wait for the player's ready event, so a player that never readies becomes a failure naming it
    await page.ready(what, 180_000);
    const canvas = await page.canvas(0);
    return canvas ? decodePng(canvas.png) : 'the page has no canvas';
  } catch (e) {
    if ((e as Error).message.startsWith('BLOCKED')) throw e;
    return (e as Error).message;
  } finally {
    await page.close();
  }
}

describe('#5813 a formula keeps its outlines in deep-show and in the web player once the math face comes from the font folder and the page', () => {
  // deadline: four deep-show runs, each a still export of one frame
  it('#5813.859c0305 in deep-show, the formula\'s still drawn against the font folder beside the binary has the merge base\'s pixels, and with no NewCMMath-Regular.otf in that folder the formula isn\'t drawn', { timeout: RUN_MS }, () => {
    const baseBin = binPath(base, SHOW.bin);
    const atBase = stillOrWhy(baseBin, temp(), filmDoc(), temp(), "the merge base's still of the formula");
    if (typeof atBase === 'string') return expect.fail(`the merge base's deep-show draws the formula's still: ${atBase}`);
    none(inkProblems(atBase, "the merge base's still"), "the merge base's deep-show draws the formula");
    const moved = stillOrWhy(baseBin, temp(), filmDoc(1), temp(), "the merge base's still of the formula moved 1 u right");
    expect(sameWithin(atBase, moved, 1, 'the formula moved 1 u right').length, 'the comparison refuses the same formula moved 1 u right').toBeGreaterThan(0);
    const now = stillOrWhy(headShow(), temp(), filmDoc(), temp(), "deep-show's still of the formula");
    none(sameWithin(atBase, now, 1, "deep-show's still beside its font folder"), "deep-show draws the formula with the merge base's pixels");
    const without = stillOrWhy(headShow((fonts) => rmSync(join(fonts, FACE_FILE), { force: true })), temp(), filmDoc(), temp(), `deep-show's still with no ${FACE_FILE} in its font folder`);
    expect(typeof without === 'string' || sameWithin(atBase, without, 1, 'no face').length > 0, `with no ${FACE_FILE} in its font folder deep-show doesn't draw the formula, as no face is compiled in`).toBe(true);
  });

  // deadline: three web exports and four bundles played to their first frame in headless Chrome
  it('#5813.859c0305 in the web player, the bundle carries NewCMMath-Regular.otf whole or as a subset with its MATH table, its player holds none of the face, and the formula\'s first frame matches the merge base\'s player within one code value; a bundle carrying STIX Two Math in its place does not', { timeout: RUN_MS }, async () => {
    const root = temp();
    const baseOut = join(root, 'base');
    receiptOf(exportWeb(binPath(base, SHOW.bin), temp(), filmDoc(), baseOut, "the formula's web export at the merge base"), baseOut, "the formula's web export at the merge base");
    const movedOut = join(root, 'moved');
    receiptOf(exportWeb(binPath(base, SHOW.bin), temp(), filmDoc(1), movedOut, "the moved formula's web export at the merge base"), movedOut, "the moved formula's web export at the merge base");
    const headOut = join(root, 'head');
    receiptOf(exportWeb(headShow(), temp(), filmDoc(), headOut, "the formula's web export"), headOut, "the formula's web export");
    const server = await web.serve(root);
    const browser = await web.browser();
    const atBase = await drawn(browser, server.origin, 'base', "the merge base's player");
    if (typeof atBase === 'string') return expect.fail(`the merge base's player draws the formula: ${atBase}`);
    none(inkProblems(atBase, "the merge base's player"), "the merge base's player draws the formula");
    const moved = await drawn(browser, server.origin, 'moved', "the merge base's player, the formula moved 1 u right");
    expect(sameWithin(atBase, moved, 1, 'the formula moved 1 u right').length, 'the comparison refuses the same formula moved 1 u right').toBeGreaterThan(0);
    const manifest = manifestOf(headOut, "the formula's bundle");
    const named = manifest.fonts.filter((f) => f.file === FACE_FILE);
    expect(named.length, `the bundle's manifest names one font of ${FACE_FILE}; its fonts: ${JSON.stringify(manifest.fonts)}`).toBe(1);
    const font = bundleBytes(headOut, manifest, named[0]!.sha256, `the bundle's ${FACE_FILE}`);
    none(bundledFaceProblems(font, face), `the bundle carries ${FACE_FILE} whole or as a subset by the formula's glyphs`);
    const holding = manifest.files.filter((f) => f.keyed !== named[0]!.sha256).flatMap((f) => {
      const n = heldWindows(bundleBytes(headOut, manifest, f.keyed, `the bundle's ${f.path}`), windows);
      return n > 0 ? [`${f.path} holds ${n} of ${windows.length} windows of ${FACE_FILE}`] : [];
    });
    none(holding, `no file of the bundle but its ${FACE_FILE} holds the face, its player's WebAssembly among them`);
    none(sameWithin(atBase, await drawn(browser, server.origin, 'head', "the formula's player"), 1, "the bundle's player"), "the player draws the formula as the merge base's player does, within one code value");
    bundleWithFace(headOut, join(root, 'stix'), readFileSync(join(sideFontFolder(head), OTHER_MATH_FACE)));
    const stix = await drawn(browser, server.origin, 'stix', `the formula's player given ${OTHER_MATH_FACE} as ${FACE_FILE}`);
    expect(sameWithin(atBase, stix, 1, `the player given ${OTHER_MATH_FACE}`).length, `the comparison refuses a player that sets the formula in ${OTHER_MATH_FACE}`).toBeGreaterThan(0);
  });
});
