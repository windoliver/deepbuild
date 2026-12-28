import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  DORMANT_IN_LATIN, FIXTURES_1550, REPO, RasterProcess, Replica, baseSide, binPath, buildOn, caption, cardShot, faceNames,
  headSide, judgeLoadTime, loadedFaces, markUnread, pixelHash, readingContext, shown, stopStarted, type Pack, type Side,
} from '../4394/helpers.ts';
import { faceMappingProblems, packBeside, sideFontFolder } from './helpers.ts';

let head: Side;
let base: Side;
let rasterPack: Pack;
let drivePack: Pack;

const RENDER = { crate: 'deep-marks-render', bin: 'deep-canvas-render' };
const DRIVE = { crate: 'deep-replica', bin: 'deep-drive' };
const LATIN = caption('Area of the field, measured twice');
const CJK = caption('面积和周长', 'zh-Hans');
const ARABIC = caption('مساحة الحقل', 'ar');
const LATIN_FIXTURE = join(REPO, 'docs', 'spikes', '338', 'fixtures', 'needs-you.events.jsonl');

beforeAll(() => {
  head = headSide();
  base = baseSide();
  buildOn(head, [RENDER, DRIVE]);
  buildOn(base, [RENDER, DRIVE]);
  rasterPack = packBeside(binPath(head, RENDER.bin), 'ac2-raster', sideFontFolder(head));
  drivePack = packBeside(binPath(head, DRIVE.bin), 'ac2-drive', sideFontFolder(head));
}, 4 * 3_600_000);

afterAll(() => {
  stopStarted();
  for (const p of [rasterPack, drivePack]) if (p) rmSync(p.dir, { recursive: true, force: true });
});

