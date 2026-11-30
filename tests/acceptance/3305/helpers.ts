import { spawn } from 'node:child_process';
import { availableParallelism, loadavg } from 'node:os';
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  allEvents, childEnv, firedShown, isDeepBuild, own, parseObject, payload, promptEntry, readLines, rootOf, setup, waitFor,
  type Claude, type Fired, type Home, type Hub, type Line, type Session,
} from '../83/helpers.ts';

export const CONTINUE = '#3305.bc1fc765';
export const NOTICE_ID = '#3305.d2dd0332';

export const CONTINUE_WORDS = 'this is its one automatic continue';

export const lateFile = (h: Home) => join(h.tmp, 'late');
export const plantLate = (h: Home) => writeFileSync(lateFile(h), 'late\n');
export const liftLate = (h: Home) => rmSync(lateFile(h), { force: true });

export async function lateHub(h: Home): Promise<Hub> {
  const env = childEnv(h, { DEEP_HUB_TEST_VERDICT: '1', DEEP_HUB_TEST_LATE_REPLY: lateFile(h) });
  const child = spawn(process.execPath, [h.co.cli, 'hub', 'run'], { cwd: h.co.root, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  own(child.pid);
  let out = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (out += d));
  const ready = await new Promise<boolean>((resolve) => {
    let first = '';
    // deadline: a hub that never prints its ready line is BLOCKED, not a hang
    const timer = setTimeout(() => resolve(false), 120_000);
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      out += d;
      first += d;
      if (first.includes('\n')) { clearTimeout(timer); resolve(parseObject(first.split('\n')[0]!)?.ready === true); }
    });
    child.on('exit', () => { clearTimeout(timer); resolve(false); });
  });
  if (!ready) throw Error(`BLOCKED: the hub didn't start with DEEP_HUB_TEST_LATE_REPLY set: ${out.slice(0, 2000)}`);
  const root = rootOf(h);
  const hub: Hub = { pid: child.pid!, h, socket: join(root, 'hub.sock'), root, child, output: () => out };
  await setup(h);
  return hub;
}

export async function lostPrompt(h: Home, claude: Claude, s: Session, text: string): Promise<Fired> {
  promptEntry(s, text, 'person');
  plantLate(h);
  let fired: Fired;
  try {
    fired = await claude.hook('UserPromptSubmit', payload(s, 'UserPromptSubmit', { prompt: text }));
  } finally {
    liftLate(h);
  }
  const r = fired.ran.find((x) => isDeepBuild(x.command));
  const ms = r && r.ended !== null ? r.ended - r.started : null;
  if (ms === null || ms < 1000) throw Error(`BLOCKED: deep-hook let "${text}" through in ${ms} ms, before any hold (1-minute load ${loadavg()[0]!.toFixed(1)} on ${availableParallelism()} cores), so the planted late reply was never reached; rerun on a quieter machine: ${firedShown(fired)}`);
  return fired;
}

const LATE_READING = /^deep-hook let UserPromptSubmit (\S+) through as late/;
export function readAsLate(hub: Hub, s: Session, text: string): Promise<string> {
  return waitFor(async () => {
    const events = await allEvents(hub);
    const prompts = new Set(events.filter((e) => e.kind === 'user.ask' && e.session === s.id && e.data?.text === text).map((e) => e.id));
    const reading = events.find((e) => e.kind === 'session.reading' && prompts.has(LATE_READING.exec(String(e.data?.reading ?? ''))?.[1] ?? ''));
    return reading ? String(reading.data.reading) : undefined;
  }, 60_000, `the record's reading that deep-hook let "${text}" through as late (the hub has read the copy deep-hook spooled when its hold ran out, so it knows ${s.id}'s prompt went without its reply)`);
}

export async function typed(claude: Claude, s: Session, text: string): Promise<Fired> {
  promptEntry(s, text, 'person');
  return claude.hook('UserPromptSubmit', payload(s, 'UserPromptSubmit', { prompt: text }));
}

export const firedCarries = (f: Fired, words: string): boolean => [...f.ran, ...f.background].some((r) => r.stdout.includes(words));

export interface Reached { event: string; prompt: string | undefined; reply: string }
export function reached(h: Home, s: Session, words: string): Reached[] {
  const lines = readLines(h.hookLog).filter((l) => l.session === s.id);
  const promptOf = new Map(lines.filter((l) => l.phase === 'start').map((l) => [String(l.invocation), l.prompt as string | undefined]));
  const text = (reply: unknown) => (typeof reply === 'string' ? reply : JSON.stringify(reply ?? null));
  return lines
    .filter((l) => l.phase === 'reply' && text(l.reply).includes(words))
    .filter((l) => !(l.event === 'UserPromptSubmit' && typeof l.reply === 'object' && (l.reply as Line | null)?.decision === 'block'))
    .map((l) => ({ event: String(l.event), prompt: promptOf.get(String(l.invocation)), reply: text(l.reply).slice(0, 400) }));
}
export const reachedShown = (r: Reached[]) => JSON.stringify(r);
export const modelPrompts = (h: Home, s: Session): string[] => readLines(h.hookLog).filter((l) => l.phase === 'model' && l.session === s.id).map((l) => String(l.prompt));
