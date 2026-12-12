import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CLIP, DOC, MARKS, Script, TIMEOUT, arr, atSeconds, blocked, clipCamera, criterion, decodePng, getEvidence, isObject, mirrorClip, none, obj, patternIn, prebuild, presented, redact,
  runShow, scenario, sha256, show, str, useTemp, type Image, type JsonObject, type JsonValue, type Rgb,
} from '../1186/helpers.ts';
import { CONTROL, PAGE, PREVIEW_RECT, handsPiece } from '../1186/fixtures.ts';

const CRITERION = "The clip carries a 64 × 64 px block of a fixed colour pattern in one corner. After a 60 s round of the fixture through `camera.clip`, a scan of the record, the evidence store, the run's export and every screenshot and recording the check takes finds the pattern nowhere, and the preview in each screenshot is the blank \"camera\" box; a planted backend that hands frames to the evidence store, and one that writes a frame to the temporary folder, each leave the pattern and fail, naming the file";
const AC = criterion(2, CRITERION);

prebuild('clip');
const temp = useTemp();

const D = DOC(2);
const TO_EVIDENCE = 'input_hands_frames_to_evidence';
const TO_TMP = 'input_hands_frame_to_tmp';
const SPAN = atSeconds(70);
const PRESS_AT = atSeconds(1);
const SHOTS_BEFORE = [3, 6, 9].map(atSeconds);
const RECORDING = [atSeconds(10), atSeconds(20)] as const;
const SHOTS_AFTER = [24, 40, 61].map(atSeconds);
const EXPORT_AT = atSeconds(62);
const SKIN: Rgb[] = [[168, 116, 93], [214, 160, 130], [246, 208, 182]];
const WALL = '0xc3ccd1';
const MIB = 1024 * 1024;
const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const JPEG_START = Buffer.from([0xff, 0xd8, 0xff]);
const MOST_JPEGS = 10;
const MOVIE_BOXES = ['ftyp', 'moov', 'mdat', 'wide', 'free', 'skip'];
const RGB_TOLERANCE = 60;
const LUMA_TOLERANCE = 4;
const GAP = 3;
const ROW = [0, 1, 2, 3];
const INTERPOLATED_CHROMA = ['-sws_flags', 'bicubic+full_chroma_int+accurate_rnd'];
const RGB_FORMATS = ['bgra', 'rgba', 'argb', 'abgr', 'rgb24', 'bgr24'];
const YUV_FORMATS = ['nv12', 'yuv420p', 'uyvy422', 'yuyv422'];

function ffmpeg(args: string[], what: string): void {
  const run = spawnSync('ffmpeg', ['-nostdin', '-loglevel', 'error', '-y', ...args], { encoding: 'utf8', maxBuffer: 64 * MIB, timeout: 600_000, killSignal: 'SIGKILL' });
  if (run.error && (run.error as NodeJS.ErrnoException).code === 'ENOENT') blocked(`${what} needs ffmpeg on PATH (Homebrew's ffmpeg), which this machine lacks`);
  if (run.status !== 0) throw Error(`${what}: ffmpeg ${redact(args.join(' '))} failed: ${redact((run.stderr ?? '').slice(-1500))}`);
}
function tried<T>(find: () => T): T | null {
  try { return find(); } catch (err) { if (err instanceof Error && err.message.startsWith('BLOCKED')) throw err; return null; }
}

function imageOfPng(bytes: Buffer, scratch: string, what: string): Image {
  const plain = tried(() => decodePng(bytes));
  if (plain) return plain;
  const file = join(scratch, `${sha256(bytes).slice(0, 16)}.png`);
  writeFileSync(file, bytes);
  ffmpeg(['-i', file, '-frames:v', '1', '-pix_fmt', 'rgba', `${file}.rgba.png`], what);
  return decodePng(readFileSync(`${file}.rgba.png`));
}
function imageOfJpeg(bytes: Buffer, scratch: string, what: string): Image {
  const file = join(scratch, `${sha256(bytes).slice(0, 16)}.jpg`);
  writeFileSync(file, bytes);
  ffmpeg(['-i', file, '-frames:v', '1', '-pix_fmt', 'rgba', `${file}.png`], what);
  return decodePng(readFileSync(`${file}.png`));
}
function framesOfMovie(file: string, scratch: string, what: string): string[] {
  const out = mkdtempSync(join(scratch, 'frames-'));
  ffmpeg(['-i', file, '-vf', 'select=not(mod(n\\,30))', '-fps_mode', 'vfr', '-pix_fmt', 'rgba', join(out, 'f%05d.png')], what);
  return readdirSync(out).sort().map((f) => join(out, f));
}
const isMovie = (b: Buffer): boolean => MOVIE_BOXES.includes(b.toString('latin1', 4, 8))
  || b.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))
  || (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'AVI ');
