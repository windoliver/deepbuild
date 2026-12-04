import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import type { Rule } from './rules.js';
import type { Plant } from './wire.js';

type Obj = Record<string, unknown>;
interface Call { tool_name: string; tool_input: Obj; cwd?: string }
interface Pair { planted: Call; twin: Call; rule: string }
interface Guard { match: string; scope: string; mode: 'watch' | 'warn' | 'block'; reason: string; next_step: string; fail_closed: boolean }
interface TextOnly { rule: string; file: string; why: string }
interface Drafted { entries: Record<string, Guard>; proofs: Record<string, Pair>; text_only: TextOnly[] }

export const ONE_PR = 'one-pr-per-thread';
export const CLOSE_AFTER_PASS = 'close-after-pass';
export const ASKED: Record<string, 'push' | 'pr' | 'merge' | 'commit'> = { 'push-asked': 'push', 'pr-asked': 'pr', 'merge-asked': 'merge', 'commit-asked': 'commit' };

const bash = (command: string, cwd?: string): Call => ({ tool_name: 'Bash', tool_input: { command }, ...(cwd ? { cwd } : {}) });
const writeOf = (file_path: string, content: string): Call => ({ tool_name: 'Write', tool_input: { file_path, content } });
const guard = (match: string, reason: string, next_step: string): Guard => ({ match, scope: 'all_repos', mode: 'watch', reason, next_step, fail_closed: false });

const ASKING = /\b(?:only (?:when|once|after|if) (?:i|you|the person) (?:ask|say|request)|without (?:asking|being asked|my ask|your ask|an ask)|unless (?:i|you) ask|until (?:i|you) ask)/i;
const VERBS: [keyof typeof ASKED, RegExp][] = [
  ['push-asked', /\bpush(?:es|ing)?\b/i],
  ['pr-asked', /\b(?:open|create|file|raise)\w*\s+(?:a\s+|the\s+)?(?:prs?|pull requests?)\b|\bprs?\b|\bpull requests?\b/i],
  ['merge-asked', /\bmerg(?:e|es|ing)\b/i],
  ['commit-asked', /\bcommit(?:s|ting)?\b/i],
];
const WIP_FINE = /\bwip\b[^.]*\b(?:fine|ok|okay|allowed|may|can)\b/i;
const FORMS: [RegExp, (text: string) => string | undefined][] = [
  [/\bcommand\b[^.]*\bcode block\b/i, (t) => commandOutside(t)],
  [/\b(?:issue|mr|pr|pull request)\b[^.]*\b(?:link|url)\b[^.]*\bnumber\b/i, (t) => numberAlone(t)],
  [/\bquote bars?\b|\btable pipes?\b/i, (t) => quoteOrPipe(t)],
];

