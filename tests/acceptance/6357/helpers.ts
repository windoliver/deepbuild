import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { control, REPO } from '../29/h-d.ts';
import { MIN, must, waitUntil, World, type AgentPlan, type Ev, type Line } from '../1332/helpers.ts';

export { MIN, must, waitUntil };
export type { Ev };
export const SECOND = 1000;
export const UNCOVERED = '9.9.9';

export const CRITERION = {
  1: "#6357.0e02b605 On a fixture forge with three ready issues and an agent on a version its facts don't cover, ten minutes on a stepped clock run `--version` at most 7 times and record one `start.refused` event for the agent. All three rows name the version and the next try. A planted run with no wait fails, naming its count",
  2: '#6357.5b533588 The agent goes back to a covered version. The first issue starts at the next try, as attempt 1, and the wait is 10 s again after that',
  3: "#6357.91c0c3d7 With two approved agents, one on a version its facts don't cover, the issues whose turn is the other agent's start as they do today",
  4: "#6357.e6d8fa68 The first ready issue's start throws and a second issue is ready: the second starts in the same pass, the first one's row carries the error's message, and both rows are recorded. A planted pass that lets the throw out fails, naming the issue that never started",
  5: "#6357.e8c6d842 A start that fails after its worktree was made leaves no worktree and no `deep/issue-<n>-*` branch, over three tries. In a twin where the worktree is an earlier attempt's, it stays with its uncommitted files. A planted start that cleans both fails, naming the lost file",
  6: '#6357.90a539ed Budgets, on the reference Mac in the local preflight, compared with the merge base: a pass over 500 waiting issues runs no process and appends no event',
} as const;

export const PLANTS = {
  noWait: 'refused-start-no-wait',
  holdsRun: 'refused-agent-holds-run',
  throwEndsPass: 'start-throw-ends-pass',
  cleansEarlierTree: 'failed-start-cleans-earlier-tree',
} as const;

const PLAYED = {
  'claude-code': { program: 'claude', facts: 'claude-code.facts.json', says: '$version (Claude Code)' },
  codex: { program: 'codex', facts: 'codex.facts.json', says: 'codex-cli $version' },
} as const;
export type Agent = keyof typeof PLAYED;

export const newestCovered = (agent: Agent): string => (JSON.parse(readFileSync(join(REPO, 'adapters', PLAYED[agent].facts), 'utf8')) as { versions: string[] }).versions.at(-1)!;

export const waitAfter = (refusals: number): number => Math.min(5 * MIN, 10 * SECOND * 2 ** (refusals - 1));
export const seconds = (ms: number): string => `${Math.round(ms / SECOND)} s`;

export interface VersionCall { version: string; at: number }

export class SteppedRun {
  private readonly steps: { done: number; ms: number }[] = [];
  private readonly askedBefore = new Map<Agent, number>();
  private constructor(readonly w: World, private readonly scope: string) {}

  static async open(o: { issues: number; scope: string; versions?: Partial<Record<Agent, string>>; plan?: Record<number, AgentPlan>; plant?: string }): Promise<SteppedRun> {
    const unbuilt = ['deep-hook', 'deep-evidence', 'deep-show', 'deep-js-list'].filter((helper) => !existsSync(join(REPO, 'target/debug', helper)));
    if (unbuilt.length) throw Error(`BLOCKED: not built under target/debug: ${unbuilt.map((helper) => `${helper} (cargo build --locked -p ${helper})`).join(', ')}`);
    const w = await World.open({ issues: Array.from({ length: o.issues }, () => ({})), plan: o.plan ?? {}, ...(o.plant ? { plant: o.plant } : {}) });
    const run = new SteppedRun(w, o.scope);
    for (const agent of Object.keys(PLAYED) as Agent[]) run.countVersionCalls(agent, o.versions?.[agent] ?? newestCovered(agent));
    const env = w.env();
    w.env = () => ({ ...env, DEEP_HUB_TEST_CLOCK_STEPS: '1' });
    await w.restartHub();
    return run;
  }

  private countVersionCalls(agent: Agent, version: string): void {
    const { program, says } = PLAYED[agent];
    const shim = join(this.w.bin, program);
    const played = join(this.w.tmp, 'played', program);
    mkdirSync(join(this.w.tmp, 'played'), { recursive: true });
    renameSync(shim, played);
    this.setVersion(agent, version);
    writeFileSync(shim, [
      '#!/bin/sh',
      'if [ "$1" = "--version" ]; then',
      `  version=$(cat '${this.versionFile(agent)}')`,
      `  /usr/bin/perl -MTime::HiRes=time -e 'printf "%s %d\\n", $ARGV[0], time * 1000' "$version" >> '${this.callsFile(agent)}'`,
      `  echo "${says}"`,
      '  exit 0',
      'fi',
      `exec '${played}' "$@"`, '',
    ].join('\n'), { mode: 0o755 });
  }
  private versionFile(agent: Agent): string { return join(this.w.tmp, `${agent}-version`); }
  private callsFile(agent: Agent): string { return join(this.w.tmp, `${agent}-version-calls`); }
  setVersion(agent: Agent, version: string): void { writeFileSync(this.versionFile(agent), version); }

  private allVersionCalls(agent: Agent): VersionCall[] {
    if (!existsSync(this.callsFile(agent))) return [];
    return readFileSync(this.callsFile(agent), 'utf8').split('\n').filter(Boolean).map((line) => ({ version: line.split(' ')[0]!, at: Number(line.split(' ')[1]) }));
  }
  versionCalls(agent: Agent): VersionCall[] { return this.allVersionCalls(agent).slice(this.askedBefore.get(agent) ?? 0); }

