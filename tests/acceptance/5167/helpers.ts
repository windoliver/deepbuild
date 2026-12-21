import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { availableParallelism, loadavg } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';
import { REPO } from '../29/h-d.ts';
import { checkFile, must, mustFail, requirement, waitUntil, World, type Ev, type Launch, type Line } from '../1332/helpers.ts';

export { checkFile, must, mustFail, requirement, waitUntil, World };
export type { Ev, Launch, Line };
export const MIN = 60_000;
export const ISSUE = 100;
export const SCOPE = `work through #${ISSUE} with Claude Code, one at a time`;

export const AC = { 1: 'AC1 #5167.9a4f858e', 2: 'AC2 #5167.5a57c22f', 3: 'AC3 #5167.c98bad8a', 4: 'AC4 #5167.be7b7e57', 5: 'AC5 #5167.aca5b6d3' } as const;
export const CRITERION = {
  1: "A planted attempt replaced after a FAIL on one requirement leaves one entry naming that verdict line and its evidence handle, and the next attempt's brief holds it",
  2: 'An entry with no check result behind it is in no wiki page and no start slice. A planted hub that writes it there fails, naming the entry',
  3: "The agent's line for the approach appears under a heading that marks it as that agent's report, and no verdict or requirement is set from it",
  4: 'A later PASS that used the approach marks the entry wrong, and the next brief no longer lists it',
  5: 'Budgets, on the reference Mac in the local preflight, compared with the merge base: writing the entries for an attempt with 20 verdict lines takes under 20 ms with no model call',
} as const;
export const named = (n: keyof typeof AC): string => `${AC[n]} ${CRITERION[n]}`;

export const PLANTS = {
  dropsHandles: 'dead-end-drops-evidence-handles',
  noteToWiki: 'dead-end-note-to-wiki',
  approachAsFact: 'dead-end-approach-as-fact',
  keptAfterPass: 'dead-end-kept-after-pass',
  slowEntries: 'dead-end-entries-written-slowly',
} as const;

export interface Turn { approach?: string; files?: Record<string, string>; says?: string }

const suiteReading = (name: string, file: string): string => [
  "import assert from 'node:assert/strict';",
  "import { readFileSync } from 'node:fs';",
  "import { test } from 'node:test';",
  `test('${name}', () => {`,
  `  assert.doesNotMatch(readFileSync(new URL('../../../${file}', import.meta.url), 'utf8'), /BROKEN/);`,
  '});', '',
].join('\n');

export const extraCheck = (name: string, file: string): { path: string; files: Record<string, string> } => {
  const path = `.deepbuild/checks/${name}.sh`;
  return { path, files: { [`tests/acceptance/${ISSUE}/${name}.test.mjs`]: suiteReading(`the shop keeps ${name}`, file), [path]: `node --test tests/acceptance/${ISSUE}/${name}.test.mjs\n` } };
};

const AGENT = fileURLToPath(new URL('./fixtures/agent.mjs', import.meta.url));
const newestClaude = (): string => (JSON.parse(readFileSync(join(REPO, 'adapters', 'claude-code.facts.json'), 'utf8')) as { versions: string[] }).versions.at(-1)!;

