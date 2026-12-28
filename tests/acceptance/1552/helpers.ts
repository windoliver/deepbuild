import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { expect } from 'vitest';
import {
  SCENE, answered, arr, bool, isObject, num, obj, run as run1413, str,
  type JsonObject, type JsonValue, type Startup,
} from '../1413/helpers.ts';

export { FPS, REOPENS, SCENE, W, liveCall, liveReply, reopenProblems, sceneDoc, useBuild, useDir, writeDoc } from '../1413/helpers.ts';
export type { JsonObject } from '../1413/helpers.ts';

export const AC1 = '#1552.5d2b2465';
export const AC2 = '#1552.76c78988';
export const AC3 = '#1552.4c1c4161';
export const AC4 = '#1552.9e63e438';
export const AC5 = '#1552.f8ecbb6c';
export const AC6 = '#1552.949370f9';
export const AC7 = '#1552.e360f1d5';

export const FRAMES = 40;
export const PLANTED = 20;

export type Planted =
  | 'trusts_work_done' | 'reads_ignoring_status' | 'reads_last_buffer_only' | 'reads_fence_only'
  | 'poll_stops_at_first_unfinished' | 'frees_abandoned_at_once' | 'reopens_tight_loop';
export type Status = 'completed' | 'error' | 'running';
export interface Buffer { label: string; status: Status | Status[] }
export interface Plant { frame: number; buffers: Buffer[] }

export function run(bin: string, out: string, calls: JsonObject[], planted?: Planted): JsonObject[] {
  const startup = (planted ? { planted } : {}) as Startup;
  return run1413(bin, out, calls, startup).replies;
}

export function runStartup(bin: string, out: string, calls: JsonObject[], startup: { planted?: Planted; failReopen?: number | 'always' }): JsonObject[] {
  return run1413(bin, out, calls, startup as Startup).replies;
}

export const framesCall = (extra: JsonObject): JsonObject => ({ call: 'frames', scene: SCENE, count: FRAMES, window_hash: true, fences: true, ...extra });
export const plantsField = (plants: Plant[]): JsonObject => ({ plant_buffers: plants as unknown as JsonValue });
export const renderCall = (frame: number, extra: JsonObject = {}): JsonObject => ({ call: 'render', scene: SCENE, frame, purpose: 'canonical', ...extra });

export interface Row { frame: number; drawn: boolean; shown_frame: number | null; pixel_hash: string | null; window_hash: string | null; over_limit_ms: number | null }
export interface BufferError { view: string; frame: number; buffer: string; poll: number }
export interface Fence { seq: number; event: string; slot: number | null; frame: number | null }
export interface Frames { rows: Row[]; errors: BufferError[]; fences: Fence[] }

const optNum = (v: JsonValue | undefined, what: string): number | null => (v === null || v === undefined ? null : num(v, what));
const optStr = (v: JsonValue | undefined, what: string): string | null => (v === null || v === undefined ? null : str(v, what));

export function framesOf(reply: JsonObject, what = 'the frames call'): Frames {
  answered(reply, what);
  const rows = arr(reply['frames'], `${what}: frames`).map((v, i): Row => {
    const f = obj(v, `${what}: frames[${i}]`);
    const at = `${what}: frame ${f['frame']}`;
    return {
      frame: num(f['frame'], `${at}: frame`), drawn: bool(f['drawn'], `${at}: drawn`),
      shown_frame: optNum(f['shown_frame'], `${at}: shown_frame`), pixel_hash: optStr(f['pixel_hash'], `${at}: pixel_hash`),
      window_hash: optStr(f['window_hash'], `${at}: window_hash`), over_limit_ms: optNum(f['over_limit_ms'], `${at}: over_limit_ms`),
    };
  });
  const errors = arr(reply['buffer_errors'], `${what}: buffer_errors`).map((v, i): BufferError => {
    const e = obj(v, `${what}: buffer_errors[${i}]`);
    return { view: str(e['view'], `buffer_errors[${i}].view`), frame: num(e['frame'], `buffer_errors[${i}].frame`), buffer: str(e['buffer'], `buffer_errors[${i}].buffer`), poll: num(e['poll'], `buffer_errors[${i}].poll`) };
  });
  const fences = arr(reply['fences'], `${what}: fences`).map((v, i): Fence => {
    const e = obj(v, `${what}: fences[${i}]`);
    return { seq: num(e['seq'], `fences[${i}].seq`), event: str(e['event'], `fences[${i}].event`), slot: optNum(e['slot'], `fences[${i}].slot`), frame: optNum(e['frame'], `fences[${i}].frame`) };
  });
  return { rows, errors, fences };
}

