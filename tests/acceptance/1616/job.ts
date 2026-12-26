import { beforeAll, expect } from 'vitest';
import { CODES, input, numbersIn, stored, withWorld, type Json, type World } from '../936-redraft-b/helpers.ts';
import { unpackGlb } from '../936-redraft-b/gltf.ts';
import { ASSET, RECIPE, WHEELS, carGlb, type Twist } from './car.ts';
import { drawnParts, type DrawnPart } from './measure.ts';

export const TIMEOUT = 3_600_000;
const KIND = 'asset.game';
const TOOL = 'asset-vehicle@1.0.0';
export const TYPED_RADIUS_PLANT = 'game-types-wheel-radius';
export const AC = {
  1: 'AC1 #1616.f305ed46',
  2: 'AC2 #1616.bfc2e392',
  3: 'AC3 #1616.a52466e6',
  4: 'AC4 #1616.7fbc99fd',
  5: 'AC5 #1616.47322c9b',
  6: 'AC6 #1616.70d236e4',
} as const;

const VEHICLE_CODES = [...CODES, 'vehicle.parts', 'wheel.pivot', 'wheel.physics', 'vehicle.sag', 'vehicle.symmetry'];
const FINDING_STARTS = new RegExp(`(?<=^|\\n|; |: )(${VEHICLE_CODES.map((c) => c.replaceAll('.', '\\.')).join('|')})\\b(?![._])`, 'g');

export interface Run { status: string; reason: string; reply: string; delivered?: { asset: Buffer; set: Json } }

async function deepJob(w: World, args: Json): Promise<Json> {
  for (;;) {
    const reply = await w.mcp.request('tools/call', { name: 'deep_job', arguments: args });
    const result = (reply.result ?? {}) as Json;
    const value = (result.structuredContent ?? (result.content ? JSON.parse(result.content[0].text) : reply.error)) as Json;
    if (value.code !== 'unavailable' || !String(value.remediation).includes('did not answer in time')) return value;
  }
}

async function runCar(w: World, twist: Twist): Promise<Run> {
  const value = await deepJob(w, { op: 'run', kind: KIND, tool: TOOL, params: JSON.stringify(RECIPE), inputs: [input(w, 'mesh', carGlb(twist))] });
  const output = (name: string): Buffer => stored(w, value.outputs[name].sha256);
  return {
    status: String(value.status ?? value.code), reason: String(value.reason ?? ''), reply: JSON.stringify(value).slice(0, 4000),
    ...(value.status === 'done' && { delivered: { asset: output('asset'), set: JSON.parse(output('set').toString('utf8')) as Json } }),
  };
}

export function useRuns<Name extends string>(cars: Record<Name, Twist>, plant?: string): (name: Name) => Run {
  const runs = new Map<string, Run>();
  let stopped: unknown;
  beforeAll(async () => {
    await withWorld(async (w) => {
      const listed = await deepJob(w, { op: 'list' });
      const tools = (((listed.kinds ?? []) as Json[]).find((k) => k.kind === KIND)?.tools ?? []) as Json[];
      if (!tools.some((t) => t.tool === TOOL)) throw Error(`deep_job {op: list} lists no ${TOOL} for ${KIND}, only ${tools.map((t) => t.tool).join(', ')}`);
      for (const [name, twist] of Object.entries<Twist>(cars)) runs.set(name, await runCar(w, twist));
    }, plant).catch((error: unknown) => { stopped = error; });
  }, TIMEOUT);
  return (name) => {
    const run = runs.get(name);
    if (!run) throw stopped;
    return run;
  };
}

export function deliveredCar(run: Run): { asset: Buffer; set: Json; vehicle: Json; parts: Map<string, DrawnPart>; wheels: [string, DrawnPart][] } {
  expect(run.status, run.reply).toBe('done');
  const { asset, set } = run.delivered!;
  const parts = drawnParts(unpackGlb(asset), `${ASSET}_LOD0`);
  const wheels = WHEELS.map((name): [string, DrawnPart] => {
    const wheel = parts.get(name);
    expect(wheel?.triangles.length, `LOD 0 draws ${name}; its parts are ${[...parts.keys()].join(', ')}`).toBeGreaterThan(0);
    return [name, wheel!];
  });
  return { asset, set, vehicle: set.vehicle as Json, parts, wheels };
}

export function findingOf(run: Run, code: string): string {
  expect(['failed', 'refused'], run.reply).toContain(run.status);
  const starts = [...run.reason.matchAll(FINDING_STARTS)];
  const found = starts.flatMap((m, k) => (m[1] === code ? [run.reason.slice(m.index, starts[k + 1]?.index)] : []));
  expect(found, `the reason holds a ${code} finding: ${run.reason}`).not.toEqual([]);
  return found.join('\n');
}
export const names = (finding: string, metres: number, within: number): boolean => numbersIn(finding).some((n) => Math.abs(Math.abs(n) - metres) <= within);
