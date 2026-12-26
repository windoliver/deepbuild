import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { Json } from '../936-redraft-b/gltf.ts';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const BASE = 'be0e43ff02caa783400528e5e793cc969ce5746e';

type Check = (spec: Json) => Promise<Json>;
export interface Plugin { checks: Map<string, Check>; jobs: Map<string, Json>; tools: Map<string, Json> }
export interface Entry { root: string; folder: string; dir: string; entry: string }
export type Files = Record<string, Buffer | Buffer[]>;
export interface Answer { outputs: Record<string, Buffer>; refused?: string }

export async function plugin(folder: string): Promise<Plugin> {
  const found: Plugin = { checks: new Map(), jobs: new Map(), tools: new Map() };
  const register: Record<string, (name: string, value: any) => void> = {
    registerCheck: (name, run) => found.checks.set(name, run),
    registerJob: (kind, job) => found.jobs.set(kind, job),
    registerJobTool: (kind, tool) => found.tools.set(`${kind} ${String(tool.tool)}`, tool),
  };
  const deep = new Proxy({}, { get: (_, name) => (name === 'then' ? undefined : async (key: string, value: unknown) => register[String(name)]?.(key, value)) });
  const { default: load } = await import(pathToFileURL(join(REPO, folder, 'index.ts')).href) as { default: (deep: unknown) => Promise<void> };
  await load(deep);
  return found;
}

export function entryOf(found: Plugin, folder: string, kind: string, tool: string): Entry {
  const registered = found.tools.get(`${kind} ${tool}`);
  if (!registered) throw Error(`${folder} registers no ${tool} for ${kind}, only ${[...found.tools.keys()].filter((k) => k.startsWith(`${kind} `)).join(', ')}`);
  return { root: REPO, folder, dir: String(registered.run.dir), entry: String(registered.run.entry) };
}

export function temporaryFolder(): string {
  return realpathSync(mkdtempSync(join(tmpdir(), 'deep-6273-')));
}

export function baseArchive(into: string, ...folders: string[]): string {
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')));
  execFileSync('tar', ['-xf', '-', '-C', into], { input: execFileSync('git', ['archive', BASE, '--', ...folders], { cwd: REPO, env, maxBuffer: 2 ** 30 }) });
  return into;
}

const encoded = (files: Files): Record<string, string | string[]> => Object.fromEntries(Object.entries(files).map(([name, given]) => [name, Array.isArray(given) ? given.map((b) => b.toString('base64')) : given.toString('base64')]));

export function runTool({ root, folder, dir, entry }: Entry, params: Json, inputs: Files): Answer {
  const cwd = join(root, folder, dir);
  const ran = spawnSync(process.execPath, [join(cwd, entry)], { cwd, input: JSON.stringify({ params, inputs: encoded(inputs) }), encoding: 'utf8', maxBuffer: 2 ** 30, env: { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: cwd } });
  if (ran.status !== 0) throw Error(`${join(folder, dir, entry)} exits ${ran.status}: ${ran.stderr.slice(-1500)}`);
  const answer = JSON.parse(ran.stdout) as { outputs?: Record<string, string>; refused?: string };
  return { outputs: Object.fromEntries(Object.entries(answer.outputs ?? {}).map(([name, text]) => [name, Buffer.from(text, 'base64')])), ...(answer.refused !== undefined && { refused: answer.refused }) };
}

export async function findingsOf(found: Plugin, check: string, tool: string, params: Json, inputs: Files, outputs: Record<string, Buffer>, chain?: Json[]): Promise<string[]> {
  const judge = found.checks.get(check);
  if (!judge) throw Error(`no check ${check} is registered, only ${[...found.checks.keys()].join(', ')}`);
  const { outcome, failures } = await judge({ kind: check, runner: tool, inputs: [], depth: 'job', oracle: 'code', contract: null, outputs: encoded(outputs), job: { params, inputs: encoded(inputs), ...(chain && { chain }) } });
  const messages = (failures as Json[]).map((f) => String(f.message));
  if ((outcome === 'passed') !== (messages.length === 0)) throw Error(`${check} answers ${String(outcome)} with ${messages.length} failures`);
  return messages;
}

export const withDefaults = (schema: Json, params: Json): Json => ({ ...Object.fromEntries(Object.entries(schema.properties as Json).filter(([, field]) => 'default' in field).map(([name, field]) => [name, field.default])), ...params });
