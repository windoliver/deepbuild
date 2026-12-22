import { cpSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { packageDigest } from '../../../packages/extension-host/src/index.ts';
import { BASE_PARAMS, brief, done, input, install, mustInstall, outputOf, runJob, said, sha256, shown, toolsOf, type Line, type Ran, type World } from '../1922/helpers.ts';

const FIXTURE = fileURLToPath(new URL('./fixtures/shared/', import.meta.url));

export const PLUGIN = 'test/shared-run';
export const RUN_DIR = 'tool';
export const OLD = '1.0.0';
export const NEXT = '1.0.1';
const ENTRIES: Record<string, string> = { 'shared-plain': 'plain.mjs', 'shared-import': 'marked.mjs', 'shared-data': 'table.mjs' };
export const TOOL_NAMES = Object.keys(ENTRIES);

export interface Change { file: string; how: string; reader: string }
export const CHANGES: Change[] = [
  { file: 'tool/mark.mjs', how: 'imports', reader: 'shared-import' },
  { file: 'tool/table.json', how: 'reads as data', reader: 'shared-data' },
];
export const keepersOf = (change: Change): string[] => TOOL_NAMES.filter((name) => name !== change.reader);

function unfixture(dir: string): void {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (lstatSync(path).isDirectory()) unfixture(path);
    else if (name.endsWith('.fixture')) renameSync(path, join(dir, name.slice(0, -'.fixture'.length)));
  }
}

export interface Plan { changed?: string; version?: string; versions?: Record<string, string> }
export function sharedPlugin(dir: string, plan: Plan = {}): string {
  cpSync(FIXTURE, dir, { recursive: true });
  unfixture(dir);
  if (plan.changed) {
    const path = join(dir, plan.changed);
    const before = readFileSync(path, 'utf8');
    const after = before.replace('mark-a', 'mark-b');
    if (after === before) throw Error(`harness: ${plan.changed} holds no mark to change`);
    writeFileSync(path, after);
  }
  const tools = TOOL_NAMES.map((name) => ({ tool: `${name}@${plan.versions?.[name] ?? OLD}`, entry: ENTRIES[name]! }));
  writeFileSync(join(dir, 'probe.json'), `${JSON.stringify({ tools })}\n`);
  const path = join(dir, 'deepbuild.json');
  const manifest = JSON.parse(readFileSync(path, 'utf8')) as Line;
  manifest.version = plan.version ?? OLD;
  manifest.job_tools = tools.map((t) => ({ kind: 'test.upper', tool: t.tool }));
  writeFileSync(path, `${JSON.stringify(manifest, null, 2)}\n`);
  manifest.digest = packageDigest(dir);
  writeFileSync(path, `${JSON.stringify(manifest, null, 2)}\n`);
  return dir;
}

export async function held(w: World): Promise<Record<string, string>> {
  return Object.fromEntries((await toolsOf(w)).filter((t) => t.plugin === PLUGIN).map((t) => [String(t.tool), String(t.build)]));
}

export const PROOF_DIR = join(tmpdir(), 'deep-6189-proof');
export function proof(name: string, value: unknown): void {
  mkdirSync(PROOF_DIR, { recursive: true });
  writeFileSync(join(PROOF_DIR, name), `${JSON.stringify(value, null, 2)}\n`);
}

async function qualifiedFirst(w: World): Promise<Record<string, string>> {
  await mustInstall(w, sharedPlugin(join(w.tmp, 'shared-1')));
  const before = await held(w);
  const missing = TOOL_NAMES.filter((name) => typeof before[`${name}@${OLD}`] !== 'string' || !before[`${name}@${OLD}`]!.startsWith('d1:'));
  if (missing.length) throw Error(`BLOCKED: after ${PLUGIN}@${OLD} installed, deep_job lists no build for ${missing.join(', ')}: ${JSON.stringify(before)}`);
  return before;
}

export interface Judged { again: Ran; failures: string[]; seen: Line }

export async function judgeKeeps(w: World, change: Change): Promise<Judged> {
  const failures: string[] = [];
  const before = await qualifiedFirst(w);
  const again = await install(w, sharedPlugin(join(w.tmp, 'shared-2'), { changed: change.file, version: NEXT, versions: { [change.reader]: NEXT } }));
  const after = await held(w);
  const seen: Line = { change, before, again, after, runs: {} };
  if (again.code !== 0) failures.push(`${PLUGIN}@${NEXT}, with ${change.file} changed and ${change.reader} at ${NEXT}, wasn't installed: ${shown(again)}`);
  for (const name of keepersOf(change)) {
    const tool = `${name}@${OLD}`;
    if (after[tool] === undefined) failures.push(`${tool}, whose run doesn't read ${change.file}, isn't listed by deep_job after the second install: ${JSON.stringify(after)}`);
    else if (after[tool] !== before[tool]) failures.push(`${tool}, whose run doesn't read ${change.file}, is listed with the build ${after[tool]} after the second install, not the ${String(before[tool])} it qualified as`);
    const file = input(w, `${name}.txt`, 'abc');
    const ran = await runJob(w, tool, BASE_PARAMS, file);
    seen.runs[tool] = { started: ran.started, reply: ran.outcome.value };
    if (!done(ran.outcome) || outputOf(ran.outcome) !== sha256('ABC')) failures.push(`${tool} on "abc" after the second install isn't done with "ABC" by hash: ${brief(ran)}`);
  }
  const bumped = `${change.reader}@${NEXT}`;
  if (after[bumped] === undefined) failures.push(`${bumped}, the tool whose run ${change.how} ${change.file}, isn't listed by deep_job after the second install: ${JSON.stringify(after)}`);
  return { again, failures, seen };
}

export async function judgeRefused(w: World, change: Change): Promise<Judged> {
  const failures: string[] = [];
  const tool = `${change.reader}@${OLD}`;
  const before = await qualifiedFirst(w);
  const again = await install(w, sharedPlugin(join(w.tmp, 'shared-2'), { changed: change.file }));
  const after = await held(w);
  const seen: Line = { change, before, again, after };
  if (again.code === 0) {
    failures.push(`${tool} was accepted under its old name@version with ${change.file} changed, a file its run ${change.how}: its build must count ${change.file}`);
    return { again, failures, seen };
  }
  if (!said(again).includes(tool)) failures.push(`the refused install doesn't name ${tool}, the tool whose run ${change.how} ${change.file}: ${shown(again)}`);
  if (after[tool] !== before[tool]) failures.push(`after the refused install deep_job lists ${tool} with the build ${String(after[tool])}, not the ${String(before[tool])} it qualified as`);
  return { again, failures, seen };
}
