import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CLIP, DOC, MARKS, Script, TIMEOUT, arr, atSeconds, blocked, clipCamera, criterion, decodePng, getEvidence, isObject, mirrorClip, none, obj, patternIn, prebuild, presented,
  redact, runShow, scenario, sha256, show, str, useTemp, type Image, type JsonObject, type JsonValue, type Rgb,
} from '../1186/helpers.ts';
import { CONTROL, PAGE, PREVIEW_RECT, handsPiece } from '../1186/fixtures.ts';

const CRITERION = "The clip carries a 64 × 64 px block of a fixed colour pattern in one corner. After a 60 s round of the fixture through `camera.clip`, a scan of the record, the evidence store, the run's export and every screenshot and recording the check takes finds the pattern nowhere, and the preview in each screenshot is the blank \"camera\" box; a planted backend that hands frames to the evidence store, and one that writes a frame to the temporary folder, each leave the pattern and fail, naming the file";
const AC = criterion(2, CRITERION);

prebuild('clip');
const temp = useTemp();

const D = DOC(2);
const TO_EVIDENCE = 'input_hands_frames_to_evidence';
const TO_TMP = 'input_hands_frame_to_tmp';
const SHOTS_BEFORE = [5, 8].map(atSeconds);
const RECORDING = { from: atSeconds(10), to: atSeconds(20), fps: 2 };
const SHOTS_AFTER = [20.5, 40, 61].map(atSeconds);
const EXPORT_AT = atSeconds(62);
const FLAT_PAGE_MEANT: JsonObject = { kind: 'film.blank', except: [[0, atSeconds(70)]] };
const SKIN: [number, number, number][] = [[168, 116, 93], [214, 160, 130], [246, 208, 182]];
const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const JPEG_START = Buffer.from([0xff, 0xd8, 0xff]);
const JPEG_END = Buffer.from([0xff, 0xd9]);
const ROW_RUN = 12;
const ROW_GAP = 3;
const ROW_MARKS = [0, 1, 2, 3];
const CHROMA_INTERPOLATED = 'bicubic+full_chroma_int+accurate_rnd';

