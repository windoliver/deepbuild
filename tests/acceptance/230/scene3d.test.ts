import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, EXPORT_NEEDS_SCENE3D, IN, LONG, NO_SCENE3D, PLATFORMS, PNG_SEQ, arr, bgra, blake3, blocked, decodePng, delivered, exportCall, film, filesUnder,
  fixtureFilms, hashesOf, image, isFlat, mentions, pngFrames, sealRefusalIn, show, showIn, stageFixtureFilm, useWork, type FixtureFilm, type Image,
  type JsonObject,
} from './helpers.ts';

const work = useWork();
const FILM_2D = 'strokes-and-paper';
const GLTF = exportCall({ out: `${IN.out}/scene.gltf`, video: { codec: 'gltf' }, range: { still: { t: 0 } } });

function film2d(): FixtureFilm {
  const found = fixtureFilms().find((f) => f.name === FILM_2D);
  if (!found) blocked(`the 2D fixture film tests/fixtures/films/${FILM_2D}/film.json isn't there`);
  return found!;
}
const modulesOf = (img: Image): string[] => arr(showIn(img, work(), [{ call: 'registry' }], `the modules ${img.features} seals`)[0]!['modules'], 'registry: modules').map(String);
function gltfRefusal(img: Image): { reply: JsonObject; left: string[] } {
  const w = work();
  const [shown, reply] = showIn(img, w, [film(stageFixtureFilm(w.evidence, film2d())), GLTF], `a glTF export in the build ${img.features}`);
  expect(shown!['outcome'], `the 2D fixture film is presented by the build ${img.features}: ${show(shown)}`).toBe('presented');
  return { reply: reply!, left: filesUnder(w.out).map(([path]) => path) };
}
const codesOf = (reply: JsonObject): unknown[] => [reply['code'], ...(Array.isArray(reply['issues']) ? reply['issues'].map((i) => (i as JsonObject)['code']) : [])];
function wholeFilm(img: Image): { hashes: string[]; first: Buffer } {
  const w = work();
  const what = `${FILM_2D} exported whole by the build ${img.features}`;
  const [shown, exported] = showIn(img, w, [film(stageFixtureFilm(w.evidence, film2d())), exportCall({ out: `${IN.out}/frames`, ...PNG_SEQ })], what);
  expect(shown!['outcome'], `${what}: the film is presented: ${show(shown)}`).toBe('presented');
  return { hashes: hashesOf(delivered(exported!, what), what), first: pngFrames(join(w.out, 'frames'), what)[0]! };
}

for (const platform of PLATFORMS) {
  describe(`${AC[5]} ${platform}: the export module in a build with scene3d left out`, () => {
    it(`${AC[5]} ${platform}: in the container a build with scene3d left out seals the export module, as the full build seals both`, () => {
      const without = modulesOf(image(platform, 'cpu', work, { features: NO_SCENE3D }));
      expect([without.includes('export'), without.includes('scene3d')], `the build without scene3d seals export and no scene3d: ${without.join(', ')}`).toEqual([true, false]);
      const full = modulesOf(image(platform, 'cpu', work));
      expect([full.includes('export'), full.includes('scene3d')], `the full build seals both: ${full.join(', ')}`).toEqual([true, true]);
    }, LONG);

    it(`${AC[5]} ${platform}: that build exports the 2D fixture film ${FILM_2D} with the frame hashes the full build gives in the same container`, () => {
      const full = wholeFilm(image(platform, 'gpu', work));
      const without = wholeFilm(image(platform, 'gpu', work, { features: NO_SCENE3D }));
      const f = film2d();
      const picture = decodePng(without.first);
      expect([picture.width, picture.height, isFlat(picture.rgba)], 'the first frame is the film\'s size and holds a picture').toEqual([...f.size, false]);
      expect(blake3(bgra(picture)), 'the first frame\'s bytes hash to its frame hash').toBe(without.hashes[0]);
      expect(new Set(full.hashes).size, 'the film moves, so its frames don\'t all hash alike').toBeGreaterThan(1);
      const first = without.hashes.findIndex((h, k) => h !== full.hashes[k]);
      expect([without.hashes.length, first], `the build without scene3d gives the full build's ${full.hashes.length} frame hashes${first < 0 ? '' : `; frame ${first} is the first to differ`}`).toEqual([full.hashes.length, -1]);
    }, LONG);

    it(`${AC[5]} ${platform}: that build refuses a glTF export with module_missing, naming scene3d, and writes nothing, where the full build's refusal of the same 2D film is another`, () => {
      const without = gltfRefusal(image(platform, 'cpu', work, { features: NO_SCENE3D }));
      expect(without.reply['outcome'], `the glTF export is refused: ${show(without.reply)}`).toBe('refused');
      expect(codesOf(without.reply), `the refusal is module_missing: ${show(without.reply)}`).toContain('module_missing');
      expect(mentions(without.reply, 'scene3d'), `the refusal names scene3d: ${show(without.reply)}`).toBe(true);
      expect(without.left, 'the refused export writes nothing').toEqual([]);
      const full = gltfRefusal(image(platform, 'cpu', work));
      expect(codesOf(full.reply), `the full build, which holds scene3d's glTF writer, never answers module_missing: ${show(full.reply)}`).not.toContain('module_missing');
    }, LONG);

    it(`${AC[5]} ${platform}: a planted export module that declares scene3d among its dependencies is refused at that build's seal, naming scene3d`, () => {
      const line = sealRefusalIn(image(platform, 'cpu', work, { features: EXPORT_NEEDS_SCENE3D }), work(), 'the build whose export module depends on scene3d, with scene3d left out');
      expect(arr(line['modules'], 'the refusal: modules').map(String), `the refusal names scene3d and the export module that needs it: ${show(line)}`).toEqual(expect.arrayContaining(['scene3d', 'export']));
    }, LONG);
  });
}
