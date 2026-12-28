import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { cpus, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { expect, onTestFinished, type TestContext } from 'vitest';
import { openAsks } from '../../../packages/asks/src/index.ts';
import { d1Digest } from '../../../packages/contracts/src/index.ts';
import { openExtensionHost, openTrust, packageDigest, type ExtensionHost } from '../../../packages/extension-host/src/index.ts';
import { openRecord } from '../../../packages/record/src/index.ts';
import { openSupervisor } from '../../../packages/supervisor/src/index.ts';
import { budgetsText } from '../../../scripts/budget-tasks.mjs';

export const ID = '#103.84a93fb7';
export const REPO = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
const BENCHMARK = pathToFileURL(join(REPO, 'scripts/benchmark.mjs')).href;

export interface Machine { model: string | null; chip: string | null; memoryBytes: number | null; power: string | null; lowPowerMode: boolean | null; thermalState: string | null; macosBuild: string | null }
export interface Load { start: number; end: number }
export interface Verdict { status: 'PASS' | 'FAIL' | 'INCONCLUSIVE' | 'BLOCKED'; reason?: string }
interface Benchmark {
  fingerprint(): Machine;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Machine; loads: Load[]; idle: Array<number | null> }): Verdict;
  idleMark(): unknown;
  idleSince(mark: unknown): number | null;
  references: Array<{ name: string; model: string; chip: string; memoryBytes: number }>;
}
export const benchmark = async (): Promise<Benchmark> => (await import(BENCHMARK)) as Benchmark;

export const PRICES = 'ext.prices.prices@1';
export const STATUS = 'ext.ci.status@1';
const strict = (properties: Record<string, unknown>) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const SHAPES: Record<string, ReturnType<typeof strict>> = { [PRICES]: strict({ cents: { type: 'integer' } }), [STATUS]: strict({ state: { type: 'string' } }) };
const VALUES: Record<string, unknown> = { [PRICES]: { cents: 12345 }, [STATUS]: { state: 'passed' } };
const PREVIEW = ['deep.provide', 'deep.use', 'deep.read', 'deep.registerAction'];

export function scratch(prefix: string): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), `deep-103-4688-${prefix}-`)));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

export interface Pkg { id: string; version: string; digest: string; folder: string }
function pkg(dir: string, id: string, code: string, rows: Record<string, unknown>): Pkg {
  const folder = join(dir, id.replace('/', '-'));
  mkdirSync(folder);
  writeFileSync(join(folder, 'index.ts'), code);
  const manifest: Record<string, unknown> = { id, version: '1.0.0', digest: '', requires: { preview: PREVIEW }, ...rows };
  writeFileSync(join(folder, 'deepbuild.json'), JSON.stringify(manifest));
  manifest.digest = packageDigest(folder);
  writeFileSync(join(folder, 'deepbuild.json'), JSON.stringify(manifest));
  return { id, version: '1.0.0', digest: packageDigest(folder), folder };
}

export function providers(dir: string): Pkg[] {
  return [PRICES, STATUS].map((iface) => pkg(dir, `bench/${iface.split('.')[1]}`,
    `export default async function (deep: any): Promise<void> { await deep.provide('${iface}', 'reading', ${JSON.stringify(SHAPES[iface])}, async () => (${JSON.stringify(VALUES[iface])})); }\n`,
    { provides: [{ interface: iface, kind: 'reading', minor: 0, schema: SHAPES[iface], digests: { 0: d1Digest(SHAPES[iface] as never) } }] }));
}

export function user(dir: string, n: number): Pkg {
  return pkg(dir, `bench/user${n}`, `const strict = (properties: any) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
export default async function (deep: any): Promise<void> {
  for (const i of ${JSON.stringify([PRICES, STATUS])}) await deep.use(i);
  deep.registerAction('ext.user${n}.reads', { declares: 'read', input: strict({ n: { type: 'integer' } }), output: strict({ read: { type: 'integer' } }) },
    async (input: any) => { let read = 0; for (let i = 0; i < input.n; i++) if ((await deep.read('${PRICES}')).value) read++; return { read }; });
}
`, { actions: [`ext.user${n}.reads`], uses: [PRICES, STATUS].map((iface) => ({ interface: iface, minor: 0, digest: d1Digest(SHAPES[iface] as never), schema: SHAPES[iface] })) });
}

export interface World { host: ExtensionHost; close(): Promise<void> }
export async function world(release: Pkg[]): Promise<World> {
  const at = realpathSync(mkdtempSync(join(tmpdir(), 'd103-')));
  const record = await openRecord({ path: join(at, 'ledger.db'), now: Date.now });
  const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
  const supervisor = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 172_800_000 } } } } as never);
  const trust = await openTrust({ record, now: Date.now });
  const home = join(at, 'h');
  mkdirSync(home);
  const options = { record, supervisor, trust, home, release: release.map(({ id, version, digest }) => ({ id, version, digest })), now: Date.now };
  const host = await openExtensionHost(options as unknown as Parameters<typeof openExtensionHost>[0]);
  let closed = false;
  const close = async (): Promise<void> => {
    if (closed) return;
    closed = true;
    await host.close();
    await supervisor.close();
    await record.close();
    rmSync(at, { recursive: true, force: true });
  };
  onTestFinished(close);
  await host.ready();
  return { host, close };
}

