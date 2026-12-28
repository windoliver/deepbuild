import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, DOC, IN, LONG, PLATFORMS, PNG_SEQ, archOf, arr, bgra, blake3, compareFrames, decodePng, delivered, emptyEvaluated, evaluatedDifferences,
  exportCall, film, fixtureFilms, hashesOf, image, int, isFlat, keep, obj, once, onReferenceMac, pngFrames, sameBytes, show, showIn, showOnMac,
  sixFilmsOrBlocked, stageFixtureFilm, str, useNativeCleanup, useWork, type Evaluated, type FixtureFilm, type Image, type JsonObject, type Platform,
} from './helpers.ts';

const work = useWork();
useNativeCleanup();
const SECONDS = 2;
const CPU: Record<Platform, string> = { 'linux/amd64': 'x86_64', 'linux/arm64': 'aarch64' };
const framesIn2s = (f: FixtureFilm): number => (SECONDS * f.rate[0]) / f.rate[1];
const first2s = (f: FixtureFilm, out: string): JsonObject => exportCall({ out, range: [0, framesIn2s(f) * f.frame], ...PNG_SEQ });
const everyFrame = (f: FixtureFilm): JsonObject => ({ call: 'determinism', doc: DOC.a, display_hz: 144, at_times: Array.from({ length: framesIn2s(f) }, (_, k) => k * f.frame), compare: 'cross_machine' });

interface Rendered { hashes: string[]; frames: Buffer[]; adapter: JsonObject }
function renderedIn(img: Image, f: FixtureFilm, nth: string): Rendered {
  const w = work();
  const what = `${f.name}'s first ${SECONDS} s, ${nth} render`;
  const [shown, exported] = showIn(img, w, [film(stageFixtureFilm(w.evidence, f)), first2s(f, `${IN.out}/frames`)], what);
  expect(shown!['outcome'], `${f.name} is presented: ${show(shown)}`).toBe('presented');
  const receipt = delivered(exported!, what);
  return { hashes: hashesOf(receipt, what), frames: pngFrames(join(w.out, 'frames'), what), adapter: obj(receipt['adapter'], `${what}: receipt.adapter`) };
}
const firstRender = (platform: Platform, f: FixtureFilm): Promise<Rendered> => once(`first ${platform} ${f.name}`, () => renderedIn(image(platform, 'gpu', work), f, 'the first'));

function recordOf(reply: JsonObject, what: string): { arch: string; times: Evaluated[] } {
  expect(reply['outcome'], `${what}: this machine's record is made: ${show(reply)}`).toBe('recorded');
  const record = obj(reply['record'], `${what}: record`);
  const times = arr(record['frames'], `${what}: record.frames`).map((v, i) => { const o = obj(v, `${what}: frames[${i}]`); return { t: int(o['t'], `${what}: frames[${i}].t`), evaluated: o['evaluated'] ?? null }; });
  return { arch: str(obj(record['machine'], `${what}: record.machine`)['arch'], `${what}: record.machine.arch`), times };
}

