// Test-side tools for the #195 jobs suite (README: The surface under test): the criteria's IDs, the two jobs run as the
// hub runs a tool, their output checks called as the hub calls them, check/pixel.mjs's judgments, the tiles a
// transitions run writes, the lazy builds of deep-canvas-render and deep-show through #3569's helper, and how a failure
// names a tile, a pair, a mask or an edge.
import { pathToFileURL } from 'node:url';
import { expect } from 'vitest';
import { binary } from '../../3569/helpers.ts';
import { decodePng, type Image } from '../../467/helpers.ts';
import {
  FULL, MASKS, PIXEL_CHECKS, encodeInputs, runTool, toolFor, type Inputs, type JobTool, type JsonObject, type Ran, type RuleSet,
} from './fixtures.ts';

export const AC = { 2: 'AC2 #195.c9dd6e81', 3: 'AC3 #195.7f0820ce', 6: 'AC6 #195.97e2af32', 8: 'AC8 #195.d0a5fda4' } as const;
export const TIMEOUT = 3_600_000;
export type Plant = 'atlas_padding_empty' | 'rules_without_t_junction' | 'four_edges_only' | 'edges_clockwise';

export const show = (v: unknown, n = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);
export const inconclusive = (why: string): never => expect.fail(`INCONCLUSIVE: ${why}; this is not a pass`);

export async function jobTool(kind: string): Promise<JobTool> {
  const t = await toolFor(kind);
  expect(typeof t === 'string' ? t : '', `the asset-tools plug-in registers the kind ${kind} and one tool for it, run by Node from its own folder`).toBe('');
  return t as JobTool;
}

export async function run(kind: string, job: { params: JsonObject; inputs: Inputs }, plant?: Plant): Promise<Ran> {
  const t = await jobTool(kind);
  const r = runTool(t, job.params, job.inputs, plant);
  const what = `the ${kind} tool ${t.tool}${plant ? ` planted ${plant}` : ''}`;
  expect(r.status, `${what} exits 0: ${r.stderr}`).toBe(0);
  expect(r.refused, `${what} isn't refused`).toBeNull();
  return r;
}

export async function checkFailures(kind: string, job: { params: JsonObject; inputs: Inputs }, ran: Ran): Promise<Record<string, string[]>> {
  const t = await jobTool(kind);
  const outputs = Object.fromEntries(Object.entries(ran.outputs).map(([n, b]) => [n, b.toString('base64')]));
  const found: Record<string, string[]> = {};
  for (const name of t.checks) {
    const v = await t.run[name]!({ kind: name, runner: t.tool, inputs: [], depth: 'job', oracle: 'code', contract: null, outputs, job: { params: job.params, inputs: encodeInputs(job.inputs) } });
    if (v?.outcome !== 'passed') found[name] = (v?.failures ?? []).map((f) => String(f.message)).concat((v?.failures ?? []).length ? [] : [show(v)]);
  }
  return found;
}

export interface PixelChecks { coverageHolds: (index: Record<string, number>, rules: RuleSet, pairs: [string, string][]) => string[] }
export async function pixelChecks(): Promise<PixelChecks> {
  let m: Partial<PixelChecks> = {};
  try { m = (await import(pathToFileURL(PIXEL_CHECKS).href)) as Partial<PixelChecks>; } catch (e) { m = {}; expect.fail(`packages/jobs/asset-tools/check/pixel.mjs loads: ${e instanceof Error ? e.message : String(e)}`); }
  expect(typeof m.coverageHolds, 'check/pixel.mjs exports coverageHolds').toBe('function');
  return m as PixelChecks;
}

export interface Row { name: string; pair: [string, string]; mask: number; terrain: string; edges?: string[] }
export function rowsOf(ran: Ran, what: string): Row[] {
  expect(ran.outputs['tiles'], `${what} writes the output tiles`).toBeDefined();
  const rows = JSON.parse(ran.outputs['tiles']!.toString('utf8')) as Row[];
  expect(Array.isArray(rows), `${what}: tiles is a JSON list`).toBe(true);
  return rows;
}
export const expectedNames = (pairs: [string, string][], rules: RuleSet, masks = MASKS[rules]): string[] =>
  pairs.flatMap(([a, b]) => masks.map((m) => `${a}.${b}.${m}`));
export function rowProblems(rows: Row[], rules: RuleSet): string[] {
  return rows.flatMap((r) => {
    const [a, b] = r.pair;
    const out: string[] = [];
    if (r.name !== `${a}.${b}.${r.mask}`) out.push(`${r.name}: its name isn't <a>.<b>.<mask> of pair ${show(r.pair)} and mask ${r.mask}`);
    const terrain = r.mask === FULL[rules] ? b : a;
    if (r.terrain !== terrain) out.push(`${r.name}: terrain ${r.terrain}, not ${terrain}`);
    if (rules === 'edges_6') {
      const edges = [0, 1, 2, 3, 4, 5].map((i) => ((r.mask >> i) & 1 ? b : a));
      if (show(r.edges) !== show(edges)) out.push(`${r.name}: edges ${show(r.edges)}, not ${show(edges)}`);
    }
    return out;
  });
}
export function tileImages(ran: Ran, rows: Row[], what: string): Record<string, Image> {
  const missing = rows.filter((r) => !ran.outputs[`tile.${r.name}`]).map((r) => `tile.${r.name}`);
  expect(missing.slice(0, 10), `${what} writes one PNG tile.<name> per row`).toEqual([]);
  return Object.fromEntries(rows.map((r) => [r.name, decodePng(ran.outputs[`tile.${r.name}`]!)]));
}
export const indexOf = (rows: Row[]): Record<string, number> => Object.fromEntries(rows.map((r, k) => [r.name, k]));

export const namesPair = (text: string, [a, b]: [string, string]): boolean => new RegExp(`(^|[^a-z0-9_])${a}\\.${b}([^a-z0-9_]|$)`).test(text);
export const namesNumber = (text: string, n: number): boolean => new RegExp(`(^|[^0-9])${n}([^0-9]|$)`).test(text);
export const namesWord = (text: string, w: string): boolean => new RegExp(`(^|[^A-Za-z0-9_])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^A-Za-z0-9_]|$)`).test(text);
export const namesEdge = (text: string, i: number): boolean => new RegExp(`edge[^0-9]{0,3}${i}([^0-9]|$)`, 'i').test(text);

export async function built(bin: 'deep-canvas-render' | 'deep-show'): Promise<string> {
  const b = await binary(bin);
  if (typeof b === 'string') expect.fail(b);
  return b.path;
}

export const pixelAt = (im: Image, x: number, y: number): [number, number, number, number] => {
  const o = (y * im.width + x) * 4;
  return [im.rgba[o]!, im.rgba[o + 1]!, im.rgba[o + 2]!, im.rgba[o + 3]!];
};
export const same = (p: readonly number[], q: readonly number[]): boolean => p.every((v, i) => v === q[i]);
