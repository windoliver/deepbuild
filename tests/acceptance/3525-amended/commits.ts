import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { countTokens } from 'gpt-tokenizer/encoding/o200k_base';
import ts from 'typescript';
import { onTestFinished } from 'vitest';

export const REPO = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
export const MERGE = 'f11dcfe02';

export type Obj = Record<string, any>;
export interface Tool { name: string; description?: string; inputSchema?: Obj; [key: string]: unknown }

export const tokens = (value: unknown): number => countTokens(typeof value === 'string' ? value : JSON.stringify(value));

const git = (...args: string[]): string => execFileSync('git', args, { cwd: REPO, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 }).trim();

export function commit(rev: string): string {
  try { return git('rev-parse', '--verify', `${rev}^{commit}`); } catch { throw Error(`BLOCKED: the clone at ${REPO} holds no commit ${rev}`); }
}

function transpileTree(dir: string): void {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) { transpileTree(path); continue; }
    if (!entry.name.endsWith('.ts') || entry.name.endsWith('.d.ts')) continue;
    const out = ts.transpileModule(readFileSync(path, 'utf8'), { fileName: path, compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, isolatedModules: true } });
    writeFileSync(path.replace(/\.ts$/, '.js'), out.outputText);
  }
}

export function listedAt(rev: string): Tool[] {
  const sha = commit(rev);
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-3525-amended-')));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  const archive = execFileSync('git', ['archive', '--format=tar', sha, 'packages/hub'], { cwd: REPO, maxBuffer: 1024 * 1024 * 1024 });
  execFileSync('tar', ['-x', '-C', dir], { input: archive, maxBuffer: 64 * 1024 * 1024 });
  symlinkSync(join(REPO, 'node_modules'), join(dir, 'node_modules'), 'dir');
  const hub = join(dir, 'packages/hub');
  transpileTree(join(hub, 'src'));
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) if (!/^(DEEP_|NODE_OPTIONS$)/.test(key)) env[key] = value;
  const loader = 'const m = await import(process.argv[1]); if (typeof m.toolList !== "function") { process.stderr.write("no toolList export"); process.exit(3); } process.stdout.write(JSON.stringify(m.toolList()));';
  const ran = spawnSync(process.execPath, ['--input-type=module', '-e', loader, pathToFileURL(join(hub, 'src/tools.js')).href], { cwd: hub, env: { ...env, HOME: dir }, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 120_000 }); // deadline: loading one module's tool list takes seconds; 120 s bound a busy machine.
  if (ran.status !== 0) throw Error(`BLOCKED: ${rev} (${sha.slice(0, 9)})'s packages/hub/src/tools.ts gave no tool list: exit ${ran.status}, ${String(ran.stderr).slice(-1500)}`);
  const tools = JSON.parse(ran.stdout) as Tool[];
  if (!Array.isArray(tools) || !tools.length) throw Error(`BLOCKED: ${rev}'s tool list is empty`);
  return tools;
}

export interface Counts { firstParentEntry: number; mergeEntry: number; fetchFieldTokens: number; firstParentList: number; mergeList: number; fetchFields: string[] }

const kindsOf = (tools: Tool[], at: string): Tool => {
  const tool = tools.find((t) => t.name === 'deep_kinds');
  if (!tool?.inputSchema?.properties) throw Error(`BLOCKED: ${at} lists no deep_kinds with an input schema`);
  return tool;
};
const listTokens = (tools: Tool[]): number => tools.reduce((sum, tool) => sum + tokens(tool), 0);

export function fetchFieldsOf(firstParent: Tool[]): Obj {
  const props = kindsOf(firstParent, 'the first parent').inputSchema!.properties as Obj;
  const fields = Object.fromEntries(Object.entries(props).filter(([, field]) => typeof field?.description === 'string' && field.description.startsWith('fetch:')));
  if (!Object.keys(fields).length) throw Error('BLOCKED: the first parent\'s deep_kinds lists no field described "fetch: ..."');
  return fields;
}

function withoutFields(tool: Tool, names: string[]): Tool {
  const schema = tool.inputSchema!;
  const properties = Object.fromEntries(Object.entries(schema.properties as Obj).filter(([name]) => !names.includes(name)));
  const required = Array.isArray(schema.required) ? (schema.required as string[]).filter((name) => !names.includes(name)) : schema.required;
  return { ...tool, inputSchema: { ...schema, properties, ...(required ? { required } : {}) } };
}

export function counts(firstParent: Tool[], merge: Tool[]): Counts {
  const fields = fetchFieldsOf(firstParent);
  const names = Object.keys(fields);
  const before = kindsOf(firstParent, 'the first parent');
  return {
    firstParentEntry: tokens(before),
    mergeEntry: tokens(kindsOf(merge, 'the merge')),
    fetchFieldTokens: tokens(before) - tokens(withoutFields(before, names)),
    firstParentList: listTokens(firstParent),
    mergeList: listTokens(merge),
    fetchFields: names,
  };
}

export function judge(firstParent: Tool[], merge: Tool[]): { counts: Counts; failures: string[] } {
  const c = counts(firstParent, merge);
  const failures: string[] = [];
  const fields = fetchFieldsOf(firstParent);
  const props = kindsOf(merge, 'the merge').inputSchema!.properties as Obj;
  const left = Object.keys(fields).filter((name) => JSON.stringify(props[name]) === JSON.stringify(fields[name]));
  if (c.firstParentEntry - c.mergeEntry < c.fetchFieldTokens) {
    failures.push(`deep_kinds' listed entry is ${c.mergeEntry} tokens at the merge against ${c.firstParentEntry} at its first parent: smaller by ${c.firstParentEntry - c.mergeEntry}, under the fetch fields' ${c.fetchFieldTokens} (${c.fetchFields.join(', ')})`);
  }
  if (left.length) failures.push(`deep_kinds at the merge still lists the fetch fields ${left.join(', ')}: its entry is ${c.mergeEntry} tokens against ${c.firstParentEntry} at its first parent`);
  if (c.mergeList > c.firstParentList) failures.push(`the whole list is ${c.mergeList} tokens at the merge against ${c.firstParentList} at its first parent`);
  return { counts: c, failures };
}

export function copyFieldsBack(firstParent: Tool[], merge: Tool[]): Tool[] {
  const fields = fetchFieldsOf(firstParent);
  return merge.map((tool) => {
    if (tool.name !== 'deep_kinds') return tool;
    const schema = structuredClone(tool.inputSchema!) as Obj;
    schema.properties = { ...schema.properties, ...fields };
    if (Array.isArray(schema.required)) schema.required = [...schema.required, ...Object.keys(fields).filter((n) => !schema.required.includes(n))];
    return { ...tool, inputSchema: schema };
  });
}
