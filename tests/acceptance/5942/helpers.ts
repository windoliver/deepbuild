import { spawn } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { CLI, KIND, NODE, UNWRAP, namesNumber, runJob, show, unwrapParams, writeInput, type JobRun, type Line, type Unwrapped, type World } from '../1911-redraft-4615/helpers.ts';
import type { Layout } from './fixtures.ts';

export { CHECK, brief, readUnwrapped, stored, withWorld, type JobRun, type Unwrapped, type World } from '../1911-redraft-4615/helpers.ts';
export * from './fixtures.ts';

export const XATLAS = 'xatlas@1.1.0';
const HERE = fileURLToPath(new URL('./', import.meta.url));
const REDRAFT = fileURLToPath(new URL('../1911-redraft-4615/', import.meta.url));

export const AC = {
  1: 'AC1 #5942.9d0aaabf `xatlas@1.1.0` on a crate with a uv0 seam across each side passes `unwrap.charts` with six charts at 1,024 px. The merge base\'s check fails it, naming two charts 0.00 px apart.',
  2: 'AC2 #5942.91ca9379 A planted output that lays two charts edge to edge where the faces don\'t meet on the mesh still fails the padding rule, naming both.',
  3: 'AC3 #5942.0ca7e2ed A planted output that lays two faces that do meet on the mesh edge to edge with their uv1 1 px apart along that edge still fails the padding rule, naming both.',
} as const;

export const params = (): Line => unwrapParams(323.9, 1024, 4);

export async function unwrapRun(w: World, tool: string, name: string, glb: Buffer): Promise<JobRun> {
  return runJob(w, tool, params(), writeInput(w, name, glb));
}

function childEnv(w: World): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) if (!/^(DEEP_|XDG_|CLAUDE|CODEX|ANTHROPIC_|OPENAI_|GH_|GITHUB_|AI_AGENT|GIT_)/.test(key) && key !== 'NODE_OPTIONS' && key !== 'NODE_EXTRA_CA_CERTS') env[key] = value;
  return { ...env, HOME: w.home, XDG_CONFIG_HOME: join(w.home, '.config'), PATH: `${dirname(NODE)}:${process.env.PATH ?? '/usr/bin:/bin'}`, LC_ALL: 'C', DEEP_HUB_TEST_CONFIRM: w.confirm };
}
function install(w: World, folder: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(NODE, [CLI, 'install', folder], { cwd: w.project, env: childEnv(w), stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.setEncoding('utf8').on('data', (d: string) => (out += d));
    child.stderr.setEncoding('utf8').on('data', (d: string) => (out += d));
    const timer = setTimeout(() => child.kill('SIGKILL'), 300_000); // deadline: turns a hung deep install into a failure
    child.on('error', (error) => { clearTimeout(timer); reject(error); });
    child.on('close', (code) => { clearTimeout(timer); if (code === 0) resolve(out); else reject(Error(`deep install ${folder} exits ${code}: ${out.slice(-1500)}`)); });
  });
}

async function xatlasDescriptor(): Promise<Line> {
  const tools: Line[] = [];
  const deep = new Proxy({}, {
    get: (_target, name) => {
      if (name === 'then') return undefined;
      if (name === 'registerJobTool') return async (kind: unknown, descriptor: unknown) => { if (kind === KIND) tools.push(JSON.parse(JSON.stringify(descriptor ?? {})) as Line); };
      return async () => undefined;
    },
  });
  const plugin = await import(pathToFileURL(join(UNWRAP, 'index.ts')).href) as { default: (deep: unknown) => Promise<void> };
  await plugin.default(deep);
  const found = tools.find((t) => t.tool === XATLAS);
  if (typeof found?.run?.dir !== 'string' || typeof found.run.entry !== 'string') throw Error(`packages/jobs/unwrap registers no ${XATLAS} that runs as its own files: ${show(tools)}`);
  return found;
}

