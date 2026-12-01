import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll } from 'vitest';
import type { CheckContext } from '../../../packages/conformance/src/index.ts';
import type { ReviewResult, ReviewSpec, Reviewer, SendBackItem, Site } from '../../../packages/checks-review/src/index.ts';

type Entry = typeof import('../../../packages/checks-review/src/index.ts');
type Reader = typeof import('../../../packages/checks-review/src/diff.ts');
export const entry = (): Promise<Entry> => import('../../../packages/checks-review/src/index.ts');
export const reader = (): Promise<Reader> => import('../../../packages/checks-review/src/diff.ts');

export const BOUND = 60_000; // deadline: a test's whole run, a dozen git calls and one review, far under this on a busy machine
const REVIEW_BOUND = 30_000; // deadline: the review's own bound on its stand-in second model, which answers at once

export const PLAIN = 'plain.md';
export const UNTOUCHED = 'untouched.md';
export const ODD: readonly (readonly [string, string])[] = [
  ['a space', 'docs/read me.md'],
  ['a tab', 'tab\tname.md'],
  ['a double quote', 'say "hi".md'],
  ['a space, a tab and double quotes', 'mix "a b"\tc.md'],
];
export const MIXED: readonly string[] = [PLAIN, ...ODD.map(([, name]) => name)];
export const PLAIN_ONLY: readonly string[] = [PLAIN, 'docs/guide.md', 'a/b/notes.md'];

export const STALE_RULE = 'stale-note';
export const LONG_RULE = 'long-note';
const RUBRIC = 'wiki/rubric.md';
const RUBRIC_LINES = ['# Review rubric', '', `- ${STALE_RULE}: A note left stale is rewritten or removed.`, `- ${LONG_RULE}: A note says one thing.`];

export const CITED_LINE = 2;
export const KEPT_LINE = 5;
const key = (name: string): string => name.replace(/[^a-z]/g, '-');
export const staleLine = (name: string): string => `TODO stale note on ${key(name)}`;
export const keptLine = (name: string): string => `the last word on ${key(name)}`;
const first = (name: string): string[] => [`# ${key(name)}`, `a first note on ${key(name)}`, 'line three', 'line four', keptLine(name), 'line six'];
const stale = (name: string): string[] => first(name).map((line, i) => (i === CITED_LINE - 1 ? staleLine(name) : line));
const fresh = (name: string): string[] => first(name).flatMap((line, i) => (i === CITED_LINE - 1 ? [`a fresh note on ${key(name)}`, `and more on ${key(name)}`] : [line]));

const dirs: string[] = [];
afterAll(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

const GIT_ENV = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
function git(cwd: string, args: string[]): string {
  const ran = spawnSync('git', ['-c', 'user.name=Scratch Author', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', ...args], {
    cwd, encoding: 'utf8', env: GIT_ENV,
  });
  if (ran.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${ran.stderr}`);
  return ran.stdout;
}

export interface Notes { checkout: string; rubric: string; base: string; A: string; B: string; names: readonly string[] }

export function notes(names: readonly string[]): Notes {
  const checkout = mkdtempSync(join(tmpdir(), 'deep-3856-'));
  dirs.push(checkout);
  git(checkout, ['init', '-q', '-b', 'main']);
  const commit = (label: string, files: Record<string, string[]>): string => {
    for (const [path, lines] of Object.entries(files)) {
      const file = join(checkout, path);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, `${lines.join('\n')}\n`);
    }
    git(checkout, ['add', '-A']);
    git(checkout, ['commit', '-q', '-m', label]);
    return git(checkout, ['rev-parse', 'HEAD']).trim();
  };
  const all = [...names, UNTOUCHED];
  const files = (of: readonly string[], lines: (name: string) => string[]): Record<string, string[]> =>
    Object.fromEntries(of.map((name): [string, string[]] => [name, lines(name)]));
  const base = commit('base', { [RUBRIC]: RUBRIC_LINES, ...files(all, first) });
  const A = commit('A', files(all, stale));
  const B = commit('B', files(names, fresh));
  return { checkout, rubric: join(checkout, RUBRIC), base, A, B, names };
}

export const touched = (n: Notes, from: string, to: string): string[] =>
  git(n.checkout, ['diff', '--name-only', '-z', from, to]).split('\0').filter((name) => name !== '').sort();

export const lineAtHead = (n: Notes, name: string, text: string): number =>
  readFileSync(join(n.checkout, name), 'utf8').split('\n').indexOf(text) + 1;

export const site = (name: string): Site => ({ file: name, line: CITED_LINE, quote: staleLine(name) });
export const oneFindingPerFile = (names: readonly string[]): Reviewer => () => ({ findings: names.map((name) => ({ ...site(name), rule: STALE_RULE })) });
export const noFindings: Reviewer = () => ({ findings: [] });

export async function runReview(n: Notes, reviewer: Reviewer, head: string, since: ReviewSpec['since'] = null): Promise<ReviewResult> {
  const spec: ReviewSpec = {
    kind: 'review', runner: 'second-model', inputs: [], depth: 'unit', oracle: 'model', contract: null,
    base: n.base, head, rubric: n.rubric, since,
  };
  const ctx: CheckContext = { checkout: n.checkout, deadline: REVIEW_BOUND, now: () => Date.now() };
  return await (await entry()).reviewFill(reviewer).run(spec, ctx);
}

export type SiteRow = [string, number, string];
export const siteRow = (name: string): SiteRow => [name, CITED_LINE, staleLine(name)];
export const about = (r: ReviewResult, name: string): { sent: SiteRow[]; dropped: string[] } => ({
  sent: (r.sendBack?.items ?? []).flatMap((item) => item.sites.filter((s) => s.file === name).map((s): SiteRow => [s.file, s.line, s.quote])),
  dropped: r.dropped.filter((d) => d.finding.file === name).map((d) => d.reason),
});
export const sentFiles = (r: ReviewResult): string[] =>
  [...new Set((r.sendBack?.items ?? []).flatMap((item) => item.sites.map((s) => s.file)))].sort();
export type OpenRow = [string, string[]];
export const openRows = (items: SendBackItem[]): OpenRow[] => items.map((item): OpenRow => [item.rule, item.sites.map((s) => s.file)]);
export const shown = (r: ReviewResult): string =>
  JSON.stringify({ outcome: r.outcome, sent: r.sendBack?.items ?? [], open: r.open, dropped: r.dropped, line: r.verdictLine });