export function rowOf(f: Frames, frame: number): Row {
  const r = f.rows.find((x) => x.frame === frame);
  expect(r, `the frames reply has a row for frame ${frame}`).toBeDefined();
  return r!;
}

export function failedFrameProblems(f: Frames, frame: number): string[] {
  const out: string[] = [];
  const row = rowOf(f, frame);
  const before = rowOf(f, frame - 1);
  if (row.drawn) out.push(`frame ${frame} reads as drawn`);
  if (row.pixel_hash !== null) out.push(`frame ${frame} has a pixel hash ${row.pixel_hash}`);
  if (row.shown_frame !== frame - 1) out.push(`frame ${frame} shows frame ${row.shown_frame}, not the last good frame ${frame - 1}`);
  if (row.window_hash !== before.window_hash) out.push(`frame ${frame}'s window differs from frame ${frame - 1}'s`);
  if (f.fences.some((e) => e.event === 'gpu_done' && e.frame === frame)) out.push(`frame ${frame}'s slot reads gpu_done`);
  if (!f.fences.some((e) => e.event === 'abandon' && e.frame === frame)) out.push(`frame ${frame}'s slot is never abandoned`);
  return out;
}

export function reuseProblems(fences: Fence[]): string[] {
  const out: string[] = [];
  for (const a of fences.filter((e) => e.event === 'abandon')) {
    const next = fences.find((e) => e.event === 'render' && e.slot === a.slot && e.seq > a.seq);
    if (!next) continue;
    const later = fences.some((e) => e.event === 'gpu_done' && e.seq > a.seq && e.seq < next.seq && (e.frame ?? -1) > (a.frame ?? -1));
    if (!later) out.push(`slot ${a.slot} was handed out again for frame ${next.frame} after frame ${a.frame} failed, before a later submission's completion was observed`);
  }
  return out;
}

export function filesIn(dir: string): string[] {
  return readdirSync(dir).sort();
}

export interface Render { refused: boolean; code: string | null; settled: boolean; pixel_hash: string | null; file: string | null; receipt: boolean; message: string }

export function renderOf(reply: JsonObject): Render {
  return {
    refused: reply['code'] !== undefined, code: typeof reply['code'] === 'string' ? reply['code'] : null,
    settled: reply['settled'] === true, pixel_hash: typeof reply['pixel_hash'] === 'string' ? reply['pixel_hash'] : null,
    file: typeof reply['file'] === 'string' ? reply['file'] : null, receipt: isObject(reply['receipt']),
    message: typeof reply['message'] === 'string' ? reply['message'] : JSON.stringify(reply),
  };
}

export function failedRenderProblems(r: Render, frame: number, written: string[]): string[] {
  const out: string[] = [];
  if (r.code !== 'gpu_failed') out.push(`frame ${frame}: the render call answered ${r.code ?? 'with no failure'}, not gpu_failed`);
  if (r.settled) out.push(`frame ${frame}: the render reads settled`);
  if (r.pixel_hash !== null) out.push(`frame ${frame}: the render fed a content key ${r.pixel_hash}`);
  if (r.receipt) out.push(`frame ${frame}: the render fed a receipt`);
  if (written.length > 0) out.push(`frame ${frame}: the render wrote ${written.join(', ')}`);
  return out;
}

export function machineModel(): string {
  return execFileSync('sysctl', ['-n', 'hw.model'], { encoding: 'utf8' }).trim();
}

export function blocked(reason: string): never {
  expect.fail(`BLOCKED: ${reason}; this is not a pass`);
}