export async function openRun(o: { requirements: Line[]; files?: Record<string, string>; turns: Turn[]; plant?: string }): Promise<World> {
  const unbuilt = ['deep-evidence', 'deep-js-list', 'deep-show'].filter((b) => !['release', 'debug'].some((p) => existsSync(join(REPO, 'target', p, b))));
  if (unbuilt.length) throw Error(`BLOCKED: not built under ${join(REPO, 'target')}: ${unbuilt.map((b) => `${b} (cargo build -p ${b})`).join(', ')}`);
  const w = await World.open({ issues: [{ requirements: o.requirements }], ...(o.plant ? { plant: o.plant } : {}) });
  const program = readFileSync(AGENT, 'utf8').replace(/^#!.*\n/, `#!${process.execPath}\n`).replace("'__DIR__'", JSON.stringify(w.agents)).replace("'__VERSION__'", JSON.stringify(newestClaude()));
  writeFileSync(join(w.bin, 'claude'), program, { mode: 0o755 });
  const plan = JSON.parse(readFileSync(join(w.agents, 'plan.json'), 'utf8')) as Line;
  writeFileSync(join(w.agents, 'plan.json'), `${JSON.stringify({ ...plan, issues: { [ISSUE]: o.turns } }, null, 2)}\n`);
  if (o.files && Object.keys(o.files).length) {
    w.write(w.work, o.files);
    await w.git(w.work, 'add', '-A');
    await w.git(w.work, 'commit', '-q', '-m', 'More of the shop');
    await w.git(w.work, 'push', '-q', 'origin', 'main');
    await w.git(w.checkout, 'pull', '-q', '--ff-only', 'origin', 'main');
  }
  const asked = await w.run(SCOPE);
  expect(asked.code, `deep work "${SCOPE}" raises the run's one approval: exit ${asked.code}, ${asked.stderr.slice(-600)}`).toBe(0);
  await w.approve(asked);
  return w;
}

export async function launchOf(w: World, k: number, ms = 30 * MIN): Promise<Launch & Line> {
  const unpushed = (): Launch | undefined => w.on(ISSUE).find((l) => l.launch < k && l.steps.some((s) => s.what === 'no pull request'));
  const got = await waitUntil(() => w.on(ISSUE).find((l) => l.launch === k) ?? unpushed(), ms, 1000);
  if (got && got.launch !== k) throw Error(`BLOCKED: attempt ${got.launch} on #${ISSUE} opened no pull request, so nothing judges its change: ${JSON.stringify(got.steps.filter((s) => /^(denied|retried|no pull request)/.test(s.what)))}`);
  if (!got) throw Error(`BLOCKED: attempt ${k} on #${ISSUE} never started in ${ms / MIN} minutes; launches: ${JSON.stringify(w.on(ISSUE).map((l) => ({ launch: l.launch, steps: l.steps.map((s) => s.what) })))}`);
  return got as Launch & Line;
}
export async function turnDone(w: World, l: Launch, ms = 10 * MIN): Promise<Launch & Line> {
  const got = await waitUntil(() => w.on(ISSUE).find((x) => x.pid === l.pid && (x as Line).done === true), ms, 1000);
  if (!got) throw Error(`BLOCKED: attempt ${l.launch}'s played turn never finished`);
  return got as Launch & Line;
}

const CAPTURED = /^(user\.ask|agent\.|tool\.|session\.|hook\.|permission\.|prompt\.|transcript\.|turn\.)/;
export const textOf = (e: Ev): string => JSON.stringify(e.data ?? {});
export const entriesHolding = (events: readonly Ev[], text: string): Ev[] => events.filter((e) => !CAPTURED.test(e.kind) && e.kind !== 'verdict.made' && textOf(e).includes(text));
export const handleOf = (e: Ev): string => `${e.kind}:${e.id}`;

const CHECK_RESULTS = new Set(['run.started', 'run.finished', 'verdict.made']);
export const checkResults = (events: readonly Ev[]): Ev[] => events.filter((e) => CHECK_RESULTS.has(e.kind));

export interface Line5167 { verdict: Ev; req: string; short: string; outcome: string; handles: string[] }
export function requirementLines(events: readonly Ev[]): Line5167[] {
  const out: Line5167[] = [];
  for (const e of events) {
    if (e.kind !== 'verdict.made') continue;
    for (const r of (e.data.requirements ?? []) as Line[]) {
      const req = String(r.req ?? '');
      out.push({ verdict: e, req, short: /#(R\d+)$/.exec(req)?.[1] ?? req, outcome: String(r.outcome), handles: [...((r.runs?.counted ?? []) as string[]), ...((r.evidence ?? []) as string[])] });
    }
  }
  return out;
}
export const verdictHandle = (e: Ev): string => String(e.data.verdict ?? `verdict:${e.id}`);
export const namesLine = (text: string, line: Line5167): boolean =>
  /\bFAIL\b/.test(text) && (text.includes(line.req) || (new RegExp(`\\b${line.short}\\b`).test(text) && text.includes(verdictHandle(line.verdict))));

export function underReportHeading(brief: string, needle: string): { found: number; bare: string[] } {
  const lines = brief.split('\n');
  const bare: string[] = [];
  let found = 0;
  lines.forEach((line, i) => {
    let at = line.indexOf(needle);
    while (at >= 0) {
      found++;
      const above = [line.slice(0, at), ...lines.slice(0, i).reverse()];
      const heading = above.find((l) => /report/i.test(l));
      if (!heading || !/claude[ -]?code/i.test(heading)) bare.push(`line ${i + 1}: ${JSON.stringify(line)} under ${heading ? JSON.stringify(heading) : 'no heading naming a report'}`);
      at = line.indexOf(needle, at + needle.length);
    }
  });
  return { found, bare };
}

export function wikiPages(root: string): Map<string, string> {
  const out = new Map<string, string>();
  const walk = (dir: string): void => {
    if (!existsSync(dir)) return;
    for (const f of readdirSync(dir)) {
      const p = join(dir, f);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(md|json|jsonl|txt)$/.test(f)) out.set(p, readFileSync(p, 'utf8'));
    }
  };
  walk(join(root, 'wiki'));
  return out;
}

export type Status = 'PASS' | 'FAIL' | 'INCONCLUSIVE';
export interface Reading { ms: number | null; entries: number; modelCalls: string[]; load: number; cores: number }
export function budgetStatus(r: Reading, budgetMs = 20): { status: Status; why: string } {
  if (r.entries === 0 || r.ms === null) return { status: 'FAIL', why: 'no entry was written for the attempt' };
  if (r.modelCalls.length) return { status: 'FAIL', why: `a model was called while the entries were written: ${r.modelCalls.join('; ')}` };
  if (r.ms < budgetMs) return { status: 'PASS', why: `${r.ms} ms` };
  if (r.load >= r.cores) return { status: 'INCONCLUSIVE', why: `${r.ms} ms, past ${budgetMs} ms, at a 1-minute load of ${r.load.toFixed(1)} on ${r.cores} cores` };
  return { status: 'FAIL', why: `${r.ms} ms, past ${budgetMs} ms, at a 1-minute load of ${r.load.toFixed(1)} on ${r.cores} cores` };
}
export const machine = (): { load: number; cores: number } => ({ load: loadavg()[0]!, cores: availableParallelism() });