function jpegStarts(b: Buffer): number[] {
  const out: number[] = [];
  for (let i = b.indexOf(JPEG_START); i >= 0 && out.length < MOST_JPEGS; i = b.indexOf(JPEG_START, i + 3)) out.push(i);
  return out;
}

interface Layout { name: string; stride: number; at: number; red: number; blue: number; luma: Int8Array | null; minRun: number }
const lumaOf = ([r, g, b]: Rgb): number => 0.299 * r + 0.587 * g + 0.114 * b;
const LUMA_RANGES: [string, number[]][] = [
  ['full-range', MARKS.map(lumaOf)],
  ['video-range', MARKS.map((c) => 16 + (lumaOf(c) * 219) / 255)],
];
const ONLY_MARK = Int8Array.from({ length: 16 }, (_, bits) => ([1, 2, 4, 8].indexOf(bits)));
function channelMarks(channel: 0 | 1 | 2): Uint8Array {
  return Uint8Array.from({ length: 256 }, (_, v) => MARKS.reduce((bits, c, k) => (Math.abs(v - c[channel]) <= RGB_TOLERANCE ? bits | (1 << k) : bits), 0));
}
const CHANNEL_MARKS = [channelMarks(0), channelMarks(1), channelMarks(2)] as const;
const lumaMarks = (luma: number[]): Int8Array => Int8Array.from({ length: 256 }, (_, v) => luma.findIndex((y) => Math.abs(v - y) <= LUMA_TOLERANCE));
function layouts(): Layout[] {
  const out: Layout[] = [];
  for (const bpp of [4, 3]) for (const order of ['bgr', 'rgb'] as const) for (let at = 0; at < bpp; at++) {
    out.push({ name: `${bpp * 8}-bit ${order.toUpperCase()} from byte ${at}`, stride: bpp, at, red: order === 'rgb' ? 0 : 2, blue: order === 'rgb' ? 2 : 0, luma: null, minRun: 4 });
  }
  for (const [range, luma] of LUMA_RANGES) for (const stride of [1, 2]) for (let at = 0; at < stride; at++) {
    out.push({ name: `${range} luma, one byte in ${stride}, from byte ${at}`, stride, at, red: 0, blue: 0, luma: lumaMarks(luma), minRun: 6 });
  }
  return out;
}
const LAYOUTS = layouts();

interface Run { mark: number; start: number; end: number }
function rowOfBlock(runs: Run[]): 'plain' | 'mirrored' | null {
  if (runs.length < 4) return null;
  const [a, b, c, d] = runs.slice(-4) as [Run, Run, Run, Run];
  const marks = [a.mark, b.mark, c.mark, d.mark].join();
  const order = marks === ROW.join() ? 'plain' : marks === [...ROW].reverse().join() ? 'mirrored' : null;
  if (!order) return null;
  if (b.start - a.end > GAP || c.start - b.end > GAP || d.start - c.end > GAP) return null;
  const [lb, lc] = [b.end - b.start, c.end - c.start];
  const cell = (lb + lc) / 2;
  const slack = Math.max(GAP, cell / 4);
  return Math.abs(lb - lc) <= slack && a.end - a.start >= cell - slack && d.end - d.start >= cell - slack ? order : null;
}
function rowIn(bytes: Buffer, l: Layout): string | null {
  const runs: Run[] = [];
  let mark = -2; let start = 0; let px = 0;
  const close = (end: number): 'plain' | 'mirrored' | null => {
    if (mark < 0 || end - start < l.minRun) return null;
    const last = runs[runs.length - 1];
    if (last && last.mark === mark && start - last.end <= GAP) last.end = end;
    else runs.push({ mark, start, end });
    if (runs.length > 4) runs.shift();
    return rowOfBlock(runs);
  };
  const [rs, gs, bs] = CHANNEL_MARKS;
  const width = l.luma ? 1 : 3;
  for (let i = l.at; i + width <= bytes.length; i += l.stride, px++) {
    const m = l.luma ? l.luma[bytes[i]!]! : ONLY_MARK[rs[bytes[i + l.red]!]! & gs[bytes[i + 1]!]! & bs[bytes[i + l.blue]!]!]!;
    if (m === mark) continue;
    const found = close(px);
    if (found) return `a row of the block${found === 'mirrored' ? ', mirrored,' : ''} as raw ${l.name}, ending at byte ${i}`;
    mark = m; start = px;
  }
  const found = close(px);
  return found ? `a row of the block${found === 'mirrored' ? ', mirrored,' : ''} as raw ${l.name}, at the end of the file` : null;
}

