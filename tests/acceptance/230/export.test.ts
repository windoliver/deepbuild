import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { filmDoc, framesNamed, holdFrames, issuesOf, readMovie, rect, trackOf } from '../157/helpers.ts';
import {
  AC, FILM, H264_AAC, IN, LONG, PLATFORMS, archOf, arr, blockedOnce, delivered, deviceFindings, doctorIn, driverFindings, encodePng, exportCall, film,
  filesUnder, hashesOf, image, int, isFlat, keep, num, obj, once, onReferenceMac, openh264, rgbaOfBgra, sha256, show, showIn, showOnMac,
  stageFilm, str, useNativeCleanup, useWork, type DoctorItem, type Fetched, type Image, type JsonObject, type Picture, type Platform, type Work,
} from './helpers.ts';

const work = useWork();
useNativeCleanup();
const OUT = `${IN.out}/film.mp4`;
const SHOWN_FRAMES = [0, 12, 24];

interface Delivery { image: Image; fetched: Fetched; work: Work; receipt: JsonObject; mp4: Buffer; sound: JsonObject; frames: JsonObject }
const delivery = (platform: Platform): Promise<Delivery> => once(`delivery ${platform}`, async () => {
  const img = image(platform, 'gpu', work);
  const fetched = await openh264(img, work);
  const w = work();
  const what = 'the 12 s fixture film as H.264 with AAC';
  const [shown, exported, sound, frames] = showIn(img, w, [
    film(stageFilm(w.evidence)), exportCall({ out: OUT, ...H264_AAC }),
    { call: 'media_decode', path: OUT, out: `${IN.out}/sound`, video_frames: 0 },
    { call: 'media_decode', path: OUT, out: `${IN.out}/frames`, format: 'bgra', video_frames: SHOWN_FRAMES.at(-1)! + 1 },
  ], what, { openh264: fetched });
  expect(shown!['outcome'], `the 12 s fixture film is presented: ${show(shown)}`).toBe('presented');
  const receipt = delivered(exported!, what);
  const file = join(w.out, 'film.mp4');
  expect(existsSync(file), `${what}: the delivery is at its name`).toBe(true);
  keep(`receipt-${archOf(platform)}.json`, `${JSON.stringify(receipt, null, 2)}\n`);
  return { image: img, fetched, work: w, receipt, mp4: readFileSync(file), sound: sound!, frames: frames! };
});

const doctor = (platform: Platform, img: Image, fetched: Fetched): Promise<DoctorItem> => once(`doctor ${platform}`, () => {
  const items = doctorIn(img, work(), { openh264: fetched });
  keep(`doctor-${archOf(platform)}.jsonl`, `${items.map((i) => JSON.stringify(i)).join('\n')}\n`);
  const found = items.filter((i) => i.item === 'canvas.export');
  expect(found.length, `deep doctor has one canvas.export item, the adapter and encoder an export would use; its canvas items: ${JSON.stringify(items.filter((i) => i.item.startsWith('canvas')))}`).toBe(1);
  return found[0]!;
});

function streamOf(reply: JsonObject, type: 'audio' | 'video', what: string): { stream: JsonObject; pid: number } {
  const decoded = obj(reply['decoded'], `${what}: decoded (${show(reply)})`);
  const streams = arr(decoded['streams'], `${what}: streams`).map((s, i) => obj(s, `${what}: streams[${i}]`)).filter((s) => s['type'] === type);
  expect(streams.length, `${what}: one ${type} stream: ${show(decoded)}`).toBe(1);
  return { stream: streams[0]!, pid: int(obj(decoded['worker'], `${what}: worker`)['pid'], `${what}: worker.pid`) };
}
function framesOf(reply: JsonObject, dir: string, what: string): Picture[] {
  const { stream } = streamOf(reply, 'video', what);
  expect(stream['size'], `${what}: the frames are the film's size`).toEqual(FILM.size);
  const list = arr(stream['frames'], `${what}: frames`).map((f, i) => obj(f, `${what}: frames[${i}]`));
  return SHOWN_FRAMES.map((k) => {
    expect(list.length, `${what}: frame ${k} was decoded`).toBeGreaterThan(k);
    return rgbaOfBgra(readFileSync(join(dir, str(list[k]!['file'], `${what}: frames[${k}].file`))), FILM.size, `${what}: frame ${k}`);
  });
}

