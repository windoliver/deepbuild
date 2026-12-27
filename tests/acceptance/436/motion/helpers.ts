import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import { afterAll, expect } from 'vitest';
import { brief, isObject, run, sha256, type JsonObject, type JsonValue } from '../../1938/helpers.ts';
import { obj } from '../../434/export/helpers.ts';

export const AC = {
  9: 'AC9 #436.8637c528',
  14: 'AC14 #436.f092a58c',
} as const;
export const TIMEOUT = 3_600_000;
export const PRIVATE_RUNNER = process.env['DEEP_PRIVATE_RUNNER'] ?? join(homedir(), '.deepbuild', 'private-runner');
export const SAMPLE_TOOL = 'gltf-sample@5.3.0';
const homeless = (text: string): string => text.split(homedir()).join('~');
export type Planted = 'sequence_drops_odd_frames';

export const DOC = '01JB0436D00000000000000001';
const YOU = { pid: 3002, start: 3_000 };
const PROCESSES: JsonObject[] = [
  { pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 },
];
export const MADE_HERE: JsonObject = { id: 'CC0-1.0', terms: 'https://creativecommons.org/publicdomain/zero/1.0/legalcode', shareable: true, credit: 'Made by this suite' };

export function scenario(evidence: string, document: JsonObject, calls: JsonObject[], planted?: Planted): JsonObject {
  return {
    evidence, sessions: {}, processes: PROCESSES, panels: { main: { rect: [0, 0, 1920, 1080] } }, docs: { [DOC]: { panel: 'main' } }, ...(planted ? { planted } : {}),
    calls: [{ call: 'deep show', peer: YOU, doc: DOC, document, include: ['issues'] }, ...calls],
  };
}
export const exportCall = (out: string, gltf: JsonObject, t = 0): JsonObject => ({ call: 'export', doc: DOC, out, video: { codec: 'gltf' }, range: { still: { t } }, gltf: { keep: { ids: 'extras' }, ...gltf } });

export function exportedReplies(bin: string, evidence: string, document: JsonObject, calls: JsonObject[], planted?: Planted): JsonObject[] {
  const replies = run(bin, scenario(evidence, document, calls, planted));
  expect(replies[0]!['outcome'], `${String(document['id'])} is presented for its export: ${brief(replies[0])}`).toBe('presented');
  return replies.slice(1);
}

export function profileOutput(reply: JsonObject, output: string, profile: string, path: string): Buffer {
  expect(reply['outcome'], `the export through ${profile} is exported: ${brief(reply, 3000)}`).toBe('exported');
  const receipt = obj(reply['receipt'], 'the receipt');
  const row = obj(obj(receipt['outputs'], 'receipt.outputs')[output], `receipt.outputs.${output}`);
  expect(row['profile'], `receipt.outputs.${output} names its profile`).toBe(profile);
  expect(existsSync(path), `the export wrote ${output}'s file`).toBe(true);
  const bytes = readFileSync(path);
  expect(row['file'], `receipt.outputs.${output}.file is the written file's SHA-256`).toBe(sha256(bytes));
  return bytes;
}

export function putInStore(store: string, bytes: Uint8Array): string {
  const sha = sha256(bytes);
  mkdirSync(join(store, sha.slice(0, 2)), { recursive: true });
  writeFileSync(join(store, sha.slice(0, 2), sha.slice(2)), bytes);
  return sha;
}

export type V3 = [number, number, number];
export interface ImportedObject { name: string; points: V3[] }
export interface ImportedSample { t: number; objects: ImportedObject[] }

let runner: Promise<{ url: string; held: string[] }> | undefined;
function startPrivateRunner(): Promise<{ url: string; held: string[] }> {
  runner ??= (async () => {
    if (!existsSync(join(PRIVATE_RUNNER, 'serve.mjs'))) expect.fail(`BLOCKED: no private runner at ${homeless(PRIVATE_RUNNER)} (serve.mjs is missing); this is not a pass`);
    const env: NodeJS.ProcessEnv = {};
    for (const [key, value] of Object.entries(process.env)) if (!/^(GIT_|PORT$)/.test(key)) env[key] = value;
    const child = spawn(process.execPath, [join(PRIVATE_RUNNER, 'serve.mjs')], { cwd: PRIVATE_RUNNER, env, stdio: ['ignore', 'pipe', 'pipe'] });
    if (child.pid) started.push(child.pid);
    child.stderr.resume();
    const line = await new Promise<string>((resolve) => {
      let text = '';
      child.stdout.setEncoding('utf8').on('data', (d: string) => { text += d; if (text.includes('\n')) resolve(text.split('\n')[0]!); });
      child.on('exit', () => resolve(text));
    });
    const url = /^listening (http:\/\/127\.0\.0\.1:\d+)\s*$/.exec(line)?.[1];
    if (!url) expect.fail(`BLOCKED: the private runner didn't start: it printed ${JSON.stringify(line)}; this is not a pass`);
    const report = (await (await fetch(`${url}/report`)).json()) as { capabilities?: unknown[] };
    return { url, held: (report.capabilities ?? []).map(String) };
  })();
  return runner;
}
const started: number[] = [];
afterAll(() => { for (const pid of started.splice(0)) try { process.kill(pid, 'SIGTERM'); } catch { } });

export async function importedSamples(file: string, times: number[], rate: number): Promise<ImportedSample[]> {
  const { url, held } = await startPrivateRunner();
  if (!held.includes(SAMPLE_TOOL)) expect.fail(`BLOCKED: the private runner at ${homeless(PRIVATE_RUNNER)} doesn't hold ${SAMPLE_TOOL}, Blender's headless import of a .glb sampled at times (its report lists ${held.join(', ') || 'nothing'}); this is not a pass`);
  const r = await fetch(`${url}/gltf-sample`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ params: { times, rate }, inputs: { glb: readFileSync(file).toString('base64') } }),
  });
  const answer = (await r.json()) as { outputs?: { samples?: string }; error?: unknown };
  expect(r.status === 200 && typeof answer.outputs?.samples === 'string', `${SAMPLE_TOOL} imports ${basename(file)} headless and answers its samples: ${brief(answer as JsonValue, 2000)}`).toBe(true);
  const read = JSON.parse(Buffer.from(answer.outputs!.samples!, 'base64').toString('utf8')) as { samples: { t: number; objects: { name: string; points: number[][] }[] }[] };
  return read.samples.map((s) => ({ t: s.t, objects: s.objects.map((o) => ({ name: o.name, points: o.points.map((p) => [p[0]!, p[1]!, p[2]!] as V3) })) }));
}

export const distance = (a: readonly number[], b: readonly number[]): number => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);

export function nearestErrors(found: V3[], wanted: V3[]): { worst: number; claimed: number } {
  let worst = 0;
  const claimed = new Set<number>();
  for (const p of found) {
    let best = Infinity;
    let at = -1;
    wanted.forEach((q, i) => { const d = distance(p, q); if (d < best) { best = d; at = i; } });
    worst = Math.max(worst, best);
    claimed.add(at);
  }
  return { worst, claimed: claimed.size };
}

export function issuesText(reply: JsonObject): string {
  const issues: JsonValue = Array.isArray(reply['issues']) ? reply['issues'] : [];
  return JSON.stringify(issues);
}

export { isObject, sha256, type JsonObject, type JsonValue };
