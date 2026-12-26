import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { afterAll, expect } from 'vitest';
import { REPO, blocked } from '../191/helpers.ts';
import type { Obj } from './car.ts';

export { REPO, caught, none } from '../191/helpers.ts';
export * from './car.ts';

export const AC = { 1: 'AC1 #6276.ae007a59', 2: 'AC2 #6276.1b0db470', 3: 'AC3 #6276.51466673' } as const;
export const TIMEOUT = 5_400_000;
export const BASE = 'be0e43ff02caa783400528e5e793cc969ce5746e';
export const TOOL = 'deep-train@1.1.0';
export const TOOL_FOLDER = 'packages/jobs/train/tool';
export const TOOL_FILES = ['train.mjs', 'copy.mjs', 'logic.mjs', 'glue.mjs', 'logic_bg.wasm'];
export const RECORD = 'crates/deep-train/built.json';
export const CHECK = 'scripts/train-tool.mjs';
export const REBUILD = 'node scripts/train-wasm.mjs';
export const PLANT_ENV = 'DEEP_5923_PLANT';

const folders: string[] = [];
afterAll(() => { for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true }); });
export function tempFolder(tag: string): string {
  const folder = mkdtempSync(join(tmpdir(), `deep-6276-${tag}-`));
  folders.push(folder);
  return folder;
}

export async function registeredTools(): Promise<string[]> {
  const tools: string[] = [];
  const deep = new Proxy({}, {
    get: (_target, name) => name === 'then' ? undefined : async (_kind: string, d: Obj) => { if (name === 'registerJobTool') tools.push(String(d['tool'])); },
  });
  const plugin = await import(join(REPO, 'packages/jobs/train/index.ts')) as { default: (deep: unknown) => Promise<void> };
  await plugin.default(deep);
  return tools;
}

export interface Lesson { document: Obj; assets: Obj; play: unknown; reward: string; steps: number; seed: number }
export function train(folder: string, lesson: Lesson, plant?: string): Obj {
  const { document, assets, ...params } = lesson;
  const input = JSON.stringify({ params, inputs: { piece: Buffer.from(JSON.stringify({ document, assets })).toString('base64') } });
  const env = { PATH: process.env['PATH'] ?? '', HOME: folder, ...(plant ? { [PLANT_ENV]: plant } : {}) };
  const r = spawnSync(process.execPath, [join(folder, 'train.mjs')], { cwd: folder, input, env, encoding: 'utf8', maxBuffer: 2 ** 30 });
  const lines = (r.stdout ?? '').split('\n').filter((line) => line.trim() !== '');
  expect(lines.length, `the train tool answers (exit ${String(r.status)}): ${(r.stderr ?? '').slice(-1500)}`).toBeGreaterThan(0);
  return JSON.parse(lines.at(-1)!) as Obj;
}
export const outputOf = (answer: Obj, name: string): Obj => JSON.parse(Buffer.from(answer['outputs'][name], 'base64').toString('utf8')) as Obj;

export function trainingFaults(answer: Obj, steps: number): string[] {
  if (!answer['outputs']) return [`the train tool trains nothing: ${JSON.stringify(answer).slice(0, 900)}`];
  const [policy, report] = [outputOf(answer, 'policy'), outputOf(answer, 'report')];
  return [
    ...(policy['kind'] === 'policy@1' && policy['states']?.length > 0 ? [] : [`no policy@1 with a state: ${JSON.stringify(policy).slice(0, 300)}`]),
    ...(report['steps'] === steps && report['episodes'] > 0 ? [] : [`${String(report['steps'])} steps in ${String(report['episodes'])} episodes, not ${steps} steps`]),
  ];
}

export function toolAtBase(): string {
  const folder = tempFolder('base-tool');
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')));
  for (const file of TOOL_FILES) {
    const r = spawnSync('git', ['cat-file', 'blob', `${BASE}:${TOOL_FOLDER}/${file}`], { cwd: REPO, env, maxBuffer: 2 ** 28 });
    if (r.status !== 0) blocked(`git holds no ${TOOL_FOLDER}/${file} of ${BASE}. Unblock: git fetch origin ${BASE}`);
    writeFileSync(join(folder, file), r.stdout);
  }
  return folder;
}

export interface Built { tool: string; wasm: string; files: Record<string, string> }
export function built(): Built {
  expect(existsSync(join(REPO, RECORD)), `${RECORD} records what the train tool was built from`).toBe(true);
  return JSON.parse(readFileSync(join(REPO, RECORD), 'utf8')) as Built;
}
export const sha256 = (path: string): string => createHash('sha256').update(readFileSync(path)).digest('hex');

export function checkoutCopy(): string {
  const root = tempFolder('checkout');
  for (const path of [RECORD, ...Object.keys(built().files)]) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    copyFileSync(join(REPO, path), join(root, path));
  }
  cpSync(join(REPO, TOOL_FOLDER), join(root, TOOL_FOLDER), { recursive: true });
  return root;
}

export interface Checked { status: number | null; lines: string[] }
export function checkTool(root?: string, check = join(REPO, CHECK)): Checked {
  const r = spawnSync(process.execPath, [check, ...(root ? ['--root', root] : [])], { cwd: REPO, encoding: 'utf8' });
  return { status: r.status, lines: `${r.stdout ?? ''}${r.stderr ?? ''}`.split('\n').filter((line) => line !== '') };
}
export const passFaults = (what: string, { status, lines }: Checked): string[] =>
  status === 0 && lines.some((line) => line.startsWith('PASS train-tool: ')) && !lines.some((line) => /^(FAIL|BLOCKED) /.test(line))
    ? [] : [`${what}: exit ${String(status)}, not a PASS: ${lines.slice(0, 6).join(' | ')}`];
export function plantFaults(folder: string, { status, lines }: Checked): string[] {
  const named = [TOOL, basename(folder), REBUILD];
  const says = lines.some((line) => line.startsWith('FAIL train-tool: ') && named.every((name) => line.includes(name)));
  return status === 1 && says ? [] : [`${folder} changed: exit ${String(status)}, no FAIL line that names ${named.join(', ')}: ${lines.slice(0, 6).join(' | ')}`];
}

export function changedIn(root: string, folder: string): () => void {
  const file = Object.keys(built().files).filter((path) => path.startsWith(`${folder}/src/`) && path.endsWith('.rs')).sort().at(-1);
  expect(file, `${RECORD} names a source file of ${folder}`).toBeTypeOf('string');
  const path = join(root, file!);
  const before = readFileSync(path);
  writeFileSync(path, `${before.toString('utf8')}\npub const PLANTED: u8 = 0;\n`);
  return () => writeFileSync(path, before);
}
