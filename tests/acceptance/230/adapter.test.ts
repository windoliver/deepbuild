import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  AC, H264_AAC, IN, LONG, PLATFORMS, archOf, delivered, exportCall, film, filesUnder, image, keep, mentions, obj, openh264, show, showIn, stageFilm,
  useWork,
} from './helpers.ts';

const work = useWork();
const NO_LOADER_DRIVER = { VK_ICD_FILENAMES: '/nonexistent/icd.json', VK_DRIVER_FILES: '/nonexistent/icd.json' };

for (const platform of PLATFORMS) {
  describe(`${AC[4]} ${platform}: the export without the bundled adapter`, () => {
    it(`${AC[4]} ${platform}: with the bundled adapter removed the export is BLOCKED naming lavapipe and leaves no file, while the same export with it in place leaves its file whatever driver the system's Vulkan loader is pointed at`, async () => {
      const shipped = image(platform, 'gpu', work);
      const fetched = await openh264(shipped, work);
      const bare = image(platform, 'gpu', work, { without: 'adapter' });
      const request = exportCall({ out: `${IN.out}/film.mp4`, ...H264_AAC });

      const kept = work();
      const [, exported] = showIn(shipped, kept, [film(stageFilm(kept.evidence)), request], 'the export with the bundled adapter in place', { openh264: fetched, env: NO_LOADER_DRIVER });
      const receipt = delivered(exported!, 'the export with the bundled adapter in place and the system loader pointed at no driver');
      expect(obj(receipt['adapter'], 'receipt.adapter')['software'], 'the adapter is the bundled one, loaded beside the core and never through the system loader').toBe(true);
      expect(filesUnder(kept.out).map(([path]) => path), 'the export that succeeds leaves its delivery').toContain('film.mp4');

      const w = work();
      const what = 'the export with the bundled adapter removed';
      const [shown, reply] = showIn(bare, w, [film(stageFilm(w.evidence)), request], what, { openh264: fetched });
      expect(shown!['outcome'], `the 12 s fixture film is presented without an adapter: ${show(shown)}`).toBe('presented');
      keep(`blocked-no-adapter-${archOf(platform)}.json`, `${JSON.stringify(reply, null, 2)}\n`);
      expect([reply!['outcome'], reply!['state'], reply!['code'], reply!['frames_drawn']], `${what} is BLOCKED before a frame is drawn: ${show(reply)}`).toEqual(['blocked', 'BLOCKED', 'software_adapter_unavailable', 0]);
      expect(mentions(reply!, 'lavapipe'), `the reply names the adapter, lavapipe: ${show(reply)}`).toBe(true);
      expect(filesUnder(w.out).map(([path]) => path), 'no file is left where the delivery would be').toEqual([]);
      expect(readdirSync(w.dir).sort(), 'and nothing beside the folders the test made').toEqual(['evidence', 'home', 'out']);
    }, LONG);
  });
}
