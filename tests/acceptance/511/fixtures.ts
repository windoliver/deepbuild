import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ffmpeg, probeFixture } from '../499/video/helpers.ts';
import { FLICKS, RATE, assetOf, film, lit, putEvidence, recorded, sha256, stage, tone, type JsonObject, type Take } from '../509/helpers.ts';

export const CLIP = { fps: 30, frames: 600, seconds: 20 } as const;
export const FRAME = FLICKS / CLIP.fps;
const FRAME_SAMPLES = RATE / CLIP.fps;
export const PLACED = { start: FLICKS, in: FLICKS / 2 } as const;
export const PICTURE = 'presenter';
export const SOUND = 'presenter_sound';
export const LATE_FRAMES = 3;

const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Made by the #511 acceptance tests.' };

let clipBytes: Buffer | undefined;
export function presenterClip(): Buffer {
  if (clipBytes) return clipBytes;
  const dir = mkdtempSync(join(tmpdir(), 'deep-511-clip-'));
  try {
    const out = join(dir, 'presenter.mp4');
    ffmpeg([
      '-y', '-f', 'lavfi', '-i', `color=c=gray:s=64x64:r=${CLIP.fps}`, '-f', 'lavfi', '-i', `sine=frequency=220:sample_rate=${RATE}`,
      '-frames:v', String(CLIP.frames), '-c:v', 'libx264', '-preset', 'veryfast', '-bf', '0', '-g', String(CLIP.fps), '-pix_fmt', 'yuv420p',
      '-c:a', 'flac', '-sample_fmt', 's16', '-strict', 'experimental', '-t', String(CLIP.seconds), out,
    ]);
    const frames = probeFixture(out).pts.length;
    if (frames !== CLIP.frames) throw Error(`BLOCKED: ffmpeg wrote a clip of ${frames} frames, not ${CLIP.frames}; this is not a pass`);
    clipBytes = readFileSync(out);
    return clipBytes;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export const LINES = [
  { id: 'l1', text: 'good evening and welcome to the last show this week' },
  { id: 'l2', text: 'our first story takes us down by the old harbor' },
  { id: 'l3', text: 'boats came home early as rain moved over the bay' },
  { id: 'l4', text: 'that is all from us so thank you and goodnight' },
] as const;
const WORDS_A_LINE = 10;
const WORD_SLOT_FRAMES = 12;
const WORD_SAMPLES = 6.75 * FRAME_SAMPLES;
const PAUSE_FRAMES = 24;
const TAKE_LEAD_FRAMES = 3;
const TAKE_FRAMES = TAKE_LEAD_FRAMES + WORDS_A_LINE * WORD_SLOT_FRAMES + 3;
const FIRST_ONSET_FRAME = 24;
const lineOnsetFrame = (line: number): number => FIRST_ONSET_FRAME + line * (WORDS_A_LINE * WORD_SLOT_FRAMES + PAUSE_FRAMES);

function takeOf(line: number): Take {
  const text = LINES[line]!.text;
  const words = text.split(' ').map((w, k) => {
    const start = (TAKE_LEAD_FRAMES + WORD_SLOT_FRAMES * k) * FRAME_SAMPLES + FRAME_SAMPLES / 2;
    return { text: w, start, end: start + WORD_SAMPLES };
  });
  return { text, samples: tone(TAKE_FRAMES / CLIP.fps, 0.1, 440 + 40 * line), words, regions: words.map((w) => [w.start, w.end]) };
}
const takeStartFlicks = (line: number, late: number): number => PLACED.start + (lineOnsetFrame(line) - TAKE_LEAD_FRAMES + late) * FRAME - PLACED.in;

export const frameShownAt = (t: number): number => Math.floor(((PLACED.in + Math.max(t, PLACED.start) - PLACED.start) * CLIP.fps) / FLICKS);

export interface Spoken { word: string; line: string; start: number; end: number; frame: number }
export function spoken(late = 0): Spoken[] {
  return LINES.flatMap((l, line) => takeOf(line).words.map((w) => {
    const start = takeStartFlicks(line, late) + w.start * (FLICKS / RATE);
    return { word: `${l.id}.word:${w.text}#1`, line: l.id, start, end: takeStartFlicks(line, late) + w.end * (FLICKS / RATE), frame: frameShownAt(start) };
  }));
}
export const wordsOf = (line: string, late = 0): { word: string; start: number; end: number }[] =>
  spoken(late).filter((w) => w.line === line).map(({ word, start, end }) => ({ word, start, end }));
export const REST_AFTER = FLICKS / 4;
export const pausesJudged = (): number => spoken().filter((w, i, all) => i > 0 && w.start - all[i - 1]!.end >= REST_AFTER).length;

export interface Table { open: number[]; found: boolean[] }
const CLOSED = 0.0625;
const OPEN = 0.75;
const OPEN_FRAMES_AFTER_ONSET = 7;
const ONSET_OFFSETS = [0, -1, 1] as const;
function mouthTable(offsetOf: (word: number) => number): Table {
  const open: number[] = Array.from({ length: CLIP.frames }, () => CLOSED);
  const found: boolean[] = Array.from({ length: CLIP.frames }, () => true);
  spoken().forEach((w, i) => { for (let g = w.frame + offsetOf(i); g < w.frame + OPEN_FRAMES_AFTER_ONSET; g++) open[g] = OPEN; });
  return { open, found };
}
export const inSyncTable = (): Table => mouthTable((word) => ONSET_OFFSETS[word % ONSET_OFFSETS.length]!);
export const opensFiveFramesLateTable = (): Table => mouthTable(() => 5);
export const AWAY = { first: 200, last: 259 } as const;
export function turnedAwayTable(): Table {
  const t = inSyncTable();
  for (let g = AWAY.first; g <= AWAY.last; g++) { t.open[g] = 0; t.found[g] = false; }
  return t;
}
const OPEN_WITHIN = 1;
const FOUND_AT = 0.98;
export function leftUnjudged(t: Table): Spoken[] {
  return spoken().filter((w) => {
    const window = Array.from({ length: 2 * OPEN_WITHIN + 2 }, (_, i) => w.frame - OPEN_WITHIN - 1 + i).filter((g) => g >= 0);
    return window.filter((g) => t.found[g] === true).length / window.length < FOUND_AT;
  });
}

export interface Model { model: string; weights: string }
export const M1: Model = { model: 'm@1.0.0', weights: sha256('the weights m@1.0.0 ran with') };
export const M2: Model = { model: 'm@2.0.0', weights: sha256('the weights m@2.0.0 ran with') };
export interface TrackRecord { kind: 'face.track'; model: string; weights: string; asset_sha256: string; rate: [number, number]; open: number[]; found: boolean[] }
export const trackRecord = (clip: string, m: Model, t: Table): TrackRecord =>
  ({ kind: 'face.track', model: m.model, weights: m.weights, asset_sha256: clip, rate: [CLIP.fps, 1], open: t.open, found: t.found });
export const putTrack = (evidence: string, record: TrackRecord): string => putEvidence(evidence, new TextEncoder().encode(JSON.stringify(record)));

export function presenterFilm(evidence: string, clip: string, attached: readonly string[], late = 0): JsonObject {
  const takes = LINES.map((_, line) => stage(evidence, takeOf(line)));
  const placed = { start: lit(PLACED.start / FLICKS), in: PLACED.in };
  return film({
    span: CLIP.seconds + 1,
    narrator: { name: 'The presenter', license: LICENSE, synthetic: false },
    assets: { clip: { sha256: clip, license: LICENSE, attached: [...attached] }, ...Object.fromEntries(LINES.map((l, line) => [`voice_${l.id}`, assetOf(takes[line]!, LICENSE)])) },
    lines: Object.fromEntries(LINES.map((l, line) => [l.id, recorded(`voice_${l.id}`, l.text, takeStartFlicks(line, late) / FLICKS)])),
    strips: { [SOUND]: { track: 1, src: clip, ...placed, out: CLIP.seconds * FLICKS, rate: 1 } },
    items: [{ id: PICTURE, kind: 'image@1', name: 'The presenter', order: 'a3', params: { asset: clip, box: [0, 0, 64, 64], fit: 'fill', alt: 'A presenter speaking to the camera', frames: { ...placed, rate: [1, 1] } } }],
  });
}
export const playsOf = (clip: string, attached: readonly string[]): JsonObject => ({ asset: clip, start: PLACED.start, in: PLACED.in, rate: [1, 1], attached: [...attached] });
