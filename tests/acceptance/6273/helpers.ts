import { rmSync } from 'node:fs';
import { afterAll } from 'vitest';
import { levelsOf, type Level } from './measure.ts';
import { glbOf, type Shape } from './shapes.ts';
import { baseArchive, entryOf, findingsOf, plugin, runTool, temporaryFolder, withDefaults, type Entry } from './tool.ts';

export const ENGINE = 'packages/jobs/engine';
export const NEW = 'meshoptimizer@1.3.1';
export const OLD = 'meshoptimizer@1.3.0';
export const AC = { 1: 'AC1 #6273.cdcb1f04', 2: 'AC2 #6273.480f3574', 3: 'AC3 #6273.a4483689' } as const;

const made: string[] = [];
afterAll(() => { for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true }); });

export function fromBase(folder: string, dir: string, entry: string): Entry {
  const root = temporaryFolder();
  made.push(root);
  return { root: baseArchive(root, folder), folder, dir, entry };
}

export interface Reduced { findings: string[]; levels: Level[] }
export async function reduce(tool: typeof NEW | typeof OLD, shape: Shape, name: string, ratios: readonly number[]): Promise<Reduced> {
  const engine = await plugin(ENGINE);
  const params = withDefaults(engine.jobs.get('simplify')!.schema.params, { levels: ratios.map((ratio) => ({ ratio })) });
  const inputs = { mesh: glbOf(shape, name) };
  const entry = tool === OLD ? fromBase(ENGINE, 'simplify', 'run.mjs') : entryOf(engine, ENGINE, 'simplify', tool);
  const { outputs, refused } = runTool(entry, params, inputs);
  if (refused !== undefined) throw Error(`simplify on ${tool} refuses the ${name}: ${refused}`);
  return { findings: await findingsOf(engine, 'simplify.shading', tool, params, inputs, outputs), levels: levelsOf(outputs.lods!) };
}

export const NEARER_THAN_TWICE = 1.5;
export const missesItsTarget = (levels: Level[], ratios: readonly number[], triangles: number): string[] =>
  ratios.flatMap((ratio, i) => { const got = levels[i]?.triangles ?? 0; return got > 0 && got <= NEARER_THAN_TWICE * ratio * triangles ? [] : [`${got} triangles for ${ratio} of ${triangles}`]; });
