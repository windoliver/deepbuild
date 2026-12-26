import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  answerOf, appendTranscript, begin, callId, cleanup, CURRENT, edits, git, headOf, hubWithSetup, makeHome, newSession, ours, payload, promptEntry, REPO, stop, tag, waitFor,
  type Checkout, type Claude, type Ev, type Fired, type Home, type Hub, type Session,
} from '../83/helpers.ts';
import { Forge, type Pull, type Spec, type Task } from './forge.ts';

export const QUESTION = "what's next?";
export const OWNER = 'acme';
export const NAME = 'widgets';
export const REMOTE = `https://github.com/${OWNER}/${NAME}.git`;
export const TASK_BRANCH = 'claude/issue-20-cart-total';
export const EARLIER = 2;
export const LATER = 1;
export const issueUrl = (n: number): string => `https://github.com/${OWNER}/${NAME}/issues/${n}`;
export const pullUrl = (n: number): string => `https://github.com/${OWNER}/${NAME}/pull/${n}`;

const task = (number: number, title: string, milestone: number | null, o: Partial<Task> = {}): Task => ({ number, title, state: 'open', milestone, links: [], depends: [], epic: 3, ...o });

export function twelve(): Spec {
  return {
    owner: OWNER, repo: NAME,
    milestones: [
      { number: LATER, title: 'Release 1.0', due: '2027-03-01T08:00:00Z' },
      { number: EARLIER, title: 'MVP demo', due: '2027-01-15T08:00:00Z' },
    ],
    issues: [
      task(20, 'Cart total', EARLIER, { state: 'closed' }),
      task(21, 'Checkout button', EARLIER, { depends: [20] }),
      task(22, 'Receipt email', EARLIER),
      task(23, 'Tax table', EARLIER),
      task(24, 'Price model', EARLIER),
      task(25, 'Cart badge', EARLIER),
      task(26, 'Export CSV', LATER, { links: [24] }),
      task(27, 'Import CSV', LATER, { depends: [24] }),
      task(28, 'Bulk edit', LATER, { links: [24] }),
      task(29, 'Audit log', LATER, { depends: [22] }),
      task(30, 'Search box', LATER),
      task(31, 'Themes', LATER),
      task(32, 'Docs site', LATER),
    ],
    pulls: [],
  };
}
export const issueOf = (spec: Spec, n: number): Task => spec.issues.find((i) => i.number === n)!;
export const withPull = (spec: Spec, p: Pull): Spec => ({ ...spec, pulls: [...spec.pulls, p] });

const forges: Forge[] = [];
export async function done(): Promise<void> {
  for (const f of forges.splice(0)) await f.close();
  await cleanup();
}

export interface World { h: Home; forge: Forge; hub: Hub; main: Session; spec: Spec }
export async function worldOf(build: (head: string) => Spec, o: { plant?: string | undefined; branch?: string; co?: Checkout } = {}): Promise<World> {
  const h = makeHome(o.co ?? CURRENT);
  const main = newSession(h, { remote: REMOTE });
  git(h, main.cwd, 'checkout', '-q', '-b', o.branch ?? TASK_BRANCH);
  const spec = build(headOf(h, main.cwd));
  const forge = await Forge.start(spec);
  forges.push(forge);
  const hub = await hubWithSetup(h, { forge: forge.url, plant: o.plant });
  return { h, forge, hub, main, spec };
}

export function sessionAt(w: World, branch: string): Session {
  const id = randomUUID();
  const cwd = join(w.h.tmp, `w${tag(3)}`);
  git(w.h, w.main.cwd, 'worktree', 'add', '-q', '-b', branch, cwd);
  const transcript = join(w.h.home, '.claude/projects', cwd.replace(/[^A-Za-z0-9]/g, '-'), `${id}.jsonl`);
  mkdirSync(dirname(transcript), { recursive: true });
  writeFileSync(transcript, '');
  return { id, cwd, transcript, agent: 'claude-code' };
}

