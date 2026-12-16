import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import {
  REPO, SPEED, Script, arr, blocked, brief, decodePng, docId, getAsset, isObject, labDoc, obj, scenarioOf, secs, str, type Image, type JsonObject, type JsonValue,
} from '../164/helpers.ts';

export * from '../164/helpers.ts';

export const CHART_POINT = '#5838.fb2866b3';
export const CLEAR_BADGE = '#5838.5290154e';
export const SESSION_ITEMS = 'window_draws_session_items';
export const BADGE_OVER_READOUT = 'window_badge_over_readout';
export const LAB = docId(1);
export const WINDOW: [number, number] = [960, 540];
export const AT = secs(7.45);
export const TOLERANCE = 8;
export type Box = [number, number, number, number];

export interface LabParts { chart: boolean; readout: boolean }
export function launchLab(parts: LabParts): JsonObject {
  return labDoc({ title: 'The launch lab', from: true, replay: true, panel: true, chart: parts.chart, ...(parts.readout ? { readout: 'computed' as const } : {}) });
}

export interface Fired { calls: JsonObject[]; shown: number; back: number }
export function firedAndAskedBack(document: JsonObject): Fired {
  const s = new Script();
  const shown = s.present(LAB, document);
  s.enter('p1', 'speed', SPEED, secs(0.3));
  s.enter('p1', 'angle', 45, secs(0.5));
  s.enter('p1', 'fire', true, secs(2));
  const back = s.renderBack(LAB, AT, 1, WINDOW);
  return { calls: s.calls, shown, back };
}

function blockedWithoutGpu(codes: readonly JsonValue[], what: string): void {
  const code = codes.find((c) => c === 'unsupported_platform' || c === 'gpu_unavailable');
  if (code) blocked(`${what}: ${String(code)}: no GPU or window to draw the lab on`);
}

export interface Badge { name: string | null; box: Box }
export interface Screen { image: Image; scale: number; replies: JsonObject[]; items: Record<string, Box>; badges: Badge[] }
const boxOf = (v: JsonValue | undefined): Box | null => (Array.isArray(v) && v.length === 4 && v.every((n) => typeof n === 'number') ? (v as Box) : null);

export function screenAt(bin: string, evidence: string, out: string, calls: JsonObject[], scale: number, planted?: string): Screen {
  const label = `deep-show screen at scale ${scale}${planted ? ` (planted ${planted})` : ''}`;
  const png = join(out, 'window.png');
  const input = { ...scenarioOf(evidence, { docs: [LAB] }, calls), window: [...WINDOW], out: png, t: AT, scale, ...(planted ? { planted } : {}) };
  const r = spawnSync(bin, ['screen'], { cwd: REPO, input: `${JSON.stringify(input)}\n`, encoding: 'utf8', maxBuffer: 2 * 1024 * 1024 * 1024, timeout: 3_000_000, killSignal: 'SIGKILL' });
  if (r.error) throw Error(`${label}: ${r.error.message}`);
  expect(r.status, `${label} exits 0; stdout: ${r.stdout.slice(0, 1500)}; stderr: ${r.stderr.slice(-3000)}`).toBe(0);
  const lines = r.stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${label}: one output line`).toBe(1);
  const answer = obj(JSON.parse(lines[0]!) as JsonValue, `${label}: the answer`);
  const placeholders = Array.isArray(answer['placeholders']) ? answer['placeholders'].filter(isObject) : [];
  blockedWithoutGpu([answer['code'] ?? null, ...placeholders.map((p) => p['code'] ?? null)], label);
  expect(answer['ok'], `${label} draws the window: ${brief(answer, 3000)}`).toBe(true);
  expect(existsSync(png), `${label} writes its PNG`).toBe(true);
  const image = decodePng(new Uint8Array(readFileSync(png)), `${label}: the PNG`);
  expect([image.width, image.height], `${label}: the PNG is the ${WINDOW[0]} × ${WINDOW[1]} window at ${scale} px a point`).toEqual([WINDOW[0] * scale, WINDOW[1] * scale]);
  const replies = arr(answer['replies'], `${label}: replies`).map((v, i) => obj(v, `${label}: replies[${i}]`));
  expect(replies.length, `${label}: one reply per call`).toBe(calls.length);
  const items: Record<string, Box> = {};
  for (const row of Array.isArray(answer['items']) ? answer['items'].filter(isObject) : []) {
    const b = boxOf(row['box']);
    if (typeof row['id'] === 'string' && b && !items[row['id']]) items[row['id']] = b;
  }
  const badges: Badge[] = [];
  for (const row of Array.isArray(answer['badges']) ? answer['badges'].filter(isObject) : []) {
    const b = boxOf(row['box']);
    if (b) badges.push({ name: typeof row['name'] === 'string' ? row['name'] : null, box: b });
  }
  return { image, scale, replies, items, badges };
}

export function stillOf(evidence: string, reply: JsonObject, what: string): Image {
  const issues = Array.isArray(reply['issues']) ? reply['issues'].filter(isObject) : [];
  blockedWithoutGpu([reply['code'] ?? null, ...issues.map((i) => i['code'] ?? null)], what);
  expect(reply['outcome'], `${what}: render_back draws the frame: ${brief(reply, 800)}`).toBe('presented');
  const shot = obj(arr(reply['snapshots'], `${what}: snapshots`)[0], `${what}: snapshots[0]`);
  return decodePng(getAsset(evidence, str(shot['sha256'], `${what}: the snapshot's sha256`), what), what);
}

export function differingBox(a: Image, b: Image, perPoint: number): Box | null {
  expect([a.width, a.height], 'the two pictures compared are the same size').toEqual([b.width, b.height]);
  let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
  for (let y = 0; y < a.height; y++) {
    for (let x = 0; x < a.width; x++) {
      const o = (y * a.width + x) * 4;
      if ([0, 1, 2, 3].every((k) => Math.abs(a.rgba[o + k]! - b.rgba[o + k]!) <= TOLERANCE)) continue;
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
    }
  }
  return x1 < 0 ? null : [x0 / perPoint, y0 / perPoint, (x1 + 1 - x0) / perPoint, (y1 + 1 - y0) / perPoint];
}

export const boxText = (b: Box): string => `[${b.map((v) => v.toFixed(2)).join(', ')}]`;
export const edgesApart = (a: Box, b: Box): number =>
  Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[0] + a[2] - b[0] - b[2]), Math.abs(a[1] + a[3] - b[1] - b[3]));
export const intersect = (a: Box, b: Box): boolean => a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];
export const holds = (outer: Box, inner: Box, slack: number): boolean =>
  inner[0] >= outer[0] - slack && inner[1] >= outer[1] - slack && inner[0] + inner[2] <= outer[0] + outer[2] + slack && inner[1] + inner[3] <= outer[1] + outer[3] + slack;