  async approve(): Promise<void> {
    const asked = await this.w.run(this.scope);
    expect(asked.code, `deep work "${this.scope}" raises the run's one approval: exit ${asked.code}, ${asked.stderr.slice(-600)}`).toBe(0);
    for (const agent of Object.keys(PLAYED) as Agent[]) this.askedBefore.set(agent, this.allVersionCalls(agent).length);
    await this.w.approve(asked);
  }

  async now(): Promise<number> { return Number((await control(this.w.hub, 'test.clock', { advance_ms: 0 })).now); }
  async step(ms: number): Promise<void> {
    await control(this.w.hub, 'test.clock', { advance_ms: ms });
    this.steps.push({ done: Date.now(), ms });
  }
  onHubClock(at: number): number { return this.steps.filter((s) => s.done <= at).reduce((sum, s) => sum + s.ms, at); }

  async stepToNextForgeRead(ms: number): Promise<void> {
    const from = this.w.forge.calls.length;
    await this.step(ms);
    const read = await waitUntil(() => this.w.forge.calls.slice(from).some((c) => c.path.includes('/pulls?')), 5 * MIN, 200);
    if (!read) throw Error(`BLOCKED: no pass read the forge in 5 minutes after the hub's clock stepped ${seconds(ms)}: ${this.w.hub.stderr().slice(-600)}`);
  }

  async tries(agent: Agent, count: number, ms = 5 * MIN): Promise<void> {
    const reached = await waitUntil(() => this.versionCalls(agent).length >= count, ms, 200);
    must(reached === true, `try ${count} never came: ${this.versionCalls(agent).length} \`--version\` calls of ${agent}; ${this.w.hub.stderr().slice(-600)}`);
  }
  async triesOneByOne(agent: Agent, count: number): Promise<void> {
    for (let n = 1; n < count; n++) {
      await this.tries(agent, n);
      await this.step(waitAfter(n));
    }
    await this.tries(agent, count);
  }
  async doneBeforeTry<T>(agent: Agent, count: number, done: () => Promise<T | undefined> | T | undefined): Promise<T | undefined> {
    const from = this.versionCalls(agent).length;
    let found: T | undefined;
    const settled = await waitUntil(async () => {
      found = await done();
      const tried = this.versionCalls(agent).length - from;
      if (found !== undefined || tried >= count) return true;
      if (tried > 0) await this.step(10 * SECOND);
      return undefined;
    }, 20 * MIN, 1000);
    if (!settled) throw Error(`BLOCKED: neither the awaited event nor try ${count} of ${agent} came in 20 minutes: ${this.w.hub.stderr().slice(-600)}`);
    return found;
  }

  async startOf(issue: number): Promise<Ev | undefined> { return (await this.w.events()).find((e) => e.kind === 'start.started' && e.data.issue === issue); }
  async rowTexts(): Promise<Map<number, string>> { return new Map([...(await this.w.show()).rows].map(([issue, row]) => [issue, row.text])); }

  async worktreesAndBranches(issue: number): Promise<string[]> {
    const folder = join(this.w.root, 'worktrees', 'checkout');
    const branches = await this.w.git(this.w.checkout, 'for-each-ref', '--format=branch %(refname:short)', `refs/heads/deep/issue-${issue}-*`);
    const listed = (await this.w.git(this.w.checkout, 'worktree', 'list', '--porcelain')).split('\n').filter((line) => line.startsWith(`worktree ${this.w.root}/`));
    const folders = existsSync(folder) ? readdirSync(folder).map((name) => `folder ~/.deepbuild/worktrees/checkout/${name}`) : [];
    return [...branches.split('\n').filter(Boolean), ...listed.map((line) => line.replace(this.w.home, '~')), ...folders];
  }
}

export async function withClaudeSettingsReadOnly<T>(w: World, body: () => Promise<T>): Promise<T> {
  const settings = join(w.home, '.claude.json');
  const folder = join(w.tmp, 'read-only');
  mkdirSync(folder);
  writeFileSync(join(folder, 'claude.json'), existsSync(settings) ? readFileSync(settings) : '{}\n');
  rmSync(settings, { force: true });
  symlinkSync(join(folder, 'claude.json'), settings);
  chmodSync(folder, 0o555);
  try { return await body(); } finally { chmodSync(folder, 0o755); }
}

export function timesIn(text: string, near: number): number[] {
  const dated = [...text.matchAll(/\d{4}-\d\d-\d\d[T ]\d\d:\d\d(?::\d\d(?:\.\d+)?)?Z?/g)].map((m) => m[0]);
  const undated = dated.reduce((rest, d) => rest.replace(d, ' '), text);
  const ofDay = [...undated.matchAll(/\b\d{1,2}:\d\d(?::\d\d)?(?:\s?[AP]M)?/gi)].map((m) => m[0]);
  const days = [near, near + 24 * 60 * MIN].map((ms) => new Date(ms).toDateString());
  return [...dated.map((d) => Date.parse(d)), ...ofDay.flatMap((t) => days.map((day) => Date.parse(`${day} ${t}`))), ...[...undated.matchAll(/\b1\d{12}\b/g)].map((m) => Number(m[0]))].filter((ms) => !Number.isNaN(ms));
}

export const refusalsOf = (events: readonly Ev[]): Ev[] => events.filter((e) => e.kind === 'start.refused');
export const attemptStarted = (events: readonly Ev[], issue: number): Line | undefined => events.find((e) => e.kind === 'work.attempt' && e.data.step === 'started' && e.data.issue === issue)?.data;
