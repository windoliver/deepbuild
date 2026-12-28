import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';
import { own, REPO, run, type Line } from '../16/helpers.ts';
import { blocked, MINUTE, sleep, type HeldAnswer } from '../1844/helpers.ts';

export {
  answersTo, App, askAt, cleanup, eventsOf, finishWorld, holdTheAnswerOnItsWay, ID, inconclusive, MINUTE, PLANT, quote, SECOND, sleep, worldWhoseHubRefusesTheAppsAnswers,
  type Ask, type HeldAnswer, type World,
} from '../1844/helpers.ts';
export { blocked };

const SUITE = new URL('.', import.meta.url).pathname;
const BIN = join(tmpdir(), `da1844b-bin-${userInfo().uid}-${createHash('sha256').update(REPO).digest('hex').slice(0, 8)}`);

export const collapsed = (text: string): string => text.replace(/\s+/g, ' ').trim();

export interface Refusal { at: number; remediation: string; reason: string }

export function reasonSentence(remediation: string, handle: string): string {
  const lead = `${handle} stays open: `;
  const said = remediation.startsWith(lead) ? remediation.slice(lead.length) : remediation;
  const end = said.search(/[.!?](\s|$)/);
  return end < 0 ? said : said.slice(0, end);
}

export async function theHubsRefusal(held: HeldAnswer, handle: string, ms = MINUTE): Promise<Refusal> {
  const by = Date.now() + ms;
  while (held.replied === null && Date.now() < by) await sleep(50);
  if (held.asked === null) blocked(`the app sent no ask.answer for ${handle} in ${ms / 1000} s after the press`);
  if (held.replied === null) blocked(`the hub gave no reply to ${handle}'s ask.answer in ${ms / 1000} s`);
  const error = held.reply?.error as Line | undefined;
  if (!error) blocked(`the hub took ${handle}'s answer (${JSON.stringify(held.reply?.result ?? null).slice(0, 200)}), so nothing here refused it`);
  const remediation = typeof error!.remediation === 'string' ? collapsed(error!.remediation) : '';
  const reason = reasonSentence(remediation, handle);
  if (!reason) blocked(`the hub's refusal of ${handle}'s answer has no words in its remediation, so no card could say why in them: ${JSON.stringify(error).slice(0, 300)}`);
  return { at: held.replied!, remediation, reason };
}

let compiled: Promise<string> | undefined;
export function watchBin(): Promise<string> {
  compiled ??= (async () => {
    if (process.platform !== 'darwin') blocked(`the app draws on macOS only; this is ${process.platform}`);
    mkdirSync(BIN, { recursive: true });
    const source = join(SUITE, 'watch.swift');
    const out = join(BIN, `watch-${createHash('sha256').update(readFileSync(source)).digest('hex').slice(0, 12)}`);
    if (!existsSync(out)) {
      const r = await run('swiftc', ['-O', '-module-cache-path', join(BIN, 'swift-cache'), source, '-o', out], { timeoutMs: 10 * MINUTE });
      if (r.code !== 0) blocked(`watch.swift didn't compile: ${r.stderr.slice(-400)}`);
    }
    return out;
  })();
  return compiled;
}

export interface Reading { at: number; prev: number; card: string | null; words: string[] }
export interface CardWatch { readings: Reading[]; stop(): Promise<Reading[]> }

export async function watchTheCard(pid: number, page: string, mostMs: number): Promise<CardWatch> {
  const child = spawn(await watchBin(), [String(pid), page, String(mostMs)], { stdio: ['ignore', 'pipe', 'pipe'] });
  own(child.pid);
  const readings: Reading[] = [];
  let buffer = '';
  let err = '';
  child.stdout!.setEncoding('utf8').on('data', (d: string) => {
    buffer += d;
    for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
      readings.push(JSON.parse(buffer.slice(0, i)) as Reading);
      buffer = buffer.slice(i + 1);
    }
  });
  child.stderr!.setEncoding('utf8').on('data', (d: string) => { err += d; });
  const exited = new Promise<number | null>((resolve) => child.on('exit', (code) => resolve(code)));
  return {
    readings,
    stop: async () => {
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM');
      const code = await exited;
      if (code !== null && code !== 0) blocked(`the watch of ${page} exited ${code}: ${err.slice(-300)}`);
      return readings;
    },
  };
}

export async function theCardIsWatched(watch: CardWatch, page: string, ms = 30_000): Promise<void> {
  const by = Date.now() + ms;
  while (!watch.readings.some((r) => r.card !== null) && Date.now() < by) await sleep(50);
  if (!watch.readings.some((r) => r.card !== null)) blocked(`the watch read no question-card on ${page} in ${ms / 1000} s`);
}
