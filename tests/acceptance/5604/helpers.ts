import { join } from 'node:path';
import { expect } from 'vitest';
import {
  STEP, bundleFailures, done, exportOnce, isObject, none, obj, play, present, presented, runShow, scenarioOf, show, trackEntry, webReceiptOf,
  type JsonObject, type JsonValue, type Played, type Probe,
} from '../172/helpers.ts';

export { FULL, TIMEOUT, none, show, useBrowsers, useShow, useTemp } from '../172/helpers.ts';
export type { JsonObject, JsonValue, Probe };

export const DOC_ID = `01JB5604D${'1'.padStart(17, '0')}`;
export const FLAP = 'assemblies/flap/value';
export const STOP = 'assemblies/stop/value';
export const GHOST = 'assemblies/ghost/value';
export const ASSEMBLY_PATHS = [FLAP, STOP] as const;

export const READ_STEP = 153;
export const BEFORE_STEP = 138;
export const TOGGLE_STEP = 144;
export const secondsAt = (k: number): string => `${(k / 60).toFixed(2)} s`;

export const NO_INPUT: JsonObject[] = [];
export const toggled = (): JsonObject[] => [trackEntry(TOGGLE_STEP, 't_flap', true)];

const box = (id: string, pos: [number, number, number], size: [number, number, number], role: string, parent?: string): JsonObject =>
  ({ id, kind: 'mark.box@1', params: { size, paint: { fill: { role } } }, at: { pos }, ...(parent ? { parent } : {}) });

export function flapDoc(): JsonObject {
  const items: JsonObject[] = [
    { id: 'cam', kind: 'camera@1', params: { projection: 'perspective', target: [0, 0.1, 0], orbit: { azimuth: 30, elevation: 25, distance: 2 }, fov: 40 } },
    box('base', [0, -0.02, 0], [0.6, 0.04, 0.4], 'muted'),
    box('leaf', [0, 0.01, 0.15], [0.4, 0.02, 0.3], 'accent', 'flap'),
    box('tab', [0.25, 0.01, -0.1], [0.05, 0.02, 0.1], 'ink', 'stop'),
  ];
  const turn = (range: [number, number]): JsonObject => ({ at: { pos: [0, 0, 0] }, motion: { kind: 'turn', axis: [1, 0, 0], pivot: [0, 0, 0], range }, value: 0 });
  const drive = (target: string): JsonObject => ({ target, expr: '178*max(s, v)', vars: { s: 'controls/s_tour/value', v: 'controls/t_flap/value' } });
  return {
    format: 1, id: DOC_ID, profile: 'figure', title: 'A flap a toggle opens', description: 'A turn assembly driven from a toggle, for the 5604 acceptance tests.',
    size: [640, 360], camera: 'cam', transport: { span: '4s', frame_rate: [60, 1] },
    requires: { modules: { scene3d: '^1', motion: '^1', input: '^1' } },
    items: Object.fromEntries(items.map((i, k) => [String(i['id']), { name: String(i['id']), order: `a${String(k).padStart(4, '0')}`, ...i }])),
    assemblies: { flap: turn([0, 180]), stop: turn([0, 90]) },
    controls: {
      s_tour: { kind: 'slider', class: 'document', label: 'Tour', role: 'slider', range: [0, 1], default: 0, increment: 0.01 },
      t_flap: { kind: 'toggle', class: 'document', label: 'Open the flap', role: 'switch', default: false },
    },
    drivers: { flap_drive: drive(FLAP), stop_drive: drive(STOP) },
  };
}

const evalCall = (k: number, track: JsonObject[], paths: readonly string[]): JsonObject =>
  ({ call: 'eval', doc: DOC_ID, t: k * STEP, track, paths: [...paths] });

export function valuesOf(reply: JsonObject | undefined, what: string): Record<string, JsonValue> {
  const r = obj(reply, what);
  expect(r['outcome'], `${what} is evaluated: ${show(r, 1500)}`).toBe('evaluated');
  expect(isObject(r['values']), `${what}: eval answers its paths as values: ${show(r['values'] ?? null, 600)}`).toBe(true);
  return r['values'] as Record<string, JsonValue>;
}

export function nativeEval(bin: string, evidence: string, track: JsonObject[], steps: readonly number[], paths: readonly string[], what: string): Record<string, JsonValue>[] {
  const document = flapDoc();
  const r = runShow(bin, scenarioOf({ evidence, docs: [DOC_ID], calls: [present(DOC_ID, document), ...steps.map((k) => evalCall(k, track, paths))] }), `${what}: deep-show`);
  presented(r[0], `${what}: the flap figure`);
  return steps.map((k, i) => valuesOf(r[1 + i], `${what}: eval at ${secondsAt(k)}`));
}

export function readingFailures(where: string, values: Record<string, JsonValue>, want: Record<string, number>): string[] {
  const f: string[] = [];
  for (const [path, n] of Object.entries(want)) {
    if (!Object.hasOwn(values, path)) f.push(`${where}: no reading of ${path}`);
    else if (typeof values[path] !== 'number' || values[path] !== n) f.push(`${where}: ${path} reads ${show(values[path] ?? null, 200)}, not ${n}`);
  }
  return f;
}

export interface Seen { step: number; probe: Probe }

export async function webProbes(bin: string, evidence: string, out: string, track: JsonObject[], steps: readonly number[], what: string, keep: (p: Played) => Played): Promise<Seen[]> {
  const reply = exportOnce(bin, evidence, flapDoc(), out, `${what}: the web export`, track.length ? { track } : {});
  const receipt = webReceiptOf(reply, `${what}: the web export`);
  none(bundleFailures(out, receipt, what), `${what}: the bundle holds every file its receipt names, by hash`);
  const p = keep(await play(out));
  await p.tab.mustBeReady(what);
  const seen: Seen[] = [];
  for (const k of steps) seen.push({ step: k, probe: await p.tab.seekStep(k, `${what}, a seek to ${secondsAt(k)}`) });
  await done(p);
  return seen;
}

export function parityFailures(where: string, probe: Probe, native: Record<string, JsonValue>): string[] {
  const f: string[] = [];
  for (const path of ASSEMBLY_PATHS) {
    if (!Object.hasOwn(probe.values, path)) { f.push(`${where}: probe().values holds no ${path}`); continue; }
    const web = probe.values[path];
    if (JSON.stringify(web) !== JSON.stringify(native[path] ?? null)) f.push(`${where}: ${path} is ${show(web ?? null, 200)} in the web player, ${show(native[path] ?? null, 200)} in native eval`);
  }
  return f;
}

export const bundleIn = (dir: string): string => join(dir, 'bundle');
