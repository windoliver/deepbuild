import { createHash } from 'node:crypto';
import type { Json } from '../936-redraft-b/gltf.ts';
import { entryOf, findingsOf, plugin, runTool, withDefaults, type Entry, type Files, type Plugin } from './tool.ts';

export const GAME = 'packages/jobs/game';
export const ASSET_TOOLS = 'packages/jobs/asset-tools';
const FOLDERS = [ASSET_TOOLS, 'packages/jobs/engine', 'packages/jobs/unwrap', GAME];

export interface Planned { name: string; job?: { kind: string; tool: string; params: string; inputs: Planned[] }; output?: string; sha256?: string }
export interface Step { kind: string; tool: string; params: Json; findings: string[]; outputs: Record<string, Buffer> }
interface Row { input: string; kind: string; tool: string; key: string; sha256: string }

const sha256 = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');

export class Jobs {
  readonly steps = new Map<string, Step>();
  private readonly files = new Map<string, Buffer>();
  private readonly plugins: Map<string, Plugin>;
  private constructor(plugins: Map<string, Plugin>) { this.plugins = plugins; }

  static async load(): Promise<Jobs> {
    return new Jobs(new Map(await Promise.all(FOLDERS.map(async (folder): Promise<[string, Plugin]> => [folder, await plugin(folder)]))));
  }

  registered(folder: string): Plugin { return this.plugins.get(folder)!; }

  private owner(kind: string): { folder: string; found: Plugin; job: Json } {
    const [folder, found] = [...this.plugins].find(([, p]) => p.jobs.has(kind)) ?? [];
    if (!folder || !found) throw Error(`no package registers the job ${kind}`);
    return { folder, found, job: found.jobs.get(kind)! };
  }

  recipeTool(assetClass: string): string {
    const tools = [...this.registered(GAME).tools].filter(([key, t]) => key.startsWith('asset.game ') && t.params.properties.class.enum.includes(assetClass));
    if (tools.length !== 1) throw Error(`${tools.length} tools of asset.game take the class ${assetClass}`);
    return String(tools[0]![1].tool);
  }

  plan(params: Json, mesh: Buffer, tool = this.recipeTool(params.class), from?: Partial<Entry>): Planned[] {
    this.files.set(sha256(mesh), mesh);
    const { folder, found, job } = this.owner('asset.game');
    const ask = { given: { mesh: { sha256: sha256(mesh) } } };
    const { outputs, refused } = runTool({ ...entryOf(found, folder, 'asset.game', tool), ...from }, withDefaults(job.schema.params, params), { mesh, '#plan': Buffer.from(JSON.stringify(ask)) });
    if (!outputs.plan) throw Error(`asset.game on ${tool} plans nothing: ${refused}`);
    return JSON.parse(outputs.plan.toString('utf8')) as Planned[];
  }

  async made(planned: Planned, from: Record<string, Entry> = {}): Promise<{ bytes: Buffer; rows: Row[] }> {
    const { name, job, output } = planned;
    if (!job) return { bytes: this.files.get(planned.sha256!)!, rows: [] };
    const inputs: Files = {};
    const rows: Row[] = [];
    for (const i of job.inputs) {
      const upstream = await this.made(i, from);
      inputs[i.name] = upstream.bytes;
      rows.push(...upstream.rows.map((r) => ({ ...r, input: `${name}/${r.input}` })));
    }
    const key = sha256(Buffer.from(JSON.stringify(job)));
    if (!this.steps.has(key)) this.steps.set(key, await this.run(job.kind, job.tool, JSON.parse(job.params) as Json, inputs, undefined, from[job.kind]));
    const bytes = this.steps.get(key)!.outputs[output!]!;
    return { bytes, rows: [...rows, { input: name, kind: job.kind, tool: job.tool, key, sha256: sha256(bytes) }] };
  }

  async run(kind: string, tool: string, given: Json, files: Files, chain?: Row[], from?: Entry): Promise<Step> {
    const { folder, found, job } = this.owner(kind);
    const params = withDefaults(job.schema.params, given);
    const many = Object.entries(job.schema.inputs as Json).filter(([, i]) => i.many === true).map(([name]) => name);
    const inputs = { ...files, ...Object.fromEntries(many.map((name) => [name, [files[name] ?? []].flat()])) };
    const { outputs, refused } = runTool(from ?? entryOf(found, folder, kind, tool), params, inputs);
    if (refused !== undefined) return { kind, tool, params, findings: [`${kind} on ${tool} refuses: ${refused}`], outputs };
    const findings: string[] = [];
    for (const check of job.output_checks as string[]) findings.push(...await findingsOf(found, check, tool, params, inputs, outputs, chain));
    return { kind, tool, params, findings, outputs };
  }

  async recipe(params: Json, mesh: Buffer): Promise<Step> {
    const tool = this.recipeTool(params.class);
    const files: Record<string, Buffer> = { mesh };
    const rows: Row[] = [];
    for (const planned of this.plan(params, mesh, tool)) {
      const { bytes, rows: own } = await this.made(planned);
      files[planned.name] = bytes;
      rows.push(...own);
    }
    return this.run('asset.game', tool, params, files, rows);
  }
}

export const plannedJobs = (planned: Planned[]): { kind: string; tool: string }[] => planned.flatMap(({ job }) => (job ? [...plannedJobs(job.inputs), { kind: job.kind, tool: job.tool }] : []));
