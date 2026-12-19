import { execFileSync, spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect } from 'vitest';
import {
  DOC, SESSION, arr, binOf, isObject, markBox, obj, presented, runShow, scenario, sceneDoc, show, showCall,
  type JsonObject, type JsonValue,
} from '../213/helpers.ts';

export { TIMEOUT, inconclusive, show, useBuilds, useTemp } from '../213/helpers.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const DRAWER_SOURCE = join(HERE, '..', '4630-redraft', 'neighbour.m');
export const DRAWER = 'gpu-neighbour';
export const GPU_OTHERS_LINE = 0.05;
const REFERENCE_MODELS = ['Mac15,7', 'Mac15,12', 'Mac17,10', 'Mac18,1'];

export function referenceMacModel(): string | null {
  if (process.platform !== 'darwin') return null;
  try {
    const model = execFileSync('sysctl', ['-n', 'hw.model'], { encoding: 'utf8' }).trim();
    return REFERENCE_MODELS.includes(model) ? model : null;
  } catch {
    return null;
  }
}

export function useDrawer(): () => string {
  const state = { dir: '', error: 'not built off a Mac' };
  beforeAll(() => {
    if (process.platform !== 'darwin') return;
    state.dir = mkdtempSync(join(tmpdir(), 'deep-5876-drawer-'));
    const built = spawnSync('clang', ['-fobjc-arc', '-O2', '-framework', 'Foundation', '-framework', 'Metal', DRAWER_SOURCE, '-o', join(state.dir, DRAWER)], { encoding: 'utf8' });
    state.error = built.status === 0 ? '' : `clang could not build ${DRAWER_SOURCE}: ${built.error?.message ?? built.stderr.slice(-2000)}`;
  });
  afterAll(() => { if (state.dir) rmSync(state.dir, { recursive: true, force: true }); });
  return () => { expect(state.error, 'the Metal drawer builds').toBe(''); return join(state.dir, DRAWER); };
}

export async function startDrawingAllTheTime(drawer: string): Promise<ChildProcess> {
  const child = spawn(drawer, ['1', '900'], { stdio: ['ignore', 'pipe', 'pipe'] });
  let stderr = '';
  child.stderr!.on('data', (d: Buffer) => { stderr += String(d); });
  const drawing = await new Promise<boolean>((resolve) => {
    const timer = setTimeout(() => resolve(false), 60_000);
    createInterface({ input: child.stdout! }).once('line', (line) => { clearTimeout(timer); resolve(line === 'drawing'); });
    child.once('exit', () => { clearTimeout(timer); resolve(false); });
  });
  if (!drawing) {
    child.kill('SIGTERM');
    expect.fail(`the drawer never drew: ${stderr.slice(-1500)}`);
  }
  return child;
}

export async function stopDrawer(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const exited = new Promise((resolve) => child.once('exit', resolve));
  child.kill('SIGTERM');
  await exited;
}

interface Client { pid: number; command: string; ns: number }
export interface GpuSample { at: number; clients: Map<string, Client> }

export function gpuClients(): GpuSample {
  const stdout = execFileSync('ioreg', ['-r', '-l', '-d', '2', '-w', '0', '-c', 'IOAccelerator'], { encoding: 'utf8', maxBuffer: 1 << 26, env: { ...process.env, LC_ALL: 'C' } });
  const clients = new Map<string, Client>();
  let id = '';
  let entry: Client = { pid: 0, command: '', ns: 0 };
  for (const line of stdout.split('\n')) {
    const object = /\+-o .*<class [^,]+, id (0x[0-9a-f]+)/.exec(line);
    if (object) { id = object[1]!; entry = { pid: 0, command: '', ns: 0 }; }
    const creator = /"IOUserClientCreator" = "pid (\d+), ([^"]*)"/.exec(line);
    if (creator && id) { entry.pid = Number(creator[1]); entry.command = creator[2]!; clients.set(id, entry); }
    const usage = /"AppUsage" = \((.*)\)/.exec(line);
    if (usage && id) entry.ns = [...usage[1]!.matchAll(/"accumulatedGPUTime"=(\d+)/g)].reduce((sum, m) => sum + Number(m[1]), 0);
  }
  return { at: performance.now(), clients };
}

export interface OutsideUse { total: number; byCommand: { command: string; share: number }[] }

export function outsideUseBetween(a: GpuSample, b: GpuSample): OutsideUse {
  const seconds = (b.at - a.at) / 1000;
  const byCommand = new Map<string, number>();
  for (const [id, client] of b.clients) {
    if (client.command.startsWith('deep-')) continue;
    const share = (client.ns - (a.clients.get(id)?.ns ?? 0)) / 1e9 / seconds;
    byCommand.set(client.command, (byCommand.get(client.command) ?? 0) + share);
  }
  const ranked = [...byCommand].sort((x, y) => y[1] - x[1]).map(([command, share]) => ({ command, share: Number(share.toFixed(3)) }));
  return { total: Number(ranked.reduce((s, r) => s + r.share, 0).toFixed(3)), byCommand: ranked };
}

export const frameCostCall = (doc: string): JsonObject => ({ call: 'deep_query', session: SESSION, doc, what: 'frame_cost', of: { t: 0 }, window: 120 });

export function readFrameCost(evidence: string, n: number, what: string): JsonObject {
  const D = DOC(5876_000 + n);
  const document = sceneDoc(evidence, { title: 'Frame cost boxes', span: '4s', logic: {}, items: { floor: markBox([20, 0.2, 20], [0, -0.1, 0]), box: markBox([2, 2, 2], [5, 1, 0]) } });
  const [shown, read] = runShow(binOf('show'), scenario(evidence, [D], [showCall(D, document), frameCostCall(D)]), what);
  presented(shown, what);
  expect(read?.['code'], `${what}: deep_query's frame_cost read is answered, not refused: ${show(read)}`).toBeUndefined();
  return read!;
}

function stringsIn(v: JsonValue | undefined): string[] {
  if (typeof v === 'string') return [v];
  if (Array.isArray(v)) return v.flatMap(stringsIn);
  if (isObject(v)) return Object.values(v).flatMap(stringsIn);
  return [];
}

function numbersIn(v: JsonValue | undefined, path: string): string[] {
  if (typeof v === 'number') return [`${path} = ${v}`];
  if (Array.isArray(v)) return v.flatMap((x, i) => numbersIn(x, `${path}[${i}]`));
  if (isObject(v)) return Object.entries(v).flatMap(([k, x]) => numbersIn(x, `${path}.${k}`));
  return [];
}

export const readsInconclusive = (read: JsonObject): boolean => stringsIn(read).includes('INCONCLUSIVE');

export const namesCommand = (read: JsonObject, command: string): boolean => stringsIn(read).some((s) => s.includes(command));

export const timesCarried = (read: JsonObject): string[] => ['frame', 'rows', 'against'].flatMap((k) => numbersIn(read[k], k));

export function measuredFrame(read: JsonObject, what: string): { cpu: string[]; gpu: string[] } {
  const frame = obj(read['frame'], `${what}: frame`);
  const cpu = numbersIn(frame['cpu_ms'], 'frame.cpu_ms');
  const gpu = numbersIn(frame['gpu_ms'], 'frame.gpu_ms');
  arr(read['rows'], `${what}: rows`);
  return { cpu, gpu };
}
