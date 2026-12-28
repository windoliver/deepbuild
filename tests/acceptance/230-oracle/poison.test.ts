import { describe, expect, it } from 'vitest';
import {
  AC, CASES, CASE_3D, IN, LONG, PLATFORMS, PNG_SEQ, delivered, drawnBits, exportCall, film, gpuIn, hashesOf, image, obj, sameBytes, show, showIn,
  snapshotsIn, stageFilm, str, suiteIn, useWork, type Image, type RunOpts,
} from '../230/helpers.ts';

const work = useWork();
const POISONED: RunOpts = { env: { LVP_POISON_MEMORY: 'true' } };
const FIRST_2_S = 48 * 29_400_000;

function firstFrames(img: Image, opts: RunOpts, what: string): string[] {
  const w = work();
  const [shown, exported] = showIn(img, w, [film(stageFilm(w.evidence)), exportCall({ out: `${IN.out}/frames`, range: [0, FIRST_2_S], ...PNG_SEQ })], what, opts);
  expect(shown!['outcome'], `the 12 s fixture film is presented: ${show(shown)}`).toBe('presented');
  return hashesOf(delivered(exported!, what), what);
}

for (const platform of PLATFORMS) {
  describe(`${AC[8]} ${platform}: the upstream GPU library's lavapipe expectations, held to our backend`, () => {
    it(`${AC[8]} ${platform}: the adapter our backend opens is the one the upstream lists its known failures under, the Vulkan backend's llvmpipe by adapter name and by driver`, () => {
      const img = image(platform, 'gpu', work);
      const reply = gpuIn(img, work(), [{ call: 'adapter' }], 'the adapter the seam opens')[0]!;
      const adapter = obj(reply['adapter'], 'the adapter call: adapter');
      const seam = str(obj(reply['seam'], 'the adapter call: seam')['name'], 'seam.name');
      expect([/vulkan/i.test(seam), /llvmpipe/i.test(str(adapter['name'], 'adapter.name')), /llvmpipe/i.test(str(adapter['driver'], 'adapter.driver'))], `the upstream's expectations for lavapipe apply to our adapter: ${seam}, ${show(adapter)}`).toEqual([true, true, true]);
    }, LONG);

    it(`${AC[8]} ${platform}: with lavapipe's fresh memory poisoned, as the upstream runs its zero-initialization cases, our exact-class fixtures, headless snapshots and export frames have the bits they have without it`, () => {
      const img = image(platform, 'gpu', work);
      const f: string[] = [];
      const plain = obj(suiteIn(img, work(), 'the exact-class fixtures').record['fixtures'], 'record.fixtures');
      const poisoned = obj(suiteIn(img, work(), 'the exact-class fixtures with memory poisoned', POISONED).record['fixtures'], 'record.fixtures');
      expect(Object.keys(plain).length, 'the exact-class fixtures ran').toBeGreaterThan(0);
      for (const name of Object.keys(plain)) if (plain[name] !== poisoned[name]) f.push(`the exact-class fixture ${name} reads memory it never wrote: its bits are ${String(poisoned[name])} poisoned and ${String(plain[name])} without`);
      const clean = snapshotsIn(img, work());
      const dirty = snapshotsIn(img, work(), POISONED);
      expect(typeof clean[CASES.indexOf(CASE_3D)]!.record['gpu'], 'the 3D case has a GPU layer to compare').toBe('string');
      CASES.forEach((name, i) => { if (!sameBytes(drawnBits(clean[i]!), drawnBits(dirty[i]!))) f.push(`the headless snapshot ${name} reads memory it never wrote: ${show(drawnBits(dirty[i]!))} poisoned and ${show(drawnBits(clean[i]!))} without`); });
      const frames = firstFrames(img, {}, 'the fixture film\'s first 2 s');
      const again = firstFrames(img, POISONED, 'the fixture film\'s first 2 s with memory poisoned');
      expect([frames.length, new Set(frames).size > 1], 'the export drew the film\'s first 48 frames, which differ').toEqual([48, true]);
      const first = frames.findIndex((h, k) => h !== again[k]);
      if (first >= 0 || frames.length !== again.length) f.push(`the export's frame ${first} reads memory it never wrote: its hash is ${again[first]} poisoned and ${frames[first]} without`);
      expect(f, 'our output with lavapipe\'s memory poisoned').toEqual([]);
    }, LONG);
  });
}