export function cloneSession(w: World, branch: string): Session {
  const s = newSession(w.h, { remote: REMOTE });
  git(w.h, s.cwd, 'checkout', '-q', '-b', branch);
  return s;
}

export async function worked(w: World, s: Session, prompt: string): Promise<Claude> {
  const claude = await begin(w.h, s, prompt);
  await edits(claude, s);
  await stop(claude, s);
  return claude;
}

export interface Asked { fired: Fired; answer: string | undefined }
export async function ask(claude: Claude, s: Session): Promise<Asked> {
  promptEntry(s, QUESTION, 'person');
  const fired = await claude.hook('UserPromptSubmit', payload(s, 'UserPromptSubmit', { prompt: QUESTION }));
  return { fired, answer: answerOf(fired) };
}

export async function held(w: World, claude: Claude, s: Session, ms = 30_000): Promise<Asked> {
  let last: Asked | undefined;
  const probe = async () => { last = await ask(claude, s); return named(last.answer, w.spec).length ? last : undefined; };
  return waitFor(probe, ms, `"${QUESTION}" answered from the project's reading`, 500).catch(() => last!);
}

const UNREAD = /\b404\b|can'?t (?:be )?read|cannot (?:be )?read|unread/i;
const escaped = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export function named(answer: string | undefined, spec: Spec): number[] {
  const out: number[] = [];
  for (const line of (answer ?? '').split('\n')) {
    if (UNREAD.test(line)) continue;
    const hits = spec.issues.flatMap((i) => {
      const at = new RegExp(`${escaped(issueUrl(i.number))}(?!\\d)`).exec(line);
      return at && line.includes(i.title) ? [{ n: i.number, at: at.index }] : [];
    });
    out.push(...hits.sort((a, b) => a.at - b.at).map((x) => x.n));
  }
  return out;
}
export const leftOf = (answer: string | undefined): number | undefined => {
  const m = /(\d+)\s+left\b/i.exec(answer ?? '');
  return m ? Number(m[1]) : undefined;
};
export const namesLink = (answer: string | undefined, n: number): boolean => (answer ?? '').split('\n').some((line) => new RegExp(`#${n}(?!\\d)`).test(line) && /blocked[- ]by/i.test(line));
export const hashes = (ns: number[]): string => (ns.length ? ns.map((n) => `#${n}`).join(', ') : 'none');
export const shownAnswer = (a: Asked): string => JSON.stringify(a.answer ?? null);

export async function failureOf(judge: () => unknown): Promise<string | null> {
  try { await judge(); } catch (error) {
    const m = error instanceof Error ? error.message : String(error);
    if (m.startsWith('BLOCKED')) throw error;
    return m;
  }
  return null;
}

export const callsOf = (h: Home): string[] => {
  const file = join(h.bin, 'calls.log');
  return existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean) : [];
};

export const STARTS = /^(?:start|work|race|attempt|ask|channel|notice|notification|worktree)\b/;
export function started(events: readonly Ev[], from: number, calls: readonly string[]): string[] {
  const seen: string[] = [];
  for (const e of events.filter((x) => x.log_pos > from && STARTS.test(x.kind))) {
    const d = e.data ?? {};
    const session = d.session ?? e.session ?? '?';
    seen.push(`${e.kind} for issue #${d.issue ?? '?'}, session ${session}: ${JSON.stringify(d).slice(0, 300)}`);
  }
  for (const line of calls.filter((l) => /^(?:claude|codex) /.test(l) && !/^(?:claude|codex) --version\s*$/.test(l))) {
    const session = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/.exec(line)?.[0] ?? '?';
    seen.push(`an agent was run (${line.slice(0, 300)}), session ${session}`);
  }
  return seen;
}

export function normal(answer: string | undefined, s: Session): string {
  return (answer ?? '').split(s.cwd).join('<work>').split(s.id).join('<session>').split(s.id.slice(0, 8)).join('<session8>').replace(/\(for [^)]*\)/g, '(for <time>)');
}
export function firstDifference(mine: string, theirs: string): string | null {
  const a = mine.split('\n');
  const b = theirs.split('\n');
  for (let i = 0; i < Math.max(a.length, b.length); i++) if (a[i] !== b[i]) return `line ${i + 1} differs: ${JSON.stringify(a[i] ?? null)} against the merge base's ${JSON.stringify(b[i] ?? null)}`;
  return null;
}