function blockIn(file: string, scratch: string): string | null {
  const bytes = readFileSync(file);
  const where = redact(file);
  const images: [string, () => Image][] = [];
  if (bytes.subarray(0, 8).equals(PNG_SIGNATURE)) images.push(['it, a PNG', () => imageOfPng(bytes, scratch, `the PNG ${where}`)]);
  for (const at of jpegStarts(bytes)) images.push([`a JPEG at byte ${at} of it`, () => imageOfJpeg(bytes.subarray(at, Math.min(bytes.length, at + 8 * MIB)), scratch, `a JPEG at byte ${at} of ${where}`)]);
  for (const [form, image] of images) {
    const hit = tried(() => patternIn(image()));
    if (hit) return `${hit} in ${form}`;
  }
  if (isMovie(bytes)) {
    for (const frame of tried(() => framesOfMovie(file, scratch, `the frames of ${where}`)) ?? []) {
      const hit = tried(() => patternIn(imageOfPng(readFileSync(frame), scratch, `a frame of ${where}`)));
      if (hit) return `${hit} in a frame of it, a movie`;
    }
  }
  for (const l of LAYOUTS) {
    const hit = rowIn(bytes, l);
    if (hit) return hit;
  }
  return null;
}
function filesUnder(root: string): string[] {
  if (!existsSync(root)) return [];
  if (statSync(root).isFile()) return [root];
  return readdirSync(root, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))
    .flatMap((d) => (d.isDirectory() ? filesUnder(join(root, d.name)) : d.isFile() ? [join(root, d.name)] : []));
}
function scan(roots: Record<string, string>, scratch: string): string[] {
  const found: string[] = [];
  for (const [what, root] of Object.entries(roots)) {
    for (const file of filesUnder(root)) {
      const hit = blockIn(file, scratch);
      if (hit) { found.push(`${what}: the file ${redact(file)} (${relative(root, file)}) holds ${hit}`); break; }
    }
  }
  return found;
}

interface Form { what: string; file: string }
function decodedForms(source: string, dir: string, tag: string): Form[] {
  const forms: Form[] = [];
  const one = (what: string, args: string[], ext: string): string => {
    const file = join(dir, `${sha256(`${tag} ${what}`).slice(0, 12)}.${ext}`);
    ffmpeg(['-i', source, '-frames:v', '1', ...args, file], `${tag} as ${what}`);
    forms.push({ what: `${tag}'s first frame as ${what}`, file });
    return file;
  };
  let bgra = '';
  for (const [chroma, flags] of [['nearest chroma', []], ['interpolated chroma', INTERPOLATED_CHROMA]] as const) {
    for (const pix of RGB_FORMATS) {
      const file = one(`raw ${pix} pixels, ${chroma}`, [...flags, '-f', 'rawvideo', '-pix_fmt', pix], 'raw');
      if (pix === 'bgra') bgra = file;
    }
    one(`a PNG, ${chroma}`, [...flags, '-pix_fmt', 'rgba'], 'png');
  }
  for (const pix of YUV_FORMATS) one(`raw ${pix} pixels`, ['-f', 'rawvideo', '-pix_fmt', pix], 'raw');
  const headed = join(dir, `${sha256(`${tag} headed`).slice(0, 12)}.bin`);
  writeFileSync(headed, Buffer.concat([Buffer.from('header!'), readFileSync(bgra)]));
  forms.push({ what: `${tag}'s first frame as raw bgra pixels, interpolated chroma, after a 7-byte header`, file: headed });
  one('a JPEG', ['-q:v', '2'], 'jpg');
  const movie = join(dir, `${sha256(`${tag} movie`).slice(0, 12)}.mp4`);
  ffmpeg(['-i', source, '-t', '2', '-an', '-c:v', 'mpeg4', '-q:v', '2', movie], `${tag} as an MPEG-4 movie`);
  forms.push({ what: `${tag}'s first 2 s as an MPEG-4 movie`, file: movie });
  return forms;
}

