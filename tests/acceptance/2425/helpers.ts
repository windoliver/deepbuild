import { TOOL, isObject, job, outputOf, show, shaOf, statusOf, stored, type Json, type Outcome, type World } from '../125/jobs/helpers.ts';
import { drawingWorld } from '../2373/pixel/helpers.ts';
import { deliversClips, encodeClip, frameNames, moduleExport, motionArgs, notDone } from '../2430/helpers.ts';
import {
  CLIP, PALETTE, WALK, changesBetween, clipCanvases, clipStill, firstDifference, hexAt, pairChanges, png, recordedWalk, sha256, unpng, type Frame,
} from './fixtures.ts';

export { drawingWorld, job, show };
export { none, failsNaming } from '../125/jobs/helpers.ts';

export const TIMEOUT = 3_600_000;
export const AC = {
  1: 'AC1 #2425.ea6e4b2e', 2: 'AC2 #2425.8a5e2941', 3: 'AC3 #2425.afaa53e9', 4: 'AC4 #2425.1c5d3e58',
  5: 'AC5 #2425.a9ab5021', 6: 'AC6 #2425.8f451d71', 7: 'AC7 #2425.2895c1da',
} as const;
export const PLANTS = {
  alone: 'snap_each_frame_alone', secondNearest: 'hold_while_second_nearest', cold: 'hold_starts_cold', boxBaseline: 'frames_box_baseline_only',
} as const;
export const CHECK_PLANT_ENV = 'DEEP_2425_PLANT';
export const WALK_PROMPT = 'a pixel walker steps in place, its shirt catching a sheen';

export const walkArgs = (prompt: string, pixel: Json = {}): Json => ({
  op: 'run', kind: 'drawing', tool: TOOL, params: JSON.stringify({ prompt, frames: WALK.frames, size: [WALK.side, WALK.side], pixel: { cell: WALK.cell, palette: PALETTE, ...pixel } }), inputs: [],
});

export function deliversFrames(w: World, byPrompt: Record<string, Buffer[]>): void {
  w.provider.script = (_stage, body) => {
    const frames = byPrompt[String(body['prompt'] ?? '')] ?? [];
    return { files: Object.fromEntries(frames.map((b, i) => [`frame_${i}`, b])) };
  };
}

export interface Walked { w: World; r: Outcome; frames: Frame[]; problems: string[] }
export async function walkRun(plant?: string, pixel: Json = {}, prompt = WALK_PROMPT): Promise<Walked> {
  const w = await drawingWorld(plant);
  deliversFrames(w, { [prompt]: recordedWalk().bytes });
  const r = await job(w, walkArgs(prompt, pixel));
  return { w, r, ...storedWalk(w, r, `the 24-frame walk${plant ? ` under ${plant}` : ''}`) };
}

export function storedWalk(w: World, r: Outcome, what: string): { frames: Frame[]; problems: string[] } {
  if (statusOf(r) !== 'done') return { frames: [], problems: [notDone(r, what)] };
  const problems: string[] = [];
  const frames: Frame[] = [];
  for (const name of frameNames(r)) {
    const bytes = stored(w, shaOf(r, name));
    if (!bytes) problems.push(`${what}: the evidence store holds no ${name} under ${shaOf(r, name) || 'no hash'}`);
    else frames.push(unpng(bytes));
  }
  if (frames.length !== WALK.frames && !problems.length) problems.push(`${what} stores ${frames.length} frames, not ${WALK.frames}`);
  return { frames, problems };
}

export function againstExpected(frames: Frame[], want: Frame[]): string[] {
  for (let k = 0; k < Math.min(frames.length, want.length); k++) {
    const at = firstDifference(frames[k]!, want[k]!);
    if (at) return [`frame.${k} differs from the expected frame first at (${at[0]}, ${at[1]}): it is ${hexAt(frames[k]!, at[0], at[1])} alpha ${frames[k]!.rgba[(at[1] * frames[k]!.width + at[0]) * 4 + 3]}, the expected ${hexAt(want[k]!, at[0], at[1])} alpha ${want[k]!.rgba[(at[1] * want[k]!.width + at[0]) * 4 + 3]}`];
  }
  return [];
}

