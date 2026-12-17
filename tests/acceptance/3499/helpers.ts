import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';
import { lane, listedIn, REPO, tail, type Dump, type LaneRun } from '../1348/helpers.ts';

export { REPO, tail, type Dump, type LaneRun };

export const AC1 = 'AC1 #3499.9cbe0244';
export const AC2 = 'AC2 #3499.a7c95d0f';
export const AC3 = 'AC3 #3499.ad6c4f05';
export const AC4 = 'AC4 #3499.92e8d4c4';
export const AC5 = 'AC5 #3499.80a200f6';

export const SUITE = fileURLToPath(new URL('./', import.meta.url));
export const LIST = 'contracts/plain-words.json';
export const CHECK = 'scripts/plain-words-check.mjs';
export const MERGE_BASE = 'acee732048b286302de1f8b6ba50faf7c7828dee';
export const KEPT = ['issue', 'landed', 'verdict', 'session'] as const;
export const DETAIL = ['attempt', 'milestone', 'epic'] as const;

export const PLANT = {
  mergeBaseCard: 'merge-base-taste-card',
  pageAttempt: 'page-line-attempt',
  sessionPageAttempt: 'session-page-line-attempt',
  cardMilestone: 'card-line-milestone',
  cardTitle: 'card-line-version',
} as const;

export const MERGE_BASE_WORDS = 'starts another attempt';
export const ATTEMPT_LINE = 'attempt 2 started';
export const MILESTONE_LINE = 'Milestone: Version 1';
export const TITLE_LINE = 'Version 1';

export const LANE_WAIT_MS = 18 * 60_000;
export const CHECK_WAIT_MS = 2 * 60_000;
const SHOWN_ENV = 'DA3499_SHOWN';
const PLAIN = ['card', 'page', 'notification', 'end_notice', 'deep'];

export type List = { words: Record<string, string>; detail_only: Record<string, string> };

export function list(): List {
  const file = join(REPO, LIST);
  expect(existsSync(file), `${LIST} is not there`).toBe(true);
  const read = JSON.parse(readFileSync(file, 'utf8')) as { words?: unknown; detail_only?: unknown };
  expect(read.words, `${LIST} holds no "words" object`).toBeTypeOf('object');
  expect(read.detail_only, `${LIST} holds no "detail_only" object: no word that stays on detail views, with what a plain surface says instead`).toBeTypeOf('object');
  const detail = read.detail_only as Record<string, unknown>;
  for (const word of DETAIL) {
    expect(typeof detail[word] === 'string' && (detail[word] as string).trim() !== '', `${LIST}'s "detail_only" gives "${word}" no words for what a plain surface says instead`).toBe(true);
  }
  return read as List;
}

export function onMac(): void {
  if (process.platform !== 'darwin') throw Error(`BLOCKED: the lane draws its run in the replica, on macOS only; this is ${process.platform}`);
}

export async function run(plant?: string): Promise<LaneRun> {
  onMac();
  return lane(plant);
}

export const on = (dump: Dump, surface: string): string[] => dump.shown.filter((item) => item.surface === surface).map((item) => item.text);
export const onPlain = (dump: Dump): string[] => dump.shown.filter((item) => PLAIN.includes(item.surface)).map((item) => item.text);
export const naming = (output: string, text: string, also = ''): string[] =>
  output.split('\n').filter((line) => line.includes(text) && line.replace(text, '').includes(also));
export const held = (text: string, words: Record<string, string>): string[] => listedIn(text, words);

export function show(name: string, run: LaneRun, notes: string[]): void {
  const text = [
    `lane exit status: ${run.status}`,
    ...notes,
    `card strings: ${JSON.stringify(on(run.dump, 'card'))}`,
    '----- lane output -----',
    run.output.trim(),
    '',
  ].join('\n');
  const dir = shownDir();
  writeFileSync(join(dir, `${name}.txt`), text);
  console.log(`----- shown run: ${name}, at ${join(dir, `${name}.txt`)} -----\n${text}`);
}

export function shownDir(): string {
  const kept = process.env[SHOWN_ENV];
  const dir = kept ?? join(tmpdir(), 'da3499-shown');
  mkdirSync(dir, { recursive: true });
  return dir;
}

export function check(listFile: string): { status: number | null; output: string } {
  const ran = spawnSync(process.execPath, [CHECK, '--list', listFile], { cwd: REPO, encoding: 'utf8', timeout: CHECK_WAIT_MS }); // deadline: the list's check reads one file, and a hang fails here
  return { status: ran.status, output: `${ran.stdout ?? ''}\n${ran.stderr ?? ''}${ran.error ? `\n${ran.error.message}` : ''}` };
}

export function planted(edit: (list: Record<string, Record<string, unknown>>) => void): { file: string; done: () => void } {
  const dir = mkdtempSync(join(tmpdir(), 'da3499-list-'));
  const file = join(dir, 'plain-words.json');
  const copy = JSON.parse(readFileSync(join(REPO, LIST), 'utf8')) as Record<string, Record<string, unknown>>;
  edit(copy);
  writeFileSync(file, JSON.stringify(copy, null, 2));
  return { file, done: () => rmSync(dir, { recursive: true, force: true }) };
}

export function atMergeBase(path: string): string {
  const ran = spawnSync('git', ['show', `${MERGE_BASE}:${path}`], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: CHECK_WAIT_MS }); // deadline: git reads one object, and a hang fails here
  if (ran.status !== 0) throw Error(`BLOCKED: git can't read ${path} at the merge base ${MERGE_BASE}: ${(ran.stderr ?? '').trim()}`);
  return ran.stdout;
}

export function unchangedSince(folder: string): string {
  const ran = spawnSync('git', ['diff', '--stat', MERGE_BASE, '--', folder], { cwd: REPO, encoding: 'utf8', timeout: CHECK_WAIT_MS }); // deadline: git compares one folder, and a hang fails here
  if (ran.status !== 0) throw Error(`BLOCKED: git can't compare ${folder} with the merge base ${MERGE_BASE}: ${(ran.stderr ?? '').trim()}`);
  return ran.stdout.trim();
}

export const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');

export type Taste = { verdict?: string | null; who?: string | null; when?: string | null; files?: Record<string, string>; note?: string };

export function tasteReading(taste: Taste, got: Record<string, string>): { inconclusive?: string; fails?: string } {
  if (typeof taste.verdict !== 'string') return { inconclusive: 'no taste call is recorded on the card\'s line, before and after (TASTE.json holds none)' };
  if (!taste.who || !taste.when) return { inconclusive: 'the taste call names no one or no time' };
  const sorted = (files: Record<string, string>) => JSON.stringify(Object.entries(files).sort());
  if (sorted(taste.files ?? {}) !== sorted(got)) return { inconclusive: `the recorded taste call was made on other files than this run's: ${JSON.stringify(got)}` };
  if (taste.verdict !== 'reads_right') return { fails: `the recorded taste call says the card's line doesn't read right: ${taste.note ?? ''}` };
  return {};
}