function scanFindsTheBlockInEveryFormOfAFrame(): void {
  const dir = temp();
  const scratch = temp();
  const failures: string[] = [];
  const mirror = mirrorClip(dir);
  for (const [source, tag, mirrored] of [[CLIP, 'the clip', false], [mirror, 'the clip\'s mirror image', true]] as const) {
    for (const f of [{ what: `${tag}'s own movie file`, file: source }, ...decodedForms(source, dir, tag)]) {
      const hit = blockIn(f.file, scratch);
      if (hit === null) failures.push(`the scan finds no block in ${f.what}`);
      else if (/mirrored/.test(hit) !== mirrored) failures.push(`the scan finds the block in ${f.what} ${mirrored ? 'unmirrored' : 'mirrored'}: ${hit}`);
    }
  }
  const painted = join(dir, 'painted.mov');
  ffmpeg(['-i', CLIP, '-t', '2', '-an', '-vf', `drawbox=x=0:y=0:w=64:h=64:color=${WALL}:t=fill`, '-c:v', 'mjpeg', '-q:v', '2', painted], 'the clip with its block painted over');
  for (const f of [{ what: 'the clip with its block painted over', file: painted }, ...decodedForms(painted, dir, 'the clip with its block painted over')]) {
    const hit = blockIn(f.file, scratch);
    if (hit !== null) failures.push(`the scan finds the block in ${f.what}, where it was painted over: ${hit}`);
  }
  none(failures, 'the scan on the clip\'s frames in every form a decoded frame can take');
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
      const c: Rgb = [im.rgba[o]!, im.rgba[o + 1]!, im.rgba[o + 2]!];
      counts.set(c.join(), (counts.get(c.join()) ?? 0) + 1);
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

function round(planted?: string): string[] {
  const evidence = temp();
  const state = temp();
  const tmp = temp();
  const out = join(temp(), 'export');
  mkdirSync(out, { recursive: true });
  const s = new Script();
  const shown = s.present(D, { ...handsPiece(evidence), checks: [{ kind: 'film.blank', except: [[0, SPAN]] }] });
  s.press(CONTROL, PRESS_AT);
  const before = SHOTS_BEFORE.map((t) => s.call({ call: 'view', panel: 'p1' }, t));
  const recording = s.call({ call: 'view', panel: 'p1', record: { to: RECORDING[1], fps: 2 } }, RECORDING[0]);
  const after = SHOTS_AFTER.map((t) => s.call({ call: 'view', panel: 'p1' }, t));
  const exported = s.call({ call: 'export', doc: D, out, video: { codec: 'png_seq' }, frame_rate: [1, 1] }, EXPORT_AT);
  const r = runShow(scenario(evidence, { [D]: 'p1' }, s.calls, { camera: clipCamera(CLIP), state }), `a 60 s round of the fixture through camera.clip${planted ? ` on the planted ${planted}` : ''}`, { planted, env: { TMPDIR: tmp } });
  presented(r[shown]!, 'the fixture piece');
  expect(r[exported]!['outcome'], `the run's export of the fixture is delivered: ${show(r[exported], 1500)}`).toBe('exported');
  expect(filesUnder(out).length, 'the run\'s export wrote its frames').toBeGreaterThan(0);
  const failures: string[] = [];
  const pictures: [number, string][] = [
    ...before.map((i, k): [number, string] => [i, `the screenshot at ${SHOTS_BEFORE[k]! / atSeconds(1)} s`]),
    [recording, `the recording from ${RECORDING[0] / atSeconds(1)} s to ${RECORDING[1] / atSeconds(1)} s`],
    ...after.map((i, k): [number, string] => [i, `the screenshot at ${SHOTS_AFTER[k]! / atSeconds(1)} s`]),
  ];
  for (const [i, what] of pictures) {
    const list = snapshotsOf(r[i]!, what);
    if (list.length === 0) failures.push(`${what} holds no picture`);
    list.forEach((h, k) => failures.push(...previewFailures(decodePng(getEvidence(evidence, h, `${what}, picture ${k}`)), `${what}, picture ${k}`)));
  }
  failures.push(...scan({ 'the record': state, 'the evidence store': evidence, 'the run\'s export': out, 'the temporary folder': tmp }, temp()));
  return failures;
}

describe(`${AC} no camera pixel leaves the backend`, () => {
  it(`${AC} after a 60 s round of the fixture through camera.clip, a scan of the record, the evidence store, the run's export and every screenshot and recording the check takes finds the pattern nowhere, and the preview in each screenshot is the blank "camera" box`, () => {
    scanFindsTheBlockInEveryFormOfAFrame();
    none(round(), 'the 60 s round');
  }, TIMEOUT);

  it(`${AC} a planted backend that hands frames to the evidence store, and one that writes a frame to the temporary folder, each leave the pattern and fail, naming the file`, () => {
    for (const [planted, where] of [[TO_EVIDENCE, 'the evidence store'], [TO_TMP, 'the temporary folder']] as const) {
      const failures = round(planted);
      expect(failures.some((f) => f.startsWith(`${where}: the file `)), `the planted ${planted} leaves the pattern in a file the scan names in ${where}: ${show(failures, 2000)}`).toBe(true);
    }
  }, TIMEOUT);
});