describe('#4394 AC2 a Latin-only session maps 0 bytes of NotoSansSC and NotoEmoji; a CJK or Arabic card loads its verified face in < 5 ms and draws the merge base\'s pixels', () => {
  it('AC2 deep-canvas-render drawing a Latin caption has 0 resident bytes of NotoSansSC-Regular.otf and NotoEmoji-Regular.ttf and never read them', async () => {
    for (const f of DORMANT_IN_LATIN) markUnread(join(rasterPack.fonts, f));
    const p = RasterProcess.start(rasterPack.exe);
    try {
      const drawn = await p.draw(LATIN);
      expect(drawn.ok, `the Latin caption draws: ${shown(drawn)}`).toBe(true);
      expect(faceMappingProblems(p.pid, DORMANT_IN_LATIN, rasterPack.fonts)).toEqual([]);
    } finally {
      p.stop();
    }
  }, 600_000);

  it('AC2 a Latin-only replica of the app on the Needs you fixture has 0 resident bytes of NotoSansSC-Regular.otf and NotoEmoji-Regular.ttf and never read them', async () => {
    for (const f of DORMANT_IN_LATIN) markUnread(join(drivePack.fonts, f));
    expect(/[\u0600-\u06ff\u3000-\u9fff]|\p{Extended_Pictographic}/u.test(readFileSync(LATIN_FIXTURE, 'utf8')), 'the fixture is Latin only').toBe(false);
    const replica = await Replica.start(drivePack.exe);
    try {
      const { replica: handle } = await replica.must({ call: 'launch', launch: { from: 'fixture', fixture: LATIN_FIXTURE, clock: 'virtual' } });
      await replica.must({ call: 'screenshot', replica: handle, screenshot: { target: 'window' } });
      expect(faceMappingProblems(replica.pid, DORMANT_IN_LATIN, drivePack.fonts)).toEqual([]);
    } finally {
      replica.stop();
    }
  }, 900_000);

  it('AC2 the mapping check sees a face once it is used: after the same process draws a Han caption, NotoSansSC-Regular.otf is named', async () => {
    for (const f of DORMANT_IN_LATIN) markUnread(join(rasterPack.fonts, f));
    const p = RasterProcess.start(rasterPack.exe);
    try {
      expect((await p.draw(LATIN)).ok).toBe(true);
      const han = await p.draw(CJK);
      expect(han.ok, `the Han caption draws: ${shown(han)}`).toBe(true);
      expect(faceMappingProblems(p.pid, ['NotoSansSC-Regular.otf'], rasterPack.fonts).length).toBeGreaterThan(0);
    } finally {
      p.stop();
    }
  }, 600_000);

  it('AC2 the mapping check refuses the merge base\'s deep-canvas-render, which carries both faces compiled in', async () => {
    const twin = packBeside(binPath(base, RENDER.bin), 'ac2-base-twin', sideFontFolder(base));
    for (const f of DORMANT_IN_LATIN) markUnread(join(twin.fonts, f));
    const p = RasterProcess.start(twin.exe);
    try {
      expect((await p.draw(LATIN)).ok).toBe(true);
      const problems = faceMappingProblems(p.pid, DORMANT_IN_LATIN, twin.fonts);
      expect(problems.filter((x) => /compiled into/.test(x))).toHaveLength(2);
    } finally {
      p.stop();
      rmSync(twin.dir, { recursive: true, force: true });
    }
  }, 600_000);

  it('AC2 drawing a Han caption and an Arabic caption each loads its verified fallback face in under 5 ms (one reading, load recorded; INCONCLUSIVE under load, never a pass)', async () => {
    const readings: { file: string; ms: number }[] = [];
    for (const [doc, file] of [[CJK, 'NotoSansSC-Regular.otf'], [ARABIC, 'NotoSansArabic-Regular.ttf']] as const) {
      const p = RasterProcess.start(rasterPack.exe);
      try {
        const drawn = await p.draw(doc);
        expect(drawn.ok, `the caption draws: ${shown(drawn)}`).toBe(true);
        const loaded = loadedFaces(drawn).filter((f) => f.file === file);
        expect(loaded, `SURFACE MISSING: the raster answer's fonts_loaded names ${file} once, got ${shown(drawn.fonts_loaded)}`).toHaveLength(1);
        expect(Number.isFinite(loaded[0]!.ms) && loaded[0]!.ms >= 0, `fonts_loaded ms is a reading: ${shown(loaded)}`).toBe(true);
        readings.push(loaded[0]!);
      } finally {
        p.stop();
      }
    }
    const ctx = readingContext();
    const judged = readings.map((r) => ({ ...r, ...judgeLoadTime(r.ms, ctx) }));
    console.log(`READING fallback face loads: ${judged.map((j) => `${j.file} ${j.outcome}: ${j.why}`).join('; ')}`);
    expect(judged.filter((j) => j.outcome === 'FAIL').map((j) => `${j.file}: ${j.why}`)).toEqual([]);
    const open = judged.filter((j) => j.outcome === 'INCONCLUSIVE');
    expect(open.map((j) => `INCONCLUSIVE: ${j.file}: ${j.why}; this is not a pass`)).toEqual([]);
  }, 900_000);

  it('AC2 the load budget refuses 5 ms and 9 ms on a quiet reference Mac and calls any reading under load INCONCLUSIVE', () => {
    const quiet = { load: 1, cores: 12, model: 'Mac15,7' };
    expect(judgeLoadTime(4.9, quiet).outcome).toBe('PASS');
    expect(judgeLoadTime(5, quiet).outcome).toBe('FAIL');
    expect(judgeLoadTime(9, quiet).outcome).toBe('FAIL');
    expect(judgeLoadTime(1, { ...quiet, load: 7 }).outcome).toBe('INCONCLUSIVE');
    expect(judgeLoadTime(1, { ...quiet, model: 'MacBookPro18,3' }).outcome).toBe('INCONCLUSIVE');
  });

  it('AC2 the Han, Arabic and four-script captions draw byte-identical pixels to the merge base\'s deep-canvas-render, from the same bundled faces', async () => {
    const docs = { han: CJK, arabic: ARABIC, four: caption('Area 面积 مساحة 🙂', 'zh-Hans') };
    const differ: string[] = [];
    const ours = RasterProcess.start(rasterPack.exe);
    const theirs = RasterProcess.start(binPath(base, RENDER.bin));
    try {
      for (const [name, doc] of Object.entries(docs)) {
        const [a, b] = [await ours.draw(doc), await theirs.draw(doc)];
        expect(a.ok, `${name} draws now: ${shown(a)}`).toBe(true);
        expect(b.ok, `${name} draws at the base: ${shown(b)}`).toBe(true);
        if (pixelHash(a.png) !== pixelHash(b.png)) differ.push(`${name}: pixels differ from the merge base`);
        if (shown(faceNames(a)) !== shown(faceNames(b))) differ.push(`${name}: faces ${shown(faceNames(a))} where the base used ${shown(faceNames(b))}`);
      }
    } finally {
      ours.stop();
      theirs.stop();
    }
    expect(differ).toEqual([]);
  }, 900_000);

  it('AC2 the pixel comparison refuses the merge base\'s Han caption drawn one pixel to the right', async () => {
    const moved = caption('面积和周长', 'zh-Hans');
    moved.items.caption.at.pos[0] += 1;
    const p = RasterProcess.start(binPath(base, RENDER.bin));
    try {
      const [a, b] = [await p.draw(CJK), await p.draw(moved)];
      expect(a.ok && b.ok).toBe(true);
      expect(pixelHash(a.png)).not.toBe(pixelHash(b.png));
    } finally {
      p.stop();
    }
  }, 600_000);

  it('AC2 opening the #1550 Chinese and Arabic question cards in the replica draws byte-identical pixels to the merge base\'s replica', async () => {
    const differ: string[] = [];
    for (const card of ['card-chinese.events.jsonl', 'card-arabic.events.jsonl']) {
      const fixture = join(FIXTURES_1550, card);
      const now = await cardShot(drivePack.exe, fixture);
      const then = await cardShot(binPath(base, DRIVE.bin), fixture);
      if (now !== then) differ.push(`${card}: the card's pixels differ from the merge base`);
    }
    expect(differ).toEqual([]);
  }, 1_800_000);
});