export interface Window { start: number; end: number; event: string }
export async function toolCalls(claude: Claude, s: Session, n: number): Promise<Window[]> {
  const windows: Window[] = [];
  const path = join(s.cwd, 'total.ts');
  for (let i = 0; i < n; i++) {
    const input = { file_path: path, old_string: `n * 1.0${i % 9}`, new_string: `n * 1.0${(i + 1) % 9}` };
    const call = callId();
    appendTranscript(s, { type: 'assistant', message: { model: 'claude-haiku-5-5', id: `msg_${tag(6)}`, type: 'message', role: 'assistant', content: [{ type: 'tool_use', id: call, name: 'Edit', input }], stop_reason: 'tool_use', usage: { input_tokens: 2, output_tokens: 10 } } });
    const pre = await claude.hook('PreToolUse', payload(s, 'PreToolUse', { tool_name: 'Edit', tool_input: input, tool_use_id: call }));
    writeFileSync(path, `export const total = (n: number) => n * 1.0${(i + 1) % 9};\n`);
    const response = { filePath: path, oldString: input.old_string, newString: input.new_string };
    appendTranscript(s, { type: 'user', promptId: s.prompt, message: { role: 'user', content: [{ tool_use_id: call, type: 'tool_result', content: JSON.stringify(response) }] }, toolUseResult: response });
    const post = await claude.hook('PostToolUse', payload(s, 'PostToolUse', { tool_name: 'Edit', tool_input: input, tool_use_id: call, tool_response: response }));
    for (const [event, f] of [['PreToolUse', pre], ['PostToolUse', post]] as const) {
      for (const r of ours([...f.ran, ...f.background])) windows.push({ start: r.started, end: r.ended ?? r.started, event });
    }
  }
  return windows;
}
export const isListRead = (spec: Spec, r: { path: string; query: string }): boolean => r.path === `/repos/${spec.owner}/${spec.repo}/issues` && !/[?&]page=(?!1(?:&|$))\d+/.test(r.query);
export function refreshes(forge: Forge): number[] {
  const starts: number[] = [];
  for (const r of forge.requests.filter((x) => isListRead(forge.spec, x))) if (!starts.length || r.at - starts[starts.length - 1]! > 3000) starts.push(r.at);
  return starts;
}

const sh = (cmd: string, ...args: string[]): string => execFileSync(cmd, args, { encoding: 'utf8' }).trim();
export function machineProblem(loads: { one: number; cores: number }[]): string | null {
  if (process.platform !== 'darwin') return `platform ${process.platform}`;
  const macs = JSON.parse(readFileSync(join(REPO, 'crates/deep-show/reference-macs.json'), 'utf8')) as string[];
  let model: string, power: string, therm: string;
  try {
    model = sh('sysctl', '-n', 'hw.model');
    power = sh('pmset', '-g');
    therm = sh('pmset', '-g', 'therm');
  } catch (e) {
    return `cannot read the machine: ${(e as Error).message}`;
  }
  if (!macs.includes(model)) return `${model} is not a reference Mac (${macs.join(', ')})`;
  const lpm = /^\s*lowpowermode\s+(\d)/m.exec(power);
  if (lpm && lpm[1] !== '0') return 'Low Power Mode is on';
  if ([...therm.matchAll(/_Limit\s*=\s*(\d+)/g)].some((x) => Number(x[1]) < 100)) return `thermal state not nominal: ${therm.replace(/\s+/g, ' ')}`;
  const worst = loads.reduce((a, b) => (b.one / b.cores > a.one / a.cores ? b : a), loads[0] ?? { one: 0, cores: 1 });
  if (worst.one > worst.cores) return `1-minute load ${worst.one.toFixed(1)} on ${worst.cores} cores`;
  return null;
}