const { packageDigest } = await import(new URL('../../../packages/extension-host/src/index.ts', import.meta.url).href) as typeof import('../../../packages/extension-host/src/index.ts');
export async function plantLayout(w: World, name: string, layout: Layout): Promise<string> {
  const right = await xatlasDescriptor();
  const tool = `${name}@1.0.0`;
  const dir = join(w.tmp, `planted-${name}`);
  const folder = join(dir, String(right.run.dir));
  mkdirSync(dir, { recursive: true });
  cpSync(join(UNWRAP, String(right.run.dir)), folder, { recursive: true });
  writeFileSync(join(folder, 'deep-5942-plant.mjs'), readFileSync(join(HERE, 'plant', 'plant.mjs.fixture')));
  writeFileSync(join(folder, 'deep-5942-plan.json'), `${JSON.stringify({ entry: right.run.entry, ...layout })}\n`);
  writeFileSync(join(dir, 'index.ts'), readFileSync(join(REDRAFT, 'plant', 'index.ts.fixture')));
  writeFileSync(join(dir, 'probe.json'), `${JSON.stringify({ kind: KIND, descriptor: { ...right, tool, run: { ...right.run, entry: 'deep-5942-plant.mjs' } } }, null, 2)}\n`);
  const manifest: Line = { id: `test/${name}`, version: '1.0.0', digest: 'd1:0', job_tools: [{ kind: KIND, tool }], requires: { preview: ['deep.registerJobTool'] } };
  writeFileSync(join(dir, 'deepbuild.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  manifest.digest = packageDigest(dir);
  writeFileSync(join(dir, 'deepbuild.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  await install(w, dir);
  return tool;
}

export function paddingFindings(reason: string): string[] {
  return reason.split('; ').filter((finding) => /padding/i.test(finding));
}
export function namesBoth(finding: string, a: number, b: number): boolean {
  return namesNumber(finding, a) && namesNumber(finding, b) && /chart/i.test(finding);
}

export interface UvCharts { charts: number[][]; seamGroups: number; extentPx: { min: number; max: number } }
export function uvCharts(u: Unwrapped, resolution: number): UvCharts {
  const parent = u.faces.map((_, k) => k);
  const find = (k: number): number => (parent[k] === k ? k : (parent[k] = find(parent[k]!)));
  const edges = new Map<string, number>();
  const copies = new Map<string, Set<string>>();
  let [min, max] = [Infinity, -Infinity];
  u.faces.forEach((f, k) => {
    const a = u.prims[f.itemIndex]![f.prim]!.attributes;
    const end = (v: number): string => `${a.POSITION!.element(v).toString('hex')}/${a.TEXCOORD_1!.element(v).toString('hex')}`;
    for (const v of f.corners) {
      const key = `${f.itemIndex}/${f.prim}/${end(v)}`;
      copies.set(key, (copies.get(key) ?? new Set()).add(a.TEXCOORD_0 ? a.TEXCOORD_0.element(v).toString('hex') : ''));
      for (const x of a.TEXCOORD_1!.numbers(v)) { min = Math.min(min, x * resolution); max = Math.max(max, x * resolution); }
    }
    f.corners.forEach((v, c) => {
      const key = `${f.itemIndex}/${f.prim}/${[end(v), end(f.corners[(c + 1) % 3]!)].sort().join(' ')}`;
      const other = edges.get(key);
      if (other === undefined) edges.set(key, k); else parent[find(k)] = find(other);
    });
  });
  const groups = new Map<number, number[]>();
  u.faces.forEach((_, k) => groups.set(find(k), [...(groups.get(find(k)) ?? []), k]));
  return { charts: [...groups.values()], seamGroups: [...copies.values()].filter((s) => s.size > 1).length, extentPx: { min, max } };
}

export const PROOF_DIR = join(tmpdir(), 'deep-5942-proof');
export function proof(name: string, value: unknown): void {
  mkdirSync(PROOF_DIR, { recursive: true });
  writeFileSync(join(PROOF_DIR, name), `${JSON.stringify(value, null, 2)}\n`);
}
