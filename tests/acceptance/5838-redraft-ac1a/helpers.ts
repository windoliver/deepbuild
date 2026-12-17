import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { expect } from 'vitest';
import { REPO, SPEED, Script, arr, blocked, brief, decodePng, getAsset, inSeconds, isObject, labDoc, obj, scenarioOf, secs, str, type Image, type JsonObject, type JsonValue } from '../164/helpers.ts';

export * from '../164/helpers.ts';

export const CRITERION = '#5838.fb2866b3';
export const SESSION_ITEMS = 'window_draws_session_items';
export const SIZE: [number, number] = [960, 540];
export const PANEL_ORIGIN: [number, number] = [0, 0];
export const AT = secs(7.45);
export type Edges = [number, number, number, number];

export class Unreached extends Error {}

const NO_GPU = ['unsupported_platform', 'gpu_unavailable'];

export const labWith = (chart: boolean): JsonObject => labDoc({ title: 'The launch lab', from: true, readout: 'computed', chart, replay: true, panel: true });

export function firedLab(s: Script, doc: string, document: JsonObject): number {
  const shown = s.present(doc, document);
  s.enter('p1', 'speed', SPEED, secs(0.3));
  s.enter('p1', 'angle', 45, secs(0.5));
  s.enter('p1', 'fire', true, secs(2));
  return shown;
}

export interface Shot { window: Image; replies: JsonObject[] }
export function screenOf(bin: string, evidence: string, out: string, doc: string, calls: JsonObject[], what: string, planted?: string): Shot | string {
  const label = `deep-show screen of ${what}${planted ? ` (planted ${planted})` : ''}`;
  const scenario = { ...scenarioOf(evidence, { docs: [doc], size: SIZE }, calls), window: [...SIZE], out, t: AT, scale: 1, ...(planted ? { planted } : {}) };
  const r = spawnSync(bin, ['screen'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 2 * 1024 * 1024 * 1024, timeout: 3_000_000, killSignal: 'SIGKILL' });
  if (r.error && (r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT') return `${label} does not finish within 3,000 s`;
  if (r.error) throw Error(`${label}: ${r.error.message}`);
  const stdout = String(r.stdout ?? '');
  const lines = stdout.split('\n').filter((l) => l !== '');
  let answer: JsonValue = null;
  try { answer = lines.length === 1 ? (JSON.parse(lines[0]!) as JsonValue) : null; } catch { answer = null; }
  if (isObject(answer)) {
    const code = answer['code'];
    if (code === 'bad_input') throw new Unreached(`${label} answers bad_input, so the scenario${planted ? ' and its planted program' : ''} never reach the window: ${brief(answer, 600)}`);
    if (typeof code === 'string' && NO_GPU.includes(code)) blocked(`${label} answers ${code}: the window is drawn on macOS's GPU only`);
    const placeholders = Array.isArray(answer['placeholders']) ? answer['placeholders'].filter(isObject) : [];
    const gpu = placeholders.find((p) => typeof p['code'] === 'string' && NO_GPU.includes(p['code']));
    if (gpu) blocked(`${label} draws its 3D panel as a ${String(gpu['code'])} placeholder: no GPU to draw the lab on`);
    if (r.status === 0 && answer['ok'] === true && placeholders.length) return `${label} draws its 3D panel as a placeholder: ${brief(placeholders, 600)}`;
  }
  if (r.status !== 0 || !isObject(answer) || answer['ok'] !== true) {
    return `${label} draws no window (exit ${String(r.status)}, ${r.signal ?? 'no signal'}): ${stdout.slice(0, 1500)}; stderr: ${String(r.stderr ?? '').slice(-1500)}`;
  }
  if (!existsSync(out)) return `${label} answers ok and writes no PNG at its out path`;
  const replies = arr(answer['replies'], `${label}: replies`).map((v, i) => obj(v, `${label}: replies[${i}]`));
  expect(replies.length, `${label}: one reply per call`).toBe(calls.length);
  return { window: decodePng(new Uint8Array(readFileSync(out)), `${label}: its PNG`), replies };
}

export function stillOf(evidence: string, reply: JsonObject, what: string): Image {
  if (typeof reply['code'] === 'string' && NO_GPU.includes(reply['code'])) blocked(`${what}: render_back answers ${reply['code']}: no GPU to draw the lab on`);
  expect(reply['outcome'], `${what}: render_back draws the frame: ${brief(reply, 800)}`).toBe('presented');
  const shot = obj(arr(reply['snapshots'], `${what}: snapshots`)[0], `${what}: snapshots[0]`);
  return decodePng(getAsset(evidence, str(shot['sha256'], `${what}: the snapshot's sha256`), what), what);
}

export function differingEdges(a: Image, b: Image): Edges | null {
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (let y = 0; y < a.height; y++) {
    for (let x = 0; x < a.width; x++) {
      const o = (y * a.width + x) * 4;
      if ([0, 1, 2, 3].every((k) => a.rgba[o + k] === b.rgba[o + k])) continue;
      left = Math.min(left, x); top = Math.min(top, y); right = Math.max(right, x + 1); bottom = Math.max(bottom, y + 1);
    }
  }
  return Number.isFinite(left) ? [left, top, right, bottom] : null;
}

const edgesText = (e: Edges): string => `x ${e[0]} to ${e[2]}, y ${e[1]} to ${e[3]}`;
const sizeText = (i: Image): string => `${i.width} × ${i.height}`;

export function windowPointFailures(backPoint: Edges, windows: { lab: Image; bare: Image }, what: string): string[] {
  const wrong = [windows.lab, windows.bare].filter((i) => i.width !== SIZE[0] || i.height !== SIZE[1]);
  if (wrong.length) return [`${what}: the window is drawn at ${wrong.map(sizeText).join(' and ')}, not ${SIZE[0]} × ${SIZE[1]} at scale 1`];
  const drawn = differingEdges(windows.lab, windows.bare);
  if (!drawn) return [`${what}: at ${inSeconds(AT)} the window draws no chart point: the lab's window equals the window of the same lab without its chart pixel for pixel, while render_back draws the point at ${edgesText(backPoint)}`];
  const inPanel: Edges = [drawn[0] - PANEL_ORIGIN[0], drawn[1] - PANEL_ORIGIN[1], drawn[2] - PANEL_ORIGIN[0], drawn[3] - PANEL_ORIGIN[1]];
  const apart = Math.max(...inPanel.map((v, k) => Math.abs(v - backPoint[k]!)));
  if (apart > 1) return [`${what}: at ${inSeconds(AT)} the window draws the chart's point at ${edgesText(inPanel)} in its panel, and render_back at ${edgesText(backPoint)}: ${apart} px apart, more than 1 px`];
  return [];
}
