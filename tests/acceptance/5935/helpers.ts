import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, expect } from 'vitest';
import { sha256 } from './glb.ts';

export * from './glb.ts';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const TEXTURED = '#5935.923c3d72';
export const UNTEXTURED = '#5935.8fe51934';

type Line = { [key: string]: any };
type Check = (spec: Line) => Promise<Line>;

export const JOBS = {
  simplify: {
    plugin: 'packages/jobs/engine', tool: 'meshoptimizer@1.3.1', mesh: 'lods',
    params: { levels: [{ ratio: 0.5 }], auto: { growth: 2, min_gain: 0.25, max_error: 0.05 }, error: 0.01, lock_border: false, keep: [], weld: false },
  },
  remesh: { plugin: 'packages/jobs/asset-tools', tool: 'deep-remesh@1.1.0', mesh: 'mesh', params: { mode: 'isotropic', faces: 96, keep: ['uv0'], sharp: 30, max_error: 0.005 } },
  tangents: { plugin: 'packages/jobs/engine', tool: 'mikktspace@1.0.1', mesh: 'mesh', params: { uv: 'uv0' } },
} as const;
export type Kind = keyof typeof JOBS;
export const KINDS = Object.keys(JOBS) as Kind[];

interface Plugin { checks: Map<string, Check>; jobs: Map<string, Line>; tools: Map<string, Line> }
const plugins = new Map<string, Promise<Plugin>>();
function plugin(folder: string): Promise<Plugin> {
  if (!plugins.has(folder)) plugins.set(folder, (async () => {
    const found: Plugin = { checks: new Map(), jobs: new Map(), tools: new Map() };
    const deep = new Proxy({}, {
      get: (_target, name) => {
        if (name === 'then') return undefined;
        if (name === 'registerCheck') return async (check: string, run: Check) => { found.checks.set(check, run); };
        if (name === 'registerJob') return async (kind: string, d: Line) => { found.jobs.set(kind, d); };
        if (name === 'registerJobTool') return async (kind: string, d: Line) => { found.tools.set(`${kind} ${String(d.tool)}`, d); };
        return async () => undefined;
      },
    });
    const loaded = await import(pathToFileURL(join(REPO, folder, 'index.ts')).href) as { default: (deep: unknown) => Promise<void> };
    await loaded.default(deep);
    return found;
  })());
  return plugins.get(folder)!;
}

async function descriptors(kind: Kind): Promise<{ job: Line; tool: Line; checks: Map<string, Check> }> {
  const p = await plugin(JOBS[kind].plugin);
  const job = p.jobs.get(kind);
  const tool = p.tools.get(`${kind} ${JOBS[kind].tool}`);
  if (!job || !tool) throw Error(`${JOBS[kind].plugin} registers no ${kind} job with the tool ${JOBS[kind].tool}`);
  return { job, tool, checks: p.checks };
}

const made: string[] = [];
afterAll(() => { for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true }); });
function tempDir(): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-5935-')));
  made.push(dir);
  return dir;
}

export type Outputs = Record<string, Buffer>;
export async function run(kind: Kind, mesh: Buffer, root = REPO): Promise<Outputs> {
  const { tool, job } = await descriptors(kind);
  const dir = join(root, JOBS[kind].plugin, String(tool.run.dir));
  const ran = spawnSync(process.execPath, [join(dir, String(tool.run.entry))], {
    cwd: dir, input: JSON.stringify({ params: JOBS[kind].params, inputs: { mesh: mesh.toString('base64') } }), encoding: 'utf8', maxBuffer: 1 << 28,
    env: { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: dir },
  });
  expect(ran.status, `${kind} on ${JOBS[kind].tool} from ${dir} exits ${ran.status}: ${ran.stderr.slice(-1500)}`).toBe(0);
  const answer = JSON.parse(ran.stdout) as { outputs?: Record<string, string>; refused?: string };
  expect(answer.refused, `${kind} on ${JOBS[kind].tool} refuses the mesh`).toBeUndefined();
  const outputs = Object.fromEntries(Object.entries(answer.outputs ?? {}).map(([n, b]) => [n, Buffer.from(b, 'base64')]));
  expect(Object.keys(outputs).sort(), `${kind} on ${JOBS[kind].tool} writes each output its job declares`).toEqual(Object.keys(job.outputs).sort());
  return outputs;
}

export interface Verdict { status: 'done' | 'failed'; check: string; reason: string }
export async function judged(kind: Kind, mesh: Buffer, outputs: Outputs): Promise<Verdict> {
  const { job, checks } = await descriptors(kind);
  const params = JOBS[kind].params as Line;
  const encoded = Object.fromEntries(Object.entries(outputs).map(([n, b]) => [n, b.toString('base64')]));
  for (const check of job.output_checks as string[]) {
    const when = job.checks_when?.[check];
    if (when !== undefined && params[when] !== true && (typeof params[when] !== 'object' || params[when] === null || Array.isArray(params[when]))) continue;
    const judge = checks.get(check);
    if (!judge) throw Error(`${JOBS[kind].plugin} lists the output check ${check} for ${kind} and registers no such check`);
    const ran = await judge({ kind: check, runner: JOBS[kind].tool, inputs: [], depth: 'job', oracle: 'code', contract: null, outputs: encoded, job: { params, inputs: { mesh: mesh.toString('base64') } } });
    if (ran.outcome !== 'passed') return { status: 'failed', check, reason: (ran.failures as Line[]).map((f) => String(f.message)).join('; ') };
  }
  return { status: 'done', check: '', reason: '' };
}

let base: string | undefined;
export function mergeBaseCheckout(): string {
  if (base) return base;
  const rev = execFileSync('git', ['merge-base', 'HEAD', 'origin/main'], { cwd: REPO, encoding: 'utf8' }).trim();
  const dir = tempDir();
  const folders = [...new Set(Object.values(JOBS).map((j) => j.plugin))];
  execFileSync('sh', ['-c', 'r="$1"; v="$2"; d="$3"; shift 3; git -C "$r" archive "$v" -- "$@" | tar -xf - -C "$d"', 'sh', REPO, rev, dir, ...folders]);
  base = dir;
  return dir;
}

export const hashes = (outputs: Outputs): Record<string, string> => Object.fromEntries(Object.entries(outputs).map(([n, b]) => [n, sha256(b)]).sort());