for (const platform of PLATFORMS) {
  describe(`${AC[2]} ${platform}: the fixture films' first 2 s in the container, and beside the reference Mac`, () => {
    it(`${AC[2]} ${platform}: each fixture film's first 2 s render twice, in two containers, with equal pixel hashes, of frames that are there, hold a picture and differ from film to film`, async () => {
      const img = image(platform, 'gpu', work);
      const films = fixtureFilms();
      const f: string[] = [];
      const firsts: string[][] = [];
      for (const one of films) {
        const a = await firstRender(platform, one);
        const b = renderedIn(img, one, 'the second');
        const count = framesIn2s(one);
        if (a.hashes.length !== count || a.frames.length !== count) f.push(`${one.name}: the first render holds ${a.hashes.length} hashes and ${a.frames.length} frames, not ${count}`);
        for (const k of [0, count - 1]) {
          const picture = decodePng(a.frames[k]!);
          if (picture.width !== one.size[0] || picture.height !== one.size[1] || isFlat(picture.rgba)) f.push(`${one.name}: frame ${k} is ${picture.width} × ${picture.height}${isFlat(picture.rgba) ? ' and blank' : ''}`);
          if (blake3(bgra(picture)) !== a.hashes[k]) f.push(`${one.name}: frame ${k}'s bytes don't hash to its pixel hash`);
        }
        const differs = a.hashes.findIndex((h, k) => h !== b.hashes[k]);
        if (differs >= 0 || a.hashes.length !== b.hashes.length) f.push(`${one.name}: the two renders differ${differs >= 0 ? ` first at frame ${differs}: ${a.hashes[differs]} against ${b.hashes[differs]}` : ' in length'}`);
        if (a.adapter['software'] !== true) f.push(`${one.name}: the receipt doesn't name a software adapter: ${show(a.adapter)}`);
        firsts.push(a.hashes);
      }
      for (let i = 1; i < firsts.length; i++) if (sameBytes(firsts[i], firsts[0])) f.push(`${films[i]!.name} hashes as ${films[0]!.name} does, though the films differ`);
      expect(f, 'each film\'s two renders').toEqual([]);
      sixFilmsOrBlocked(films, `the ${films.length} there render twice with equal pixel hashes`);
    }, LONG);

    it(`${AC[2]} ${platform}: each film's evaluated data at every frame of its first 2 s equals the reference Mac's byte for byte`, async () => {
      const img = image(platform, 'cpu', work);
      const films = fixtureFilms();
      const inContainer = films.map((one) => {
        const w = work();
        const [shown, reply] = showIn(img, w, [film(stageFixtureFilm(w.evidence, one)), everyFrame(one)], `${one.name}'s evaluated data in the container`);
        expect(shown!['outcome'], `${one.name} is presented: ${show(shown)}`).toBe('presented');
        const record = recordOf(reply!, `${one.name} in the container`);
        expect([record.arch, record.times.length, emptyEvaluated(record.times)], `${one.name}: the container's record is ${CPU[platform]}'s, of every frame, each with its nodes' results`).toEqual([CPU[platform], framesIn2s(one), []]);
        return record;
      });
      await onReferenceMac('the Mac\'s side of the evaluated data');
      const f: string[] = [];
      const onMac = films.map((one, i) => {
        const w = work();
        const [shown, reply] = showOnMac(w.evidence, [film(stageFixtureFilm(w.evidence, one)), everyFrame(one)], `${one.name}'s evaluated data on the reference Mac`);
        expect(shown!['outcome'], `${one.name} is presented on the Mac: ${show(shown)}`).toBe('presented');
        const record = recordOf(reply!, `${one.name} on the reference Mac`);
        expect([record.arch, emptyEvaluated(record.times)], `${one.name}: the Mac's record is aarch64's, each time with its nodes' results`).toEqual(['aarch64', []]);
        f.push(...evaluatedDifferences(record.times, inContainer[i]!.times).map((line) => `${one.name}: ${line}`));
        return record;
      });
      for (let i = 1; i < onMac.length; i++) if (sameBytes(onMac[i]!.times[0]?.evaluated, onMac[0]!.times[0]?.evaluated)) f.push(`${films[i]!.name} evaluates as ${films[0]!.name} does, though the films differ`);
      expect(f, `the container's evaluated data against the Mac's${img.emulated ? ' (the container emulated)' : ''}`).toEqual([]);
      console.log(`${AC[2]} ${platform}${img.emulated ? ' (emulated)' : ''}: evaluated data equal to the reference Mac's for ${films.map((one) => `${one.name} (${framesIn2s(one)} times)`).join(', ')}`);
      sixFilmsOrBlocked(films, `the ${films.length} there evaluate as on the reference Mac`);
    }, LONG);

    it(`${AC[2]} ${platform}: the comparison of the container's frames with the reference Mac's is recorded as a reading for each film, with its unit, its sources and its time, and is no verdict`, async () => {
      const films = fixtureFilms();
      image(platform, 'gpu', work);
      const inContainer: Rendered[] = [];
      for (const one of films) inContainer.push(await firstRender(platform, one));
      await onReferenceMac('the Mac\'s frames');
      const readings = films.map((one, i) => {
        const w = work();
        const what = `${one.name}'s first ${SECONDS} s on the reference Mac`;
        const [shown, exported] = showOnMac(w.evidence, [film(stageFixtureFilm(w.evidence, one)), first2s(one, join(w.out, 'frames'))], what);
        expect(shown!['outcome'], `${one.name} is presented on the Mac: ${show(shown)}`).toBe('presented');
        const receipt = delivered(exported!, what);
        const adapter = obj(receipt['adapter'], `${what}: receipt.adapter`);
        expect(adapter['software'], 'on the Mac a hardware adapter answers, so the software adapter is never picked').toBe(false);
        const compared = compareFrames(inContainer[i]!.frames.map((png) => decodePng(png)), pngFrames(join(w.out, 'frames'), what).map((png) => decodePng(png)));
        expect(typeof compared, `${one.name}: the two sides' frames can be compared: ${JSON.stringify(compared)}`).toBe('object');
        return {
          reading: 'frames.container_against_mac', film: one.name, value: (compared as { share_over_one: number }).share_over_one, unit: 'share of pixels more than one 8-bit code value apart',
          source: { container: { platform, adapter: inContainer[i]!.adapter }, mac: { adapter } }, as_of: new Date().toISOString(), ...(compared as object),
        };
      });
      keep(`frame-comparison-${archOf(platform)}.json`, `${JSON.stringify(readings, null, 2)}\n`);
      for (const r of readings) console.log(`${AC[2]} ${platform} reading: ${JSON.stringify(r)}`);
      sixFilmsOrBlocked(films, `the ${films.length} there have their reading`);
    }, LONG);
  });
}
