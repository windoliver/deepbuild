import { copyFileSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, LONG, PLATFORMS, REPO, decodePng, fetchFindings, gplFindings, image, inContainer, inWork, isFlat, recipeAgain, secretFindings, useWork,
} from './helpers.ts';

const work = useWork();
const RELEASE_STILL = join(REPO, 'tests', 'fixtures', 'films', 'release-still', 'film.json');

for (const platform of PLATFORMS) {
  describe(`${AC[6]} ${platform}: what the container image holds`, () => {
    it(`${AC[6]} ${platform}: the image holds no hub secret: no control token, confirm key, record or socket of a hub, and no token, secret or key in its environment`, () => {
      const { facts, ref } = image(platform, 'cpu', work);
      const found = secretFindings(facts.files, facts.env);
      expect(found, `${ref} holds a hub secret: ${found.slice(0, 8).join(' | ')}`).toEqual([]);
    }, LONG);

    it(`${AC[6]} ${platform}: the image holds no GPL encoder: no x264, x265 or Xvid, no GPL-only FFmpeg library, and no FFmpeg configured with a GPL or non-free option`, () => {
      const { facts, ref } = image(platform, 'cpu', work);
      const found = gplFindings(facts.files, facts.gplConfigured);
      expect(found, `${ref} holds a GPL encoder: ${found.slice(0, 8).join(' | ')}`).toEqual([]);
    }, LONG);

    it(`${AC[6]} ${platform}: nothing in the image fetches one: no file of it names a GPL encoder's download or installs one`, () => {
      const { facts, ref } = image(platform, 'cpu', work);
      const found = fetchFindings(facts.fetchLines);
      expect(found, `${ref} fetches a GPL encoder: ${found.slice(0, 8).join(' | ')}`).toEqual([]);
    }, LONG);

    it(`${AC[6]} ${platform}: the image read is the one the recipe builds from this tree, which asked again builds nothing, and with no hub secret it runs deep headless: deep export draws a still`, () => {
      const img = image(platform, 'cpu', work);
      const again = recipeAgain(platform);
      expect([again['state'], again['image'], again['key'], again['built']], `asked again on the unchanged tree, the entry point names the same image and builds nothing: ${JSON.stringify(again)}`).toEqual(['PASS', img.ref, img.key, false]);
      const w = work();
      copyFileSync(RELEASE_STILL, join(w.dir, 'film.json'));
      const ran = inContainer(img, w, ['deep', 'export', '--document', inWork('film.json'), '--still', '0', '--out', inWork('out/still.png')]);
      expect(ran.status, `deep export --still exits 0 in the container with no hub: ${ran.stderr.slice(-1200)}`).toBe(0);
      const file = join(w.out, 'still.png');
      expect(existsSync(file), 'deep export wrote the still').toBe(true);
      const still = decodePng(readFileSync(file));
      expect([still.width === 480 && still.height === 270, isFlat(still.rgba)], `the still is the release's fixture film's frame, 480 × 270, and holds a picture (${still.width} × ${still.height})`).toEqual([true, false]);
    }, LONG);
  });
}
