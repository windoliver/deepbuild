import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, FLOOR_TOP, SHA, apng, floorDoc, floorStamps, inconclusive, paintDoc, requireGpu, run, sha256, useBin, useOut, view3dCall, view3dFrames, writeJson,
  type JsonObject,
} from './helpers.ts';

const bin = useBin();
const out = useOut();
const SHOT: [number, number] = [512, 512];
const REC: [number, number] = [256, 256];
const REC_FPS = 30;

describe(`${AC[9]} one taste call on the canvas's own screenshots and recording`, () => {
  it(`${AC[9]} the 10,000-stamp fixture, a team B stamp over a team A stamp and a stamp across a box's top edge and side, with a recording of stamps landing and drying, and the recorded taste call says they look right`, () => {
    requireGpu();
    const dir = out();
    const doc = (name: string, d: JsonObject): string => writeJson(dir, `${name}.json`, d);
    const overlap = [
      { step: 100, seat: 0, team: 0, tone: 0.5, pos: [0, FLOOR_TOP, 0] as [number, number, number], radius: 0.6, shape: 0 },
      { step: 200, seat: 1, team: 1, tone: 0.5, pos: [0, FLOOR_TOP, 0] as [number, number, number], radius: 0.4, shape: 0 },
    ];
    const seam = paintDoc({
      id: 'seam-263', boxes: [{ id: 'crate', size: [1, 1, 1], pos: [0, 0, 0] }], layers: [{ onto: ['crate'], density: 512, size: 2048 }], seconds: 8,
      stamps: [{ step: 0, seat: 0, team: 0, tone: 0.5, pos: [0, 0.5, 0.4], radius: 0.3, shape: 0 }],
    });
    const shots = [
      { name: 'ten-thousand', doc: doc('ten-thousand', floorDoc('ten-thousand-263', floorStamps(10_000, 10_800, 2, 263), 181)), at: 10_800 },
      { name: 'overlap', doc: doc('overlap', floorDoc('overlap-263', overlap, 10)), at: 400 },
      { name: 'seam', doc: doc('seam', seam), at: 300 },
    ];
    const landing = doc('landing', floorDoc('landing-263', floorStamps(60, 120, 2, 9), 10));
    const calls = [
      ...shots.map((s) => view3dCall({ doc: s.doc, size: SHOT, fps: 60, from: s.at, frames: 1, capture: [s.at], targets: ['final'] })),
      view3dCall({ doc: landing, size: REC, fps: REC_FPS, frames: 180, capture: 'every', targets: ['final'] }),
    ];
    const replies = run(bin(), dir, calls);
    const keep = process.env['DEEPBUILD_EVIDENCE_DIR'] ?? join(tmpdir(), 'deep-263-taste');
    mkdirSync(keep, { recursive: true });
    const png = (hash: string | null, what: string): Buffer => {
      expect(hash, `${what}: the canvas's final PNG, named by its SHA-256`).toMatch(SHA);
      const b = readFileSync(join(dir, `${hash!}.png`));
      expect(sha256(b), `${what}: the PNG's SHA-256 is its name`).toBe(hash);
      return b;
    };
    const screenshots = shots.map((s, k) => {
      const f = view3dFrames(replies[k]!, `${s.name}: the screenshot`).find((x) => x.frame === s.at);
      expect(f, `${s.name}: frame ${s.at} is in the reply`).toBeDefined();
      png(f!.final, `${s.name}: the screenshot`);
      const file = join(keep, `${s.name}-${f!.final!}.png`);
      copyFileSync(join(dir, `${f!.final!}.png`), file);
      console.log(`for the taste call: ${file}`);
      return f!.final!;
    });
    const frames = view3dFrames(replies[shots.length]!, 'the landing recording');
    expect(frames.map((x) => x.frame), 'the recording holds frames 0 to 179').toEqual(Array.from({ length: 180 }, (_, i) => i));
    const anim = apng(frames.map((x) => png(x.final, `the landing recording's frame ${x.frame}`)), REC_FPS, 'the landing recording');
    const recording = sha256(anim);
    const recFile = join(keep, `landing-${recording}.apng`);
    writeFileSync(recFile, anim);
    console.log(`for the taste call: ${recFile}`);
    const path = process.env['DEEPBUILD_TASTE_263'];
    const files = `screenshots ${screenshots.join(', ')}; recording ${recording}`;
    if (!path || !existsSync(path)) inconclusive(`no taste call is recorded on these files (${files}); record yours in a file named by DEEPBUILD_TASTE_263`);
    const record = JSON.parse(readFileSync(path, 'utf8')) as { criterion?: string; by?: string; screenshots?: string[]; recordings?: string[]; call?: string };
    const same = (a: string[] | undefined, b: string[]): boolean => JSON.stringify([...(a ?? [])].sort()) === JSON.stringify([...b].sort());
    if (record.criterion !== AC[9] || record.by !== 'you' || !same(record.screenshots, screenshots) || !same(record.recordings, [recording])) {
      inconclusive(`the recorded taste call at ${path} isn't yours on these files (${files})`);
    }
    expect(record.call, 'your taste call').toBe('looks_right');
  }, 3_600_000);
});