const blackFrames = (evidence: string): JsonObject => filmDoc(evidence, {
  frames: 48,
  items: [rect('blackout', [0, 0, 160, 90], 'black', 10, { adjust: { opacity: 0 } })],
  channels: { blackout: holdFrames('items/blackout/adjust/opacity', [24, 1], [[0, 0], [24, 1], [28, 0]]) },
});

for (const platform of PLATFORMS) {
  describe(`${AC[1]} ${platform}: the 12 s fixture film exported in a container with no GPU`, () => {
    it(`${AC[1]} ${platform}: in a container with no /dev/dri and no GPU driver, the 12 s fixture film is delivered as an MP4 of 288 H.264 frames with an AAC sound track`, async () => {
      const d = await delivery(platform);
      expect(deviceFindings(d.image.facts.dev), 'the container has no /dev/dri').toEqual([]);
      expect(driverFindings(d.image.facts.files), 'the image holds no GPU driver').toEqual([]);
      const movie = readMovie(d.mp4, 'the container\'s delivery');
      const video = trackOf(movie, 'vide', 'the container\'s delivery');
      const sound = trackOf(movie, 'soun', 'the container\'s delivery');
      expect([video.entry === 'avc1' || video.entry === 'avc3', video.samples], `the video track is H.264 with the film's ${FILM.frames} frames (it is ${video.entry} with ${video.samples})`).toEqual([true, FILM.frames]);
      expect(sound.entry, 'the sound track is AAC').toBe('mp4a');
      const hashes = hashesOf(d.receipt, 'the receipt');
      expect([d.receipt['frames'], hashes.length], `the receipt counts the film's ${FILM.frames} frames, one hash each`).toEqual([FILM.frames, FILM.frames]);
      expect(new Set(hashes).size, 'the film moves, so its frames hash differently').toBeGreaterThan(FILM.frames / 2);
    }, LONG);

    it(`${AC[1]} ${platform}: its receipt reads adapter.software true, encoder.hardware false and handoff copy, with H.264 from OpenH264`, async () => {
      const { receipt } = await delivery(platform);
      const adapter = obj(receipt['adapter'], 'receipt.adapter');
      const encoder = obj(receipt['encoder'], 'receipt.encoder');
      expect({ software: adapter['software'], hardware: encoder['hardware'], handoff: receipt['handoff'] }, `the receipt: ${show({ adapter, encoder, handoff: receipt['handoff'] ?? null })}`).toEqual({ software: true, hardware: false, handoff: 'copy' });
      expect(str(adapter['name'], 'receipt.adapter.name').trim(), 'the receipt names the adapter').not.toBe('');
      expect(encoder['name'], 'with no hardware encoder, H.264 goes to OpenH264').toBe('openh264');
      expect(str(encoder['version'], 'receipt.encoder.version').trim(), 'the receipt names the encoder\'s version').not.toBe('');
    }, LONG);

    it(`${AC[1]} ${platform}: export.fidelity and film.blank pass on the delivery, and film.blank still fails four black frames drawn on the software adapter`, async () => {
      const d = await delivery(platform);
      const fidelity = obj(d.receipt['fidelity'], 'receipt.fidelity');
      expect([fidelity['frames'], fidelity['samples']], `export.fidelity read every frame and every sample frame a channel: ${show(fidelity)}`).toEqual([FILM.frames, FILM.samples]);
      expect(num(fidelity['psnr_y'], 'fidelity.psnr_y'), 'the worst frame meets the standard floor').toBeGreaterThanOrEqual(num(obj(fidelity['floor'], 'fidelity.floor')['psnr_y'], 'fidelity.floor.psnr_y'));
      expect(d.receipt['nonfinite'], 'no frame held a non-finite value').toEqual([]);
      const w = work();
      const [shown, reply] = showIn(d.image, w, [film(blackFrames(w.evidence)), exportCall({ out: OUT, ...H264_AAC })], 'the film with four black frames', { openh264: d.fetched });
      expect(shown!['outcome'], `the film with four black frames is presented: ${show(shown)}`).toBe('presented');
      expect(reply!['outcome'], `film.blank fails the export on the software adapter as it does on a GPU: ${show(reply)}`).toBe('failed');
      expect([...new Set(issuesOf(reply!, 'film.blank').flatMap(framesNamed))].sort((a, b) => a - b), `film.blank names the black frames: ${show(reply)}`).toEqual([24, 25, 26, 27]);
      expect(filesUnder(w.out).map(([path]) => path), 'the failed export leaves nothing').toEqual([]);
    }, LONG);

    it(`${AC[1]} ${platform}: deep doctor in the container names the adapter and the encoder this export used`, async () => {
      const d = await delivery(platform);
      const item = await doctor(platform, d.image, d.fetched);
      const adapter = str(obj(d.receipt['adapter'], 'receipt.adapter')['name'], 'receipt.adapter.name');
      const encoder = obj(d.receipt['encoder'], 'receipt.encoder');
      const tool = `${str(encoder['name'], 'encoder.name')}@${str(encoder['version'], 'encoder.version')}`;
      const missing = [adapter, 'software', tool].filter((word) => !item.evidence.toLowerCase().includes(word.toLowerCase()));
      expect(missing, `canvas.export's evidence names the receipt's adapter, that it is a software adapter, and the encode tool: ${item.evidence}`).toEqual([]);
      expect(item.level, `with OpenH264 fetched and the adapter in place the item is ok: ${JSON.stringify(item)}`).toBe('ok');
    }, LONG);

    it(`${AC[1]} ${platform}: with no AAC tool qualified, the export is BLOCKED with one unblock ask naming the missing tool, and nothing is left`, async () => {
      const shipped = image(platform, 'cpu', work);
      const fetched = await openh264(shipped, work);
      const bare = image(platform, 'cpu', work, { without: 'aac-tool' });
      const w = work();
      const what = 'the export with no AAC tool qualified';
      const [shown, reply] = showIn(bare, w, [film(stageFilm(w.evidence)), exportCall({ out: OUT, ...H264_AAC })], what, { openh264: fetched });
      expect(shown!['outcome'], `the 12 s fixture film is presented: ${show(shown)}`).toBe('presented');
      keep(`blocked-no-aac-tool-${archOf(platform)}.json`, `${JSON.stringify(reply, null, 2)}\n`);
      const ask = blockedOnce(reply!, what);
      expect([reply!['code'], reply!['codec']], `the export has no encode tool for AAC: ${show(reply)}`).toEqual(['no_encode_tool', 'aac']);
      expect(filesUnder(w.out).map(([path]) => path), 'the blocked export leaves nothing').toEqual([]);
      const tool = str(ask['about'], 'the ask\'s about');
      const item = await doctor(platform, shipped, fetched);
      expect(item.evidence.includes(tool), `the tool the ask names missing, ${tool}, is the AAC tool deep doctor names where it is in place: ${item.evidence}`).toBe(true);
    }, LONG);
  });

  describe(`${AC[8]} ${platform}: the delivery read back by a Linux decode worker`, () => {
    it(`${AC[8]} ${platform}: the delivery's export.fidelity ran, and a decode worker in the container reads the same file to the frames and samples it reports`, async () => {
      const d = await delivery(platform);
      const fidelity = obj(d.receipt['fidelity'], 'receipt.fidelity');
      const sound = streamOf(d.sound, 'audio', 'the decode worker\'s sound');
      const picture = streamOf(d.frames, 'video', 'the decode worker\'s frames');
      expect([sound.pid > 0, picture.pid > 0], 'each decode ran in a decode worker process').toEqual([true, true]);
      expect([sound.stream['sample_rate'], sound.stream['samples']], `the worker decodes the sound to what export.fidelity read: ${show(sound.stream)}`).toEqual([48_000, fidelity['samples']]);
      expect(fidelity['samples'], 'export.fidelity read the film\'s sample frames').toBe(FILM.samples);
      const pcm = readFileSync(join(d.work.out, 'sound', str(sound.stream['file'], 'the sound\'s file')));
      expect(pcm.length, 'the decoded sound is every kept sample of each channel as f32').toBe(FILM.samples * int(sound.stream['channels'], 'the sound\'s channels') * 4);
      const frames = framesOf(d.frames, join(d.work.out, 'frames'), 'the decode worker\'s frames');
      expect(frames.map((f) => isFlat(f.rgba)), 'the decoded frames hold a picture').toEqual(SHOWN_FRAMES.map(() => false));
      expect(fidelity['frames'], 'export.fidelity read every frame').toBe(FILM.frames);
    }, LONG);
  });

  describe(`${AC[9]} ${platform}: the pictures the taste call is made on`, () => {
    it(`${AC[9]} ${platform}: the check run takes frames 0, 12 and 24 of the container's delivery and of the reference Mac's from the exported files, and the delivery as the recording`, async () => {
      const d = await delivery(platform);
      const container = framesOf(d.frames, join(d.work.out, 'frames'), 'the container\'s delivery');
      expect(container.map((f) => isFlat(f.rgba)), 'the container\'s frames hold a picture').toEqual(SHOWN_FRAMES.map(() => false));
      expect(Buffer.compare(container[0]!.rgba, container[1]!.rgba) === 0, 'frame 12, where the first caption is on, differs from frame 0').toBe(false);
      const kept = (side: string, frames: Picture[], more: Record<string, Buffer>): Record<string, string> => {
        const files: Record<string, string> = {};
        const all: [string, Buffer][] = [...SHOWN_FRAMES.map((k, i): [string, Buffer] => [`${side}-frame-${k}.png`, encodePng(frames[i]!)]), ...Object.entries(more)];
        for (const [name, bytes] of all) { files[name] = sha256(bytes); keep(name, bytes); }
        return files;
      };
      const ours = kept('container', container, { 'container-film.mp4': d.mp4 });
      keep('shown-container.json', `${JSON.stringify({ platform, emulated: d.image.emulated, adapter: d.receipt['adapter'] ?? null, encoder: d.receipt['encoder'] ?? null, files: ours }, null, 2)}\n`);
      console.log(`${AC[9]} ${platform}: the container's pictures and recording: ${JSON.stringify(ours)}`);
      await onReferenceMac('the Mac\'s side of the pictures');
      const w = work();
      const out = join(w.out, 'film.mp4');
      const [shown, exported, decoded] = showOnMac(w.evidence, [
        film(stageFilm(w.evidence)), exportCall({ out, ...H264_AAC }),
        { call: 'media_decode', path: out, out: join(w.out, 'frames'), format: 'bgra', video_frames: SHOWN_FRAMES.at(-1)! + 1 },
      ], 'the 12 s fixture film as H.264 with AAC on the reference Mac');
      expect(shown!['outcome'], `the 12 s fixture film is presented on the Mac: ${show(shown)}`).toBe('presented');
      const receipt = delivered(exported!, 'the reference Mac\'s export');
      expect(obj(receipt['adapter'], 'the Mac\'s receipt.adapter')['software'], 'on the Mac a hardware adapter answers, so the software adapter is never picked').toBe(false);
      const mac = framesOf(decoded!, join(w.out, 'frames'), 'the reference Mac\'s delivery');
      expect(mac.map((f) => isFlat(f.rgba)), 'the Mac\'s frames hold a picture').toEqual(SHOWN_FRAMES.map(() => false));
      const theirs = kept('mac', mac, {});
      keep('shown-mac.json', `${JSON.stringify({ adapter: receipt['adapter'] ?? null, encoder: receipt['encoder'] ?? null, files: theirs }, null, 2)}\n`);
      console.log(`${AC[9]} ${platform}: the reference Mac's pictures: ${JSON.stringify(theirs)}`);
    }, LONG);
  });
}