export function holdOf(r: Outcome): Json | undefined {
  const made = outputOf(r, 'frame.0')?.['made_by'];
  return isObject(made) && isObject(made['hold']) ? (made['hold'] as Json) : undefined;
}

export function printed(what: string, r: Outcome, frames: Frame[]): void {
  console.log(`${what}: ${frames.map((_, k) => `frame.${k} ${shaOf(r, `frame.${k}`)}`).join(', ')}; made_by.hold ${show(holdOf(r))}`);
}

export const CLIP_PROMPT = 'a glint runs down the pixel walker\'s legs while its shirt flashes band by band';
export const CLIP_MOTION = { action: 'a glint runs down the legs while the shirt flashes band by band', loop: true, duration: CLIP.frames / 24 };

export async function loopRun(plant?: string): Promise<{ problems: string[]; pairs: number[]; wrap: number }> {
  const clip = encodeClip(clipCanvases());
  const w = await drawingWorld(plant);
  deliversClips(w, { [CLIP_PROMPT]: clip });
  const r = await job(w, motionArgs(w, CLIP_PROMPT, png(clipStill()), CLIP.still, CLIP_MOTION, { pixel: { cell: 8, palette: PALETTE } }));
  const what = `the looping clip${plant ? ` under ${plant}` : ''}`;
  if (statusOf(r) !== 'done') return { problems: [notDone(r, what)], pairs: [], wrap: 0 };
  const frames: Frame[] = [];
  const problems: string[] = [];
  for (const name of frameNames(r)) {
    const bytes = stored(w, shaOf(r, name));
    if (bytes) frames.push(unpng(bytes));
    else problems.push(`${what}: the evidence store holds no ${name}`);
  }
  if (frames.length !== CLIP.frames) return { problems: [...problems, `${what} stores ${frames.length} frames, not ${CLIP.frames}`], pairs: [], wrap: 0 };
  const pairs = pairChanges(frames);
  const wrap = changesBetween(frames[frames.length - 1]!, frames[0]!);
  const [low, high] = [Math.min(...pairs), Math.max(...pairs)];
  const last = `frame.${CLIP.frames - 1}`;
  console.log(`${what}: changes between neighbouring stored frames ${pairs.join(', ')}; the wrap from ${last} to frame.0 ${wrap}; made_by.hold ${show(holdOf(r))}; frames ${frames.map((f) => sha256(png(f)).slice(0, 12)).join(' ')}`);
  if (wrap > high) problems.push(`the wrap from ${last} to frame.0 changes ${wrap} pixels, more than any other pair (${high} at most)`);
  if (wrap < low) problems.push(`the wrap from ${last} to frame.0 changes ${wrap} pixels, fewer than any other pair (${low} at least)`);
  const hold = holdOf(r);
  const counted = pairs.reduce((s, n) => s + n, 0) + wrap;
  if (hold?.['flips_held'] !== counted) problems.push(`made_by.hold is ${show(hold)}: its flips_held isn't ${counted}, the changes over the stored frames' neighbouring pairs and the wrap`);
  else if (!(typeof hold['flips_alone'] === 'number' && hold['flips_alone'] > counted)) problems.push(`made_by.hold is ${show(hold)}: the frames snapped each on its own don't change more than the held ones`);
  return { problems, pairs, wrap };
}

export type FramesHold = (sprite: Buffer, palette: string[], o?: { drift?: number; loop?: boolean; blink_max?: number }) => string[] | Promise<string[]>;
export const framesHold = (): Promise<FramesHold> => moduleExport<FramesHold>('packages/jobs/asset-tools/check/pixel.mjs', 'framesHold');
