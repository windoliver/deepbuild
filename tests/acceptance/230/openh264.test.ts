import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, FILM, H264_AAC, IN, LONG, PLATFORMS, PNG_SEQ, archOf, bgra, blake3, blockedOnce, decodePng, delivered, downloadOf, exportCall, film, filesUnder,
  h264Blocked, hashesOf, image, int, isFlat, keep, obj, openh264, pngFrames, show, showIn, stageFilm, str, useWork,
} from './helpers.ts';

const work = useWork();
const SAMPLED = [0, 12, 143, FILM.frames - 1];

for (const platform of PLATFORMS) {
  describe(`${AC[3]} ${platform}: H.264 waits for OpenH264's download, and a PNG sequence needs none`, () => {
    it(`${AC[3]} ${platform}: without OpenH264 fetched, the H.264 export is BLOCKED before a frame is drawn, with one unblock ask naming the download and its size, which the download then has`, async () => {
      const img = image(platform, 'cpu', work);
      const w = work();
      const what = 'the H.264 export without OpenH264 fetched';
      const reply = h264Blocked(img, w);
      keep(`blocked-no-openh264-${archOf(platform)}.json`, `${JSON.stringify(reply, null, 2)}\n`);
      const ask = blockedOnce(reply, what);
      expect([reply['code'], reply['codec'], reply['frames_hashed']], `the export waits on OpenH264 with no frame hashed: ${show(reply)}`).toEqual(['openh264_not_fetched', 'h264', 0]);
      expect(ask['about'], 'the ask is about OpenH264').toBe('openh264');
      const download = downloadOf(ask, what);
      expect(filesUnder(w.out).map(([path]) => path), 'the blocked export leaves nothing').toEqual([]);
      const fetched = await openh264(img, work);
      expect(fetched.download, 'the download fetched is the one the ask names').toEqual(download);
      console.log(`${AC[3]} ${platform}: the ask names ${download.url}, ${download.bytes} bytes, to ${download.to}`);
    }, LONG);

    it(`${AC[3]} ${platform}: in the same container a png_seq export of the same film delivers through our PNG sequence writer, each frame handed over by a copy and hashed by the GPU pass on the software adapter`, () => {
      const img = image(platform, 'gpu', work);
      const w = work();
      const what = 'the png_seq export without OpenH264 fetched';
      const [shown, h264, exported] = showIn(img, w, [
        film(stageFilm(w.evidence)), exportCall({ out: `${IN.out}/film.mp4`, ...H264_AAC }), exportCall({ out: `${IN.out}/frames`, ...PNG_SEQ }),
      ], what);
      expect(shown!['outcome'], `the 12 s fixture film is presented: ${show(shown)}`).toBe('presented');
      expect(h264!['outcome'], `in this container the H.264 export is blocked: ${show(h264)}`).toBe('blocked');
      const receipt = delivered(exported!, what);
      const encoder = obj(receipt['encoder'], 'receipt.encoder');
      expect([`${str(encoder['name'], 'encoder.name')}@${str(encoder['version'], 'encoder.version')}`, encoder['hardware'], receipt['handoff']], `the request went to our own PNG sequence writer by a copy through memory: ${show(encoder)}`).toEqual(['png-sequence@1.0.0', false, 'copy']);
      expect(obj(receipt['adapter'], 'receipt.adapter')['software'], 'the receipt names the software adapter').toBe(true);
      const hashes = hashesOf(receipt, what);
      const frames = pngFrames(join(w.out, 'frames'), what);
      expect([hashes.length, frames.length], `the delivery holds the film's ${FILM.frames} frames`).toEqual([FILM.frames, FILM.frames]);
      const pictures = SAMPLED.map((k) => decodePng(frames[k]!));
      expect(pictures.map((p) => [p.width, p.height, isFlat(p.rgba)]), 'the sampled frames are the film\'s size and hold a picture').toEqual(SAMPLED.map(() => [...FILM.size, false]));
      expect(SAMPLED.map((_, i) => blake3(bgra(pictures[i]!))), 'each sampled frame\'s BGRA8 bytes hash, by this suite\'s BLAKE3, to its frame hash').toEqual(SAMPLED.map((k) => hashes[k]));
      expect(hashes[0] === hashes[143], 'frames 0 and 143 differ, as the film does').toBe(false);
      const counted = obj(exported!['work'], `${what}: the reply's work`);
      const drawn = int(counted['hashes'], 'work.hashes');
      expect(drawn, 'the export hashed the frames it drew').toBeGreaterThan(0);
      expect([counted['digests_read_back'], counted['digest_bytes_read_back']], `each hash is a 32-byte digest read back from the GPU pass, never a hash taken on the CPU: ${show(counted)}`).toEqual([drawn, 32 * drawn]);
    }, LONG);
  });
}