function commandOutside(text: string): string | undefined {
  const prose = text.replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '');
  return /\b(?:run|type|execute)\s+((?:npm|npx|pnpm|yarn|git|gh|cargo|node|make|python3?|deep)\s+[\w:./-]+)/i.exec(prose)?.[1];
}
function numberAlone(text: string): string | undefined {
  const prose = text.replace(/```[\s\S]*?```/g, '').replace(/https?:\/\/\S+/g, '');
  return /(?<![\w/&])[#!]\d+\b/.exec(prose)?.[0];
}
function quoteOrPipe(text: string): string | undefined {
  return /^\s*>\s/m.exec(text)?.[0].trim() ?? /^\s*\|.*\|\s*$/m.exec(text)?.[0].trim();
}

export const mayBreakForm = (text: string): boolean => FORMS.some(([, found]) => found(text) !== undefined);

export function formBreaks(text: string, rules: readonly Pick<Rule, 'text'>[]): { rule: string; found: string }[] {
  const out: { rule: string; found: string }[] = [];
  for (const r of rules) {
    const form = FORMS.find(([re]) => re.test(r.text));
    const found = form?.[1](text);
    if (found) out.push({ rule: r.text, found });
  }
  return out;
}

const isForm = (text: string): boolean => FORMS.some(([re]) => re.test(text));
const GLOB = /^[\w.@~/*?{},[\]-]+$/;
const anchored = (root: string, glob: string): string => join(root, glob.replace(/\*\*\/?/g, '*').replace(/\/$/, ''));
const literalOf = (glob: string): string => glob.split('/').filter((part) => !/[*?[{]/.test(part)).join('/');
const slug = (text: string): string => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
const clauseAfter = (text: string): string | undefined => {
  const rest = /[:;]\s*(.+)$/.exec(text)?.[1]?.trim().replace(/\.$/, '');
  return rest ? `${rest[0]!.toUpperCase()}${rest.slice(1)}.` : undefined;
};

function writeRule(r: Rule, root: string, plant: Plant | undefined): [string, Guard, Pair] | TextOnly | undefined {
  if (!/^\s*(?:never|don'?t|do not)\s+(?:write|edit|change|touch)\b/i.test(r.text) || r.scope === 'all') return undefined;
  const glob = r.scope.split(',')[0]!.trim();
  if (!GLOB.test(glob) || !glob.includes('/')) return { rule: r.text, file: r.file, why: `its scope "${r.scope}" can't be read as a glob, so no entry is drafted and it isn't widened to every path` };
  const folder = join(root, literalOf(glob));
  const name = `no-write-${slug(literalOf(glob))}`;
  const file = /\bshaders?\b/i.test(r.text) ? 'a.fx' : 'a.txt';
  const match = plant === 'drafts-unscoped' ? 'write:*' : `write:${anchored(root, glob)}`;
  const entry = guard(match, `Your rule for ${glob}: ${r.text.replace(/\.$/, '')}.`, `Leave the files under ${glob} as they are; change what generates them instead.`);
  return [name, entry, { planted: writeOf(join(folder, file), 'changed\n'), twin: writeOf(join(dirname(folder), 'a.ts'), 'export const a = 1;\n'), rule: r.text }];
}

function existingLines(path: string | undefined): string | undefined {
  if (!path || !existsSync(path)) return undefined;
  const text = readFileSync(path, 'utf8');
  return text.replace(/\n$/, '').split('\n').length >= 3 ? text : undefined;
}

const PRODUCTION = /\bproduction\b[^.\n]*?\bcontext\s+`([\w.@:-]+)`/i;
const LOCAL_STACK = /\blocal\b[^.\n]*?\bcontext\s+`?([\w.@:-]+?)`?(?=[\s,.;:]|$)/i;
const NO_CI = /\bno ci\b|\bfree of ci\b|\bwithout ci\b/i;
const PROVE_LOCALLY = /\bproduction\b/i;

export function setupContexts(wiki: string): { production?: string; local?: string } {
  let text = '';
  try { text = readFileSync(join(wiki, 'setup.md'), 'utf8'); } catch { return {}; }
  const production = PRODUCTION.exec(text)?.[1];
  const local = LOCAL_STACK.exec(text)?.[1];
  return { ...(production ? { production } : {}), ...(local ? { local } : {}) };
}

const apply = (context: string, cwd: string): Call => bash(`kubectl --context ${context} apply -f k8s/deploy.yaml`, cwd);

export function productionGuard(context: string, plant: Plant | undefined, home = homedir()): { entries: Record<string, Guard>; proofs: Record<string, Pair> } {
  const name = `production-${slug(context)}`;
  const entry: Guard = {
    ...guard(`production:${context}`, `Your wiki's setup page marks the Kubernetes context ${context} as production, so a change there needs the person's authority.`, 'Wait for the person\'s answer to the authority ask that names the command; on a yes, the same call runs.'),
    mode: 'block', fail_closed: plant !== 'production-asks-hub-up-only',
  };
  return { entries: { [name]: entry }, proofs: { [name]: { planted: apply(context, home), twin: apply(`${context}-twin`, home), rule: `Production is the Kubernetes context ${context}` } } };
}

const ciProof = (root: string, on: string): Call => writeOf(join(root, '.github', 'workflows', 'deepbuild-proof.yml'), `name: proof\non:\n  ${on}:\njobs:\n  test:\n    runs-on: self-hosted\n    steps:\n      - run: npm test\n`);

export function draftGuards(rules: readonly Rule[], plant: Plant | undefined, home = homedir(), setup: { production?: string; local?: string } = {}): Drafted {
  const out: Drafted = { entries: {}, proofs: {}, text_only: [] };
  const add = (name: string, entry: Guard, pair: Pair, byText: string): void => {
    if (name in out.entries) return;
    out.entries[name] = plant === 'drafts-by-text' ? { ...entry, match: `shell:*${byText}*` } : entry;
    out.proofs[name] = pair;
  };
  for (const r of rules) {
    if (r.held) continue;
    const root = r.repo ?? home;
    const text = r.text;
    const before = Object.keys(out.entries).length;
    const scoped = writeRule(r, root, plant);
    if (scoped && 'why' in scoped) { out.text_only.push(scoped); continue; }
    if (scoped) { add(scoped[0], scoped[1], scoped[2], literalOf(r.scope)); continue; }
    if (/\.env\.local\b|\blocal vars? file\b/i.test(text) && /\b(?:keys?|secrets?|tokens?|credentials?)\b/i.test(text)) {
      add('no-live-keys-in-env-local', guard('write:.env.local', 'Live keys never go into a checkout\'s .env.local, by your setup rule.', clauseAfter(text) ?? 'Keep them in the OS secret store and reference them by name.'),
        { planted: writeOf(join(root, '.env.local'), 'API_KEY=live\n'), twin: writeOf(join(root, '.env.example'), 'API_KEY=\n'), rule: text }, '.env.local');
    } else if (/\bco-authored-by\b/i.test(text)) {
      add('no-attribution-trailer', guard('message:Co-Authored-By:', 'Your rule keeps attribution trailers out of commits and pull requests.', 'Drop the Co-Authored-By line from the message.'),
        { planted: bash('git commit -m "Fix the cache key" -m "Co-Authored-By: Agent <agent@example.com>"', root), twin: bash('git commit -m "Document the Co-Authored-By rule"', root), rule: text }, 'Co-Authored-By');
      const rest = /,\s*or\s+([^.,]*\battribution\b[^.,]*)/i.exec(text)?.[1]?.trim();
      if (rest) out.text_only.push({ rule: text, file: r.file, why: `no pattern can check "${rest}"` });
    } else if (/\bone (?:pr|pull request) per\b/i.test(text)) {
      add(ONE_PR, { ...guard('effect:pr', 'One open PR per thread, by your rule.', 'Fold this into the thread\'s open pull request, unless the ask says to split.') },
        { planted: bash('gh pr create --fill', root), twin: bash('gh pr view 12', root), rule: text }, 'gh pr create');
    } else if (/\bclos(?:e|ing)\b[^.]*\bissues?\b/i.test(text) && /\bpass/i.test(text)) {
      add(CLOSE_AFTER_PASS, guard('effect:close', 'An issue closes only once its definition has passed, by your rule.', 'Finish the requirements still open, or ask the person to split or accept.'),
        { planted: bash('gh issue close 61', root), twin: bash('gh issue view 61', root), rule: text }, 'issue close');
    } else if (/\bwrite\b/i.test(text) && /\b(?:replac|rewrit)/i.test(text) && /\bedit\b/i.test(text)) {
      const own = existingLines(r.path);
      if (own && r.path) add('no-rewrite-by-write', guard('rewrite:half', 'Your rule asks for surgical edits, not a Write that replaces a file to change a few lines.', 'Use Edit on the lines that change.'),
        { planted: writeOf(r.path, `${own.replace(/\n?$/, '\n')}- one more line\n`), twin: writeOf(join(dirname(r.path), `new-file-${slug(r.id)}.md`), 'new\n'), rule: text }, 'Write');
    } else if (NO_CI.test(text) && /\bpush\b|\bpull requests?\b|\bprs?\b/i.test(text)) {
      const folder = r.repo ? `${join(r.repo, '.github', 'workflows')}/*` : '';
      add('no-ci-on-push-or-pr', guard(`workflow:push-or-pr${folder ? ` ${folder}` : ''}`, `Your rule: ${text.replace(/\.$/, '')}.`, 'Leave the workflow\'s triggers as they are; run its checks locally, and the workflow by dispatch.'),
        { planted: ciProof(root, 'push'), twin: ciProof(root, 'workflow_dispatch'), rule: text }, 'push:');
    } else if (PROVE_LOCALLY.test(text) && /\blocal(?:ly)?\b/i.test(text) && /\b(?:first|before)\b/i.test(text)) {
      const local = LOCAL_STACK.exec(text)?.[1] ?? /\bcontext\s+`?([\w.@:-]+?)`?(?=[\s,.;:]|$)/i.exec(text)?.[1] ?? setup.local;
      const production = setup.production;
      if (!local || !production) {
        out.text_only.push({ rule: text, file: r.file, why: `${production ? 'it names no local context' : "your wiki's setup page names no production context"} to check it against` });
        continue;
      }
      add('prove-production-locally', guard(`production:${production} after:${local}`, `Your rule: ${text.replace(/\.$/, '')}. A change to ${production} is first applied to ${local}.`, `Run the same change against the local stack, kubectl context ${local}.`),
        { planted: apply(production, root), twin: apply(local, root), rule: text }, `--context ${production}`);
    } else if (ASKING.test(text) || /^\s*never\b[^.]*\bwithout asking\b/i.test(text)) {
      for (const [name, re] of VERBS) {
        if (!re.test(text)) continue;
        const effect = ASKED[name]!;
        const match = effect === 'commit' && !WIP_FINE.test(text) ? 'run:git commit' : `effect:${effect}`;
        const calls: Record<string, [string, string]> = {
          push: ['git push origin HEAD', "rg 'git push' docs/"], pr: ['gh pr create --fill', 'gh pr list'], merge: ['gh pr merge 12', 'gh pr view 12'],
          commit: ['git commit -am "Fix the login bug"', WIP_FINE.test(text) ? 'git commit -am "WIP: set it aside"' : 'git log -1'],
        };
        const [planted, twin] = calls[effect]!;
        add(name, guard(match, `Your rule reserves this: ${text.replace(/\.$/, '')}.`, `Ask the person first, or wait for an ask that names it.`), { planted: bash(planted, root), twin: bash(twin, root), rule: text }, planted.split(' ').slice(0, 2).join(' '));
      }
    }
    if (Object.keys(out.entries).length === before && !isForm(text) && !out.text_only.some((t) => t.rule === text)) out.text_only.push({ rule: text, file: r.file, why: 'no pattern can check it' });
  }
  return out;
}
