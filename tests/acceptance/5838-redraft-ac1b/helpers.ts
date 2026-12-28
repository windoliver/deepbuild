import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { REPO, arr, blocked, brief, decodePng, getAsset, isObject, obj, scenarioOf, str, type Image, type JsonObject, type JsonValue } from '../164/helpers.ts';

export * from '../164/helpers.ts';

export const CRITERION = '#5838.fb2866b3';
export const SESSION_ITEMS = 'window_draws_session_items';
export const WINDOW: [number, number] = [960, 540];
export type Edges = [number, number, number, number];
export interface Screened { window: Image; replies: JsonObject[] }

const GPU_CODES = ['unsupported_platform', 'gpu_unavailable'];

function blockedOnGpu(codes: JsonValue[], what: string): void {
  const code = codes.find((c) => typeof c === 'string' && GPU_CODES.includes(c));
  if (code) blocked(`${what}: ${String(code)}: no GPU to draw the launch lab on`);
}

export function screenOf(bin: string, evidence: string, docs: readonly string[], calls: JsonObject[], t: number, planted?: string): Screened {
  const label = `deep-show screen${planted ? ` (planted ${planted})` : ''}`;
  const out = join(evidence, 'window.png');
  const scenario = { ...scenarioOf(evidence, { docs }, calls), window: [...WINDOW], out, t, scale: 1, ...(planted ? { planted } : {}) };
  const r = spawnSync(bin, ['screen'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 2 * 1024 * 1024 * 1024, timeout: 3_000_000, killSignal: 'SIGKILL' });
  if (r.error) throw Error(`${label}: ${r.error.message}`);
  expect(r.status, `${label} exits 0; stdout: ${r.stdout.slice(0, 1500)}; stderr: ${r.stderr.slice(-3000)}`).toBe(0);
  const lines = r.stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${label}: one output line`).toBe(1);
  const answer = obj(JSON.parse(lines[0]!) as JsonValue, `${label}: the answer`);
  blockedOnGpu([answer['code'] ?? null], label);
  if (planted && answer['ok'] === false && answer['code'] === 'bad_input') expect.fail(`NOT PLANTED: ${label} answers bad_input: this build has no planted program named ${planted}`);
  expect(answer['ok'], `${label} draws the window: ${brief(answer, 3000)}`).toBe(true);
  const placeholders = Array.isArray(answer['placeholders']) ? answer['placeholders'].filter(isObject) : [];
  blockedOnGpu(placeholders.map((p) => p['code'] ?? null), `${label}: a panel's placeholder`);
  expect(placeholders, `${label}: every panel draws its picture, none a placeholder`).toEqual([]);
  const window = decodePng(readFileSync(out), `${label}: the window's PNG`);
  expect([window.width, window.height], `${label}: the window is drawn at 960 × 540, scale 1`).toEqual([...WINDOW]);
  const replies = arr(answer['replies'], `${label}: replies`).map((v, i) => obj(v, `${label}: replies[${i}]`));
  expect(replies.length, `${label}: one reply per call`).toBe(calls.length);
  return { window, replies };
}

export function stillOf(evidence: string, reply: JsonObject, what: string): Image {
  const issues = Array.isArray(reply['issues']) ? reply['issues'].filter(isObject) : [];
  blockedOnGpu([reply['code'] ?? null, ...issues.map((i) => i['code'] ?? null)], what);
  expect(reply['outcome'], `${what}: render_back draws the frame: ${brief(reply, 800)}`).toBe('presented');
  const shot = obj(arr(reply['snapshots'], `${what}: snapshots`)[0], `${what}: snapshots[0]`);
  const still = decodePng(getAsset(evidence, str(shot['sha256'], `${what}: the snapshot's sha256`), what), what);
  expect([still.width, still.height], `${what}: the still is drawn at 960 × 540`).toEqual([...WINDOW]);
  return still;
}

export function differingEdges(a: Image, b: Image): Edges | null {
  let lo = [Infinity, Infinity];
  let hi = [-1, -1];
  for (let y = 0; y < a.height; y++) {
    for (let x = 0; x < a.width; x++) {
      const o = (y * a.width + x) * 4;
      if ([0, 1, 2, 3].every((k) => a.rgba[o + k] === b.rgba[o + k])) continue;
      lo = [Math.min(lo[0]!, x), Math.min(lo[1]!, y)];
      hi = [Math.max(hi[0]!, x), Math.max(hi[1]!, y)];
    }
  }
  return hi[0]! < 0 ? null : [lo[0]!, lo[1]!, hi[0]!, hi[1]!];
}

const edgesText = (e: Edges): string => `x ${e[0]} to ${e[2]}, y ${e[1]} to ${e[3]}`;

export interface Pair { withChart: Image; withoutChart: Image }
export function pointPlacementFailures(t: string, window: Pair, back: Pair, panelOrigin: [number, number]): string[] {
  const drawn = differingEdges(back.withChart, back.withoutChart);
  if (!drawn) return [`at ${t} render_back draws no chart point: its still of the lab with the chart equals its still of the lab without it, so the window has no point to match`];
  const shown = differingEdges(window.withChart, window.withoutChart);
  if (!shown) return [`at ${t} the window draws no chart point: the window of the lab with the chart equals the window of the lab without it, where render_back draws the point at ${edgesText(drawn)}`];
  const inPanel: Edges = [shown[0] - panelOrigin[0], shown[1] - panelOrigin[1], shown[2] - panelOrigin[0], shown[3] - panelOrigin[1]];
  const off = Math.max(...inPanel.map((v, i) => Math.abs(v - drawn[i]!)));
  return off > 1 ? [`at ${t} the window draws the chart's point at ${edgesText(inPanel)} in its panel, and render_back at ${edgesText(drawn)}: ${off} px apart, more than 1 px`] : [];
}

export function failuresOrThrown(run: () => string[]): string[] {
  try {
    return run();
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    if (/^(BLOCKED|INCONCLUSIVE|NOT PLANTED):/.test(message)) throw e;
    return [message];
  }
}
