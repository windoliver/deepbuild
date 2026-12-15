import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { actionToolList, toolList } from '../../../packages/hub/src/tools.ts';

export type Json = Record<string, unknown>;
export interface PublishedTool { server: 'deep' | 'deep-actions'; name: string; description: string; inputSchema: Json }

export const ISSUE_BASE = 'bc551de7d78c56bafeff4433c322b8e1de5e6c1a';
const REPO = fileURLToPath(new URL('../../..', import.meta.url));

export function publishedTools(): PublishedTool[] {
  return [
    ...toolList().map((t) => ({ server: 'deep' as const, name: t.name, description: t.description, inputSchema: t.inputSchema })),
    ...actionToolList().map((t) => ({ server: 'deep-actions' as const, name: t.name, description: t.description, inputSchema: t.inputSchema })),
  ];
}

function fileAtIssueBase(path: string): string {
  const shown = spawnSync('git', ['show', `${ISSUE_BASE}:${path}`], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (shown.status !== 0) throw Error(`BLOCKED: git can't read ${path} at the issue's base ${ISSUE_BASE}: ${String(shown.stderr).slice(-600)}`);
  return shown.stdout;
}

export function toolNamesAtIssueBase(): Set<string> {
  const described = Object.keys(JSON.parse(fileAtIssueBase('packages/hub/tools.json')) as Json);
  const source = fileAtIssueBase('packages/hub/src/tools.ts');
  const actionBlock = /const ACTION_SCHEMAS[^=]*=\s*\{([\s\S]*?)\n\};/.exec(source)?.[1];
  if (actionBlock === undefined) throw Error(`BLOCKED: packages/hub/src/tools.ts at ${ISSUE_BASE} holds no ACTION_SCHEMAS block`);
  const actions = [...actionBlock.matchAll(/^ {2}([a-z_]+): /gm)].map((m) => m[1]!);
  return new Set([...described, ...actions]);
}

export function newTools(): PublishedTool[] {
  const atBase = toolNamesAtIssueBase();
  return publishedTools().filter((t) => !atBase.has(t.name));
}
