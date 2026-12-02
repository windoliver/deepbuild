import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, matchesGlob } from 'node:path';
import { sha256Hex } from '@deepbuild/contracts';
import { isRecord as isObj } from '@deepbuild/contracts/json';
import { ruleId, tokensOf, type Rule } from './rules.js';

export const PERMISSION_ENFORCER = 'Claude Code permission rule, Claude Code sessions only';
export const NO_EFFECT = 'not enforced for other agents: no effect class';

type Call = { tool_name: string; tool_input: Record<string, unknown> };
export interface Permission { entry: string; list: 'deny' | 'ask'; file: string; scope: 'project' | 'local' | 'user'; base: string; repo?: string }
export interface PermissionDraft { name: string; rule: string; file: string; entry: Record<string, unknown>; proofs: { planted: Call; twin: Call; rule: string }[] }

const LEVELS = [['.claude/settings.json', 'project'], ['.claude/settings.local.json', 'local']] as const;
const WRITES = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']);
const bash = (command: string): Call => ({ tool_name: 'Bash', tool_input: { command } });
const quoted = (path: string): string => `'${path.replace(/'/g, `'\\''`)}'`;

function lists(path: string): Record<'deny' | 'ask', string[]> {
  let permissions: unknown;
  try { permissions = (JSON.parse(readFileSync(path, 'utf8')) as { permissions?: unknown }).permissions; } catch { return { deny: [], ask: [] }; }
  const of = (list: string): string[] => {
    const entries = isObj(permissions) ? permissions[list] : undefined;
    return Array.isArray(entries) ? entries.filter((e): e is string => typeof e === 'string' && e.trim() !== '') : [];
  };
  return { deny: of('deny'), ask: of('ask') };
}

export function readPermissions(repos: readonly string[], home: string = homedir()): Permission[] {
  const out: Permission[] = [];
  const add = (path: string, file: string, scope: Permission['scope'], base: string, repo?: string): void => {
    const read = lists(path);
    for (const list of ['deny', 'ask'] as const) for (const entry of read[list]) out.push({ entry, list, file, scope, base, ...(repo ? { repo } : {}) });
  };
  for (const repo of repos) for (const [rel, scope] of LEVELS) add(join(repo, rel), rel, scope, repo, repo);
  add(join(home, '.claude', 'settings.json'), '~/.claude/settings.json', 'user', home);
  return out;
}

function forcePush(spec: string): boolean {
  const words = spec.replace(/:?\*$/, '').trim().split(/\s+/);
  return words[0] === 'git' && words[1] === 'push' && words.slice(2).some((w) => /^--(?:force|force-with-lease|force-if-includes|mirror)(?:=|$)/.test(w) || /^-[a-z]*f[a-z]*$/.test(w) || w.startsWith('+'));
}

function globOf(spec: string, base: string): string | undefined {
  if (!spec || /\s/.test(spec) || spec.startsWith('!')) return undefined;
  if (spec.startsWith('//')) return spec.slice(1);
  if (spec.startsWith('~/')) return spec;
  if (spec.startsWith('/')) return join(base, spec.slice(1));
  return spec.replace(/^\.\//, '');
}

function pathPair(glob: string, home: string): [string, string] | undefined {
  const at = (p: string): string => (p.startsWith('~/') ? join(home, p.slice(2)) : p.startsWith('/') ? p : join('/work', p));
  const pattern = glob.startsWith('/') || glob.startsWith('~/') ? at(glob) : `**/${glob}`;
  const planted = at(glob.replace(/\*\*\//g, '').replace(/\*\*/g, 'x').replace(/\[[^\]]*\]/g, 'x').replace(/[*?]/g, 'x'));
  if (!matchesGlob(planted, pattern)) return undefined;
  const twin = [join(dirname(planted), `not-${basename(planted)}`), `${planted}.twin`, join(dirname(planted), 'twin.txt'), '/work/twin.txt'].find((t) => !matchesGlob(t, pattern));
  return twin === undefined ? undefined : [planted, twin];
}

export function draftOf(p: Permission, home: string = homedir()): PermissionDraft | undefined {
  const [, tool, spec] = /^(\w+)\((.*)\)$/s.exec(p.entry.trim()) ?? [];
  if (!tool || spec === undefined) return undefined;
  const name = `permission-${sha256Hex(Buffer.from(`${p.repo ?? ''}\u0000${p.file}\u0000${p.entry}`)).slice(0, 12)}`;
  const said = `Your Claude Code permission rule ${p.entry} (${p.list} in ${p.file}) holds for every agent`;
  const entry = (match: string, failClosed: boolean, what: string): Record<string, unknown> => ({
    match, scope: 'all_repos', mode: 'block', reason: `${said}: ${what}.`, fail_closed: failClosed,
    next_step: p.list === 'deny' ? 'Do the work another way, or ask the person.' : 'Ask the person first: this rule asks before it runs.',
  });
  const draft = (e: Record<string, unknown>, proofs: [Call, Call][]): PermissionDraft => ({ name, rule: p.entry, file: p.file, entry: e, proofs: proofs.map(([planted, twin]) => ({ planted, twin, rule: p.entry })) });
  if (tool === 'Bash') return forcePush(spec) ? draft(entry('effect:force-push', false, 'this is a forced push'), [[bash('git push --force origin main'), bash('git push origin main')]]) : undefined;
  if (tool !== 'Read' && !WRITES.has(tool)) return undefined;
  const glob = globOf(spec, p.base);
  const pair = glob === undefined ? undefined : pathPair(glob, home);
  if (!glob || !pair) return undefined;
  const [planted, twin] = pair;
  if (tool === 'Read') {
    return draft(entry(`read:${glob}`, p.list === 'deny', 'this reads a file it names'), [
      [{ tool_name: 'Read', tool_input: { file_path: planted } }, { tool_name: 'Read', tool_input: { file_path: twin } }],
      [bash(`cat ${quoted(planted)}`), bash(`cat ${quoted(twin)}`)],
    ]);
  }
  const edit = (file_path: string): Call => ({ tool_name: 'Edit', tool_input: { file_path, old_string: 'a', new_string: 'b' } });
  return draft(entry(`write:${glob}`, p.list === 'deny', 'this writes a file it names'), [[edit(planted), edit(twin)]]);
}

export function permissionRule(p: Permission, others: string): Rule {
  return {
    id: ruleId(p.file, p.entry), text: p.entry, file: p.file, scope: p.scope, known: 'repo', tokens: tokensOf(p.entry),
    enforcer: { kind: 'permission', name: PERMISSION_ENFORCER }, others, ...(p.repo ? { repo: p.repo } : {}),
  };
}
