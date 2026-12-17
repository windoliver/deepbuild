import { spawnSync } from 'node:child_process';
import { expect } from 'vitest';
import { CHART, REPO, arr, blocked, brief, chartItem, decodePng, getAsset, inSeconds, isObject, obj, scenarioOf, str, type Image, type JsonObject, type JsonValue } from '../164/helpers.ts';

export * from '../164/helpers.ts';

export const CRITERION = '#4073.610d7adc';
export const UNPLAYED = 'render_back_draws_unplayed';
export type Box = [number, number, number, number];
export interface Still { image: Image; boxes: Record<string, Box> }

export function runLab(bin: string, evidence: string, docs: readonly string[], calls: JsonObject[], planted?: string): JsonObject[] {
  const label = `deep-show run${planted ? ` (planted ${planted})` : ''}`;
  const scenario = { ...scenarioOf(evidence, { docs }, calls), ...(planted ? { planted } : {}) };
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 2 * 1024 * 1024 * 1024, timeout: 3_000_000, killSignal: 'SIGKILL' });
  if (r.error) throw Error(`${label}: ${r.error.message}`);
  expect(r.status, `${label} exits 0; stdout: ${r.stdout.slice(0, 1500)}; stderr: ${r.stderr.slice(-3000)}`).toBe(0);
  const lines = r.stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${label}: one output line`).toBe(1);
  const out = obj(JSON.parse(lines[0]!) as JsonValue, `${label}: the answer`);
  expect(out['ok'], `${label} accepted the scenario: ${brief(out, 3000)}`).toBe(true);
  const replies = arr(out['replies'], `${label}: replies`).map((v, i) => obj(v, `${label}: replies[${i}]`));
  expect(replies.length, `${label}: one reply per call`).toBe(calls.length);
  return replies;
}

export function chartHolding(columns: { x: JsonValue; angle: JsonValue }, n: number): JsonObject {
  const params = Object.entries(obj(chartItem['params'], 'the chart\'s params')).filter(([k]) => k !== 'rows');
  return { ...chartItem, params: { ...Object.fromEntries(params), n, columns } };
}

function blockedWithoutGpu(reply: JsonObject, what: string): void {
  const issues = Array.isArray(reply['issues']) ? reply['issues'].filter(isObject) : [];
  const code = [reply['code'], ...issues.map((i) => i['code'])].find((c) => c === 'unsupported_platform' || c === 'gpu_unavailable');
  if (code) blocked(`${what}: ${String(code)}: no GPU to draw the lab's frames on`);
}
function pngIn(evidence: string, reply: JsonObject, what: string): Image {
  const shot = obj(arr(reply['snapshots'], `${what}: snapshots`)[0], `${what}: snapshots[0]`);
  return decodePng(getAsset(evidence, str(shot['sha256'], `${what}: the snapshot's sha256`), what), what);
}
export function stillOf(evidence: string, reply: JsonObject, what: string): Still {
  blockedWithoutGpu(reply, what);
  expect(reply['outcome'], `${what}: render_back draws the frame: ${brief(reply, 800)}`).toBe('presented');
  const boxes: Record<string, Box> = {};
  for (const row of Array.isArray(reply['visible']) ? reply['visible'].filter(isObject) : []) {
    const b = row['box'];
    if (typeof row['id'] === 'string' && Array.isArray(b) && b.length === 4 && b.every((v) => typeof v === 'number')) boxes[row['id']] = b as Box;
  }
  return { image: pngIn(evidence, reply, what), boxes };
}
export function evalPictureOf(evidence: string, reply: JsonObject, what: string): Image {
  blockedWithoutGpu(reply, what);
  expect(reply['outcome'], `${what}: the frame is evaluated: ${brief(reply, 800)}`).toBe('evaluated');
  return pngIn(evidence, reply, what);
}

interface Apart { n: number; within: string }
export function pixelsApart(a: Image, b: Image, counted: (x: number, y: number) => boolean = () => true): Apart {
  let n = 0;
  const lo = [Infinity, Infinity];
  const hi = [-1, -1];
  for (let y = 0; y < a.height; y++) {
    for (let x = 0; x < a.width; x++) {
      const o = (y * a.width + x) * 4;
      if (!counted(x, y) || [0, 1, 2, 3].every((k) => a.rgba[o + k] === b.rgba[o + k])) continue;
      n++;
      lo[0] = Math.min(lo[0]!, x); lo[1] = Math.min(lo[1]!, y); hi[0] = Math.max(hi[0]!, x); hi[1] = Math.max(hi[1]!, y);
    }
  }
  return { n, within: n ? `x ${lo[0]} to ${hi[0]}, y ${lo[1]} to ${hi[1]}` : 'nowhere' };
}
const sized = (...images: Image[]): boolean => images.every((i) => i.width === images[0]!.width && i.height === images[0]!.height);
const boxText = (b: Box): string => `[${b.map((v) => v.toFixed(1)).join(', ')}]`;
const inside = (b: Box) => (x: number, y: number): boolean => x >= Math.floor(b[0]) && x < Math.ceil(b[0] + b[2]) && y >= Math.floor(b[1]) && y < Math.ceil(b[1] + b[3]);

export interface Read { text: string; x: number; angle: number }
export function afterLandingFailures(t: number, still: Still, picture: Image, holding: Still, read: Read, what: string): string[] {
  if (!sized(still.image, picture, holding.image)) return [`${what}: the still, eval's picture and the reference still differ in size`];
  const box = holding.boxes[CHART];
  if (!box) return [`${what}: at ${inSeconds(t)} the lab whose chart holds eval's row as fixed columns lists no ${CHART} row in render_back's visible table, so the chart's point has no box to judge`];
  const failures: string[] = [];
  const readout = pixelsApart(still.image, picture, (x, y) => !inside(box)(x, y));
  if (readout.n) failures.push(`${what}: at ${inSeconds(t)} the still differs from eval's picture of the same time, which draws the readout ${JSON.stringify(read.text)}, in ${readout.n} px (${readout.within}) outside the chart's point`);
  const point = pixelsApart(still.image, holding.image, inside(box));
  const listed = still.boxes[CHART] ? `the still lists ${CHART} at ${boxText(still.boxes[CHART])}` : `the still lists no ${CHART} row`;
  if (point.n) failures.push(`${what}: at ${inSeconds(t)} the chart's point eval reads (x ${read.x}, angle ${read.angle}) isn't drawn as the lab holding that row draws it in ${boxText(box)}: ${point.n} px differ; ${listed}`);
  return failures;
}

export interface ReplayTimes { inside: number; child: number; after: number }
export function replayStillFailures(tc: number, times: ReplayTimes, stills: Record<keyof ReplayTimes, Still>, what: string): string[] {
  if (!sized(stills.inside.image, stills.child.image, stills.after.image)) return [`${what}: the three stills differ in size`];
  const failures: string[] = [];
  if (pixelsApart(stills.inside.image, stills.after.image).n === 0) failures.push(`${what}: the still at ${inSeconds(times.inside)}, 4 s into the replay of the landing at ${inSeconds(tc)}, is the still at ${inSeconds(times.after)}, after the replay`);
  const child = pixelsApart(stills.inside.image, stills.child.image);
  if (child.n) failures.push(`${what}: the still at ${inSeconds(times.inside)}, 4 s into the replay, isn't the frame at its child time ${inSeconds(times.child)}: ${child.n} px differ (${child.within})`);
  return failures;
}