export async function admit(host: ExtensionHost, p: Pkg): Promise<void> {
  const installed = await host.install({ from: p.folder, builtBy: null });
  const checked = await host.check(installed);
  if (!checked.passed) throw Error(`BLOCKED: ${p.id} failed conformance: ${checked.reasons.join('; ')}`);
  const loaded = await host.load(installed);
  if (loaded.status !== 'loaded') throw Error(`BLOCKED: ${p.id} did not load: ${JSON.stringify(loaded)}`);
}

export function recorded(task: string, mode: string): void {
  const budgets = JSON.parse(budgetsText(join(REPO, 'benchmarks/budgets.json'))) as { tasks?: Array<Record<string, unknown>> };
  const entry = (budgets.tasks ?? []).find((t) => t.id === task);
  expect(entry, `FAIL: benchmarks/budgets.json has no task ${task}, so the local preflight's perf lane and the budget window compare nothing with the merge base`).toBeDefined();
  expect(entry!.command, `FAIL: ${task} runs the composition bench's ${mode}`).toEqual(['node', 'benchmarks/composition.mjs', mode]);
  expect(typeof entry!.margin === 'number' && entry!.margin > 0, `FAIL: ${task} is compared with the merge base at a margin: ${JSON.stringify(entry)}`).toBe(true);
}

export function plantLoad(): { planted: number; read(): number } {
  const os = createRequire(import.meta.url)('node:os') as { loadavg: () => number[] };
  const real = os.loadavg;
  const planted = cpus().length + 7.25;
  os.loadavg = () => [planted, planted, planted];
  syncBuiltinESMExports();
  onTestFinished(() => {
    os.loadavg = real;
    syncBuiltinESMExports();
  });
  return { planted, read: () => os.loadavg()[0]! };
}

export function unfit(machine: Machine, references: Benchmark['references']): string | null {
  const why: string[] = [];
  if (!references.some((r) => r.model === machine.model && r.chip === machine.chip && r.memoryBytes === machine.memoryBytes)) {
    why.push(`not a reference Mac: ${machine.model} ${machine.chip} ${machine.memoryBytes} bytes, none of ${references.map((r) => r.name).join(', ')}`);
  }
  if (machine.power !== 'ac') why.push(`power is ${machine.power}, not mains`);
  if (machine.lowPowerMode !== false) why.push(`Low Power Mode is ${machine.lowPowerMode}`);
  if (machine.thermalState !== 'nominal') why.push(`thermal state is ${machine.thermalState}`);
  if (!machine.macosBuild) why.push('the macOS build is missing');
  return why.length ? why.join('; ') : null;
}

export async function fitOrSkip(ctx: TestContext, what: string): Promise<void> {
  const { fingerprint, references } = await benchmark();
  const why = unfit(fingerprint(), references);
  if (why) ctx.skip(`INCONCLUSIVE: ${what} is judged only on a fit reference Mac: ${why}`);
}

export interface Run { reading: number; idle: number | null; load: Load }

export async function judged(ctx: TestContext, what: string, limit: number, unit: string, runs: Run[]): Promise<void> {
  const { fingerprint, judgeLimit, references } = await benchmark();
  const machine = fingerprint();
  const input = { limit, runs: runs.map((r) => r.reading), fingerprint: machine, loads: runs.map((r) => r.load), idle: runs.map((r) => r.idle) };
  const verdict = judgeLimit(input);
  const shown = `${ID} ${what} against ${limit} ${unit} on ${machine.model} macOS ${machine.macosBuild}, ${cpus().length} cores: ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}\n${runs.map((r, k) => `  run ${k + 1}: ${r.reading.toFixed(4)} ${unit}, idle ${r.idle} thousandths of a core, load ${r.load.start} at its start and ${r.load.end} at its end`).join('\n')}`;
  console.log(shown);
  if (verdict.status === 'BLOCKED') throw Error(`BLOCKED ${shown}`);
  const why = unfit(machine, references);
  if (why) ctx.skip(`INCONCLUSIVE: the machine is not a fit reference Mac: ${why}\n${shown}`);
  const short = runs.find((r) => r.idle === null || r.idle < 1000);
  if (short) ctx.skip(`INCONCLUSIVE: a run left under one core idle, or its idle cores weren't read\n${shown}`);
  expect(verdict.status, `FAIL ${shown}`).not.toBe('FAIL');
  expect(verdict.status, `FAIL: judgeLimit read ${verdict.status}, not PASS, on a fit reference Mac with every run leaving a core or more idle, so it judged by something other than idle\n${shown}`).toBe('PASS');
}
