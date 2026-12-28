import type { Json } from '../936-redraft-b/gltf.ts';
import { fromBase } from '../6273/helpers.ts';
import { entryOf, findingsOf, plugin, runTool, type Answer, type Entry, type Plugin } from '../6273/tool.ts';

export const UNWRAP = 'packages/jobs/unwrap';
export const NEW = 'xatlas@1.1.0';
export const OLD = 'xatlas@1.0.0';
export const AC = { 1: 'AC1 #6274.c1c7b5fd', 2: 'AC2 #6274.f6f383f3', 3: 'AC3 #6274.c6f518ab' } as const;
export type Tool = typeof NEW | typeof OLD;

export class Unwraps {
  readonly found: Plugin;
  private readonly base: Entry;
  private constructor(found: Plugin) { this.found = found; this.base = fromBase(UNWRAP, 'xatlas', 'unwrap.mjs'); }
  static async load(): Promise<Unwraps> { return new Unwraps(await plugin(UNWRAP)); }

  answer(tool: Tool, params: Json, mesh: Buffer): Answer {
    return runTool(tool === OLD ? this.base : entryOf(this.found, UNWRAP, 'unwrap', tool), params, { mesh });
  }

  async judged(tool: Tool, params: Json, mesh: Buffer, against = params): Promise<{ findings: string[]; uv: Buffer; receipt: Json }> {
    const { outputs, refused } = this.answer(tool, params, mesh);
    if (refused !== undefined) throw Error(`unwrap on ${tool} answers: ${refused}`);
    return { findings: await findingsOf(this.found, 'unwrap.charts', tool, against, { mesh }, outputs), uv: outputs.mesh!, receipt: JSON.parse(outputs.receipt!.toString('utf8')) as Json };
  }
}