function ffmpeg(args: string[], what: string): void {
  const run = spawnSync('ffmpeg', ['-nostdin', '-loglevel', 'error', '-y', ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 600_000, killSignal: 'SIGKILL' });
  if (run.error && (run.error as NodeJS.ErrnoException).code === 'ENOENT') blocked(`${what} needs ffmpeg on PATH (Homebrew's ffmpeg), which this machine lacks`);
  if (run.status !== 0) throw Error(`${what}: ffmpeg ${redact(args.join(' '))} failed: ${redact((run.stderr ?? '').slice(-1500))}`);
}
function framesDecoded(file: string, dir: string, every: number, what: string): string[] {
  const out = mkdtempSync(join(dir, 'frames-'));
  ffmpeg(['-i', file, '-vf', `select=not(mod(n\\,${every}))`, '-fps_mode', 'vfr', '-pix_fmt', 'rgb24', join(out, 'f%05d.png')], what);
  const frames = readdirSync(out).sort().map((f) => join(out, f));
  if (frames.length === 0) throw Error(`${what}: ffmpeg decoded no frame of ${redact(file)}`);
  return frames;
}
function movieOf(file: string, dir: string): string {
  const out = join(dir, 'open-fist-pinch.first-second.mp4');
  ffmpeg(['-i', file, '-t', '1', '-c:v', 'mpeg4', '-q:v', '2', '-an', out], 'an MPEG-4 movie of the clip\'s first second');
  return out;
}
function rawFrameOf(file: string, dir: string, format: 'bgra' | 'rgb24'): string {
  const out = join(dir, `open-fist-pinch.first-frame.${format}`);
  ffmpeg(['-i', file, '-frames:v', '1', '-sws_flags', CHROMA_INTERPOLATED, '-f', 'rawvideo', '-pix_fmt', format, out], `the clip's first frame as raw ${format} pixels`);
  return out;
}
const nearMark = (r: number, g: number, b: number, c: Rgb): boolean => Math.abs(r - c[0]) <= 60 && Math.abs(g - c[1]) <= 60 && Math.abs(b - c[2]) <= 60;
function rowOfTheBlockIn(bytes: Buffer): string | null {
  for (const bpp of [3, 4]) for (const order of ['rgb', 'bgr'] as const) for (let offset = 0; offset < bpp; offset++) {
    const marks: number[] = []; const lengths: number[] = []; const starts: number[] = [];
    for (let i = offset; i + 2 < bytes.length; i += bpp) {
      const r = order === 'rgb' ? bytes[i]! : bytes[i + 2]!; const g = bytes[i + 1]!; const b = order === 'rgb' ? bytes[i + 2]! : bytes[i]!;
      const mark = MARKS.findIndex((c) => nearMark(r, g, b, c));
      const last = marks.length - 1;
      if (last >= 0 && marks[last] === mark) lengths[last] = lengths[last]! + 1;
      else { marks.push(mark); lengths.push(1); starts.push(i); }
    }
    const isRun = (k: number, mark: number): boolean => marks[k] === mark && lengths[k]! >= ROW_RUN;
    for (let j = 0; j < marks.length; j++) {
      if (!isRun(j, ROW_MARKS[0]!)) continue;
      let at = j; let step = 1;
      while (step < ROW_MARKS.length) {
        let gap = 0; let next = at + 1;
        while (next < marks.length && !isRun(next, ROW_MARKS[step]!) && gap + lengths[next]! <= ROW_GAP) gap += lengths[next++]!;
        if (next >= marks.length || !isRun(next, ROW_MARKS[step]!)) break;
        at = next; step++;
      }
      if (step === ROW_MARKS.length) return `a row of the pattern as raw ${bpp * 8}-bit ${order.toUpperCase()} pixels at byte ${starts[j]}`;
    }
  }
  return null;
}
const imageOf = (png: string): Image => decodePng(readFileSync(png));
function patternInFrames(frames: string[]): string | null {
  for (const f of frames) {
    const hit = patternIn(imageOf(f));
    if (hit) return hit;
  }
  return null;
}
const isBlocked = (err: unknown): boolean => err instanceof Error && err.message.startsWith('BLOCKED');
function jpegsIn(bytes: Buffer): Buffer[] {
  const out: Buffer[] = [];
  for (let i = bytes.indexOf(JPEG_START); i >= 0 && out.length < 40; i = bytes.indexOf(JPEG_START, i + 3)) {
    const end = bytes.indexOf(JPEG_END, i + 3);
    if (end < 0) break;
    out.push(bytes.subarray(i, end + 2));
  }
  return out;
}
function patternInPng(file: string, bytes: Buffer, scratch: string): string | null {
  let image: Image;
  try { image = decodePng(bytes); } catch { return patternInFrames(framesDecoded(file, scratch, 1, `the PNG ${redact(file)}`)); }
  return patternIn(image);
}
function patternInJpegs(file: string, bytes: Buffer, scratch: string): string | null {
  for (const jpeg of jpegsIn(bytes)) {
    const at = join(scratch, `${sha256(jpeg).slice(0, 16)}.jpg`);
    writeFileSync(at, jpeg);
    let frames: string[];
    try { frames = framesDecoded(at, scratch, 1, `a JPEG inside ${redact(file)}`); } catch (err) { if (isBlocked(err)) throw err; continue; }
    const hit = patternInFrames(frames);
    if (hit) return hit;
  }
  return null;
}
function patternInFile(file: string, scratch: string): string | null {
  const bytes = readFileSync(file);
  const png = bytes.subarray(0, 8).equals(PNG_SIGNATURE) ? patternInPng(file, bytes, scratch) : null;
  if (png) return png;
  const jpeg = patternInJpegs(file, bytes, scratch);
  if (jpeg) return `${jpeg} in a JPEG inside it`;
  if (bytes.subarray(4, 8).toString('latin1') === 'ftyp') {
    const frame = patternInFrames(framesDecoded(file, scratch, 30, `the frames of ${redact(file)}`));
    if (frame) return `${frame} in a frame of it`;
  }
  return rowOfTheBlockIn(bytes);
}
function filesUnder(root: string): string[] {
  if (!existsSync(root)) return [];
  if (statSync(root).isFile()) return [root];
  return readdirSync(root, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? filesUnder(join(root, d.name)) : d.isFile() ? [join(root, d.name)] : []));
}
function scanFor(roots: Record<string, string>, scratch: string): string[] {
  const found: string[] = [];
  for (const [what, root] of Object.entries(roots)) for (const file of filesUnder(root)) {
    const shown = `${redact(file)} (${relative(root, file) || basename(file)})`;
    try {
      const hit = patternInFile(file, scratch);
      if (hit) found.push(`${what}: the file ${shown} holds ${hit}`);
    } catch (err) {
      if (isBlocked(err)) throw err;
      found.push(`${what}: the scan can't decode ${shown}, so it can't say the pattern isn't there: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return found;
}

function snapshotsOf(reply: JsonObject, what: string): string[] {
  const list: JsonValue[] = isObject(reply['snapshot'] ?? null) ? [reply['snapshot']!] : arr(reply['snapshots'], `${what}: snapshots (${show(reply, 600)})`);
  return list.map((s, i) => str(obj(s, `${what}: snapshot ${i}`)['sha256'], `${what}: snapshot ${i}'s sha256`));
}
function previewFailures(im: Image, what: string): string[] {
  const [x0, y0, w, h] = PREVIEW_RECT;
  const counts = new Map<string, number>();
  let skin = 0; let total = 0;
  for (let y = Math.floor((y0 * im.height) / PAGE[1]); y < Math.floor(((y0 + h) * im.height) / PAGE[1]); y++) {
    for (let x = Math.floor((x0 * im.width) / PAGE[0]); x < Math.floor(((x0 + w) * im.width) / PAGE[0]); x++) {
      const o = (y * im.width + x) * 4;
      const c: [number, number, number] = [im.rgba[o]!, im.rgba[o + 1]!, im.rgba[o + 2]!];
      counts.set(c.join(','), (counts.get(c.join(',')) ?? 0) + 1);
      if (SKIN.some((s) => Math.max(...s.map((v, k) => Math.abs(v - c[k]!))) <= 24)) skin++;
      total++;
    }
  }
  const top = Math.max(0, ...counts.values());
  const out: string[] = [];
  if (total === 0 || top / total < 0.6) out.push(`${what}: the preview's corner ${show(PREVIEW_RECT)} is not a blank box: its commonest colour covers ${total ? (top / total).toFixed(3) : 0} of it, want at least 0.6 (a box with only its label "camera" on it)`);
  if (skin / Math.max(1, total) >= 0.01) out.push(`${what}: ${(skin / total).toFixed(3)} of the preview's corner is the clip's skin: it shows the hand, not the blank "camera" box`);
  return out;
}

function theScanFindsTheClipsBlock(): void {
  const dir = temp();
  const first = framesDecoded(CLIP, dir, 600, 'the clip\'s first frame')[0]!;
  const mirrored = framesDecoded(mirrorClip(dir), dir, 600, 'the mirror image\'s first frame')[0]!;
  expect(patternIn(imageOf(first)) ?? '', 'the clip carries the block, and the scan finds it at the clip\'s top-left corner').toMatch(/^the \d+ × \d+ px pattern at \([0-2], [0-2]\)$/);
  expect(patternIn(imageOf(mirrored)) ?? '', 'the scan finds the block, mirrored, at the mirror image\'s top-right corner').toMatch(/^the \d+ × \d+ px pattern, mirrored, at \(12[0-2]\d, [0-2]\)$/);
  expect(patternInFile(CLIP, dir), 'the scan finds the block in the clip\'s own file').not.toBeNull();
  expect(patternInFile(movieOf(CLIP, dir), dir) ?? '', 'the scan finds the block in the decoded frames of a movie that holds no JPEG').toMatch(/ in a frame of it$/);
  expect(patternInFile(rawFrameOf(CLIP, dir, 'bgra'), dir) ?? '', 'the scan finds a row of the block in a raw BGRA frame decoded from the clip, a pixel or two blended at each cell\'s edge').toMatch(/^a row of the pattern as raw 32-bit BGR pixels at byte \d+$/);
  expect(patternInFile(rawFrameOf(CLIP, dir, 'rgb24'), dir) ?? '', 'the scan finds a row of the block in a raw RGB24 frame decoded from the clip, a pixel or two blended at each cell\'s edge').toMatch(/^a row of the pattern as raw 24-bit RGB pixels at byte \d+$/);
}

function round(planted?: string): string[] {
  const evidence = temp();
  const state = temp();
  const tmp = temp();
  const out = join(temp(), 'export');
  const s = new Script();
  const shown = s.present(D, { ...handsPiece(evidence), checks: [FLAT_PAGE_MEANT] });
  s.press(CONTROL, atSeconds(1));
  const before = SHOTS_BEFORE.map((t) => s.call({ call: 'view', panel: 'p1' }, t));
  const recording = s.call({ call: 'view', panel: 'p1', record: { to: RECORDING.to, fps: RECORDING.fps } }, RECORDING.from);
  const after = SHOTS_AFTER.map((t) => s.call({ call: 'view', panel: 'p1' }, t));
  const exported = s.call({ call: 'export', doc: D, out, video: { codec: 'png_seq' }, frame_rate: [1, 1] }, EXPORT_AT);
  const r = runShow(scenario(evidence, { [D]: 'p1' }, s.calls, { camera: clipCamera(CLIP), state }), `a 60 s round of the fixture through camera.clip${planted ? ` on the planted ${planted}` : ''}`, { planted, env: { TMPDIR: tmp } });
  presented(r[shown]!, 'the fixture piece');
  expect(r[exported]!['outcome'], `the run's export of the fixture, whose flat page film.blank is told is meant, is taken: ${show(r[exported], 800)}`).toBe('exported');
  expect(filesUnder(out).filter((f) => f.toLowerCase().endsWith('.png')).length, 'the run\'s export holds its frames for the scan to read').toBeGreaterThan(0);
  const failures: string[] = [];
  const shots = [...SHOTS_BEFORE.map((t, k) => [before[k]!, t] as const), ...SHOTS_AFTER.map((t, k) => [after[k]!, t] as const)];
  const screenshots = [...shots.map(([i, t]) => [i, `the screenshot at ${t / atSeconds(1)} s`] as const), [recording, `the recording from ${RECORDING.from / atSeconds(1)} s to ${RECORDING.to / atSeconds(1)} s`] as const];
  for (const [i, what] of screenshots) {
    const list = snapshotsOf(r[i]!, what);
    if (list.length === 0) failures.push(`${what} holds no picture`);
    list.forEach((h, k) => failures.push(...previewFailures(decodePng(getEvidence(evidence, h, `${what}, picture ${k}`)), `${what}, picture ${k}`)));
  }
  const roots = { 'the record': state, 'the evidence store': evidence, 'the run\'s export': out, 'the temporary folder': tmp };
  failures.push(...scanFor(roots, temp()));
  return failures;
}

describe(`${AC} no camera pixel leaves the backend`, () => {
  it(`${AC} after a 60 s round of the fixture through camera.clip, a scan of the record, the evidence store, the run's export and every screenshot and recording the check takes finds the pattern nowhere, and the preview in each screenshot is the blank "camera" box`, () => {
    theScanFindsTheClipsBlock();
    none(round(), 'the 60 s round');
  }, TIMEOUT);

  it(`${AC} a planted backend that hands frames to the evidence store, and one that writes a frame to the temporary folder, each leave the pattern and fail, naming the file`, () => {
    for (const [planted, where] of [[TO_EVIDENCE, 'the evidence store'], [TO_TMP, 'the temporary folder']] as const) {
      const failures = round(planted);
      expect(failures.some((f) => f.startsWith(`${where}: the file `)), `the planted ${planted} leaves the pattern in a file the scan names in ${where}: ${show(failures, 2000)}`).toBe(true);
    }
  }, TIMEOUT);
});
