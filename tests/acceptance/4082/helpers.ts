import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, beforeEach, expect } from 'vitest';

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const TEXT_BIN = join(REPO, 'target', 'debug', process.platform === 'win32' ? 'deep-text.exe' : 'deep-text');
export const AC = { 1: 'AC1 #4082.b4bf1d6d', 2: 'AC2 #4082.60aa6582' } as const;
export const TIMEOUT = 600_000;

export const ISSUE_TEXT = "The Join was refused. refused the relay 127.0.0.1:54146: its hello allows frames of 4096 bytes, and this piece needs 16454, a frame's and a message's headers and the largest entry its text control essay can make";
export const ISSUE_WIDTH = 488;
export const PLANT = 'cuts_wrapped_label';
export const WIDE_WORD = 'Pneumonoultramicroscopicsilicovolcanoconiosis';
export const WIDE_WORD_BOX = 120;
export const ELLIPSIS = '…';

export interface Reply { shown: string; width: number; lines: number }
type Input = Record<string, unknown>;

function buildTextBin(): string {
  const run = spawnSync('cargo', ['build', '--locked', '--bin', 'deep-text'], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (run.error) return `cargo could not run: ${run.error.message}`;
  if (run.status === 0) return '';
  return `cargo build --locked --bin deep-text failed:\n${run.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished/.test(l)).join('\n')}`;
}

export function useTextBin(): void {
  let error = '';
  beforeAll(() => { error = buildTextBin(); }, 7_200_000);
  beforeEach(() => { expect(error, 'deep-text builds').toBe(''); });
}

export const labelAt = (text: string, width?: number, extra: Input = {}): Input => ({ text, ...(width === undefined ? {} : { box: { w: width } }), run: true, ...extra });

export function shapeAll(inputs: readonly Input[], planted?: string): Reply[] {
  const args = ['shape', ...(planted ? ['--planted', planted] : [])];
  const name = `deep-text ${args.join(' ')}`;
  const run = spawnSync(TEXT_BIN, args, { cwd: REPO, input: `${inputs.map((i) => JSON.stringify(i)).join('\n')}\n`, encoding: 'utf8', timeout: 300_000, killSignal: 'SIGKILL' });
  if (run.error) throw Error(`${name}: ${run.error.message}`);
  expect(run.status, `${name} exits 0; stdout: ${run.stdout.slice(0, 600)}; stderr: ${run.stderr.slice(-2000)}`).toBe(0);
  const lines = run.stdout.split('\n').filter((line) => line !== '');
  expect(lines.length, `${name}: one reply line per input line`).toBe(inputs.length);
  return lines.map((line, i) => {
    const reply = JSON.parse(line) as { ok?: unknown; shown?: unknown; width?: unknown; run?: { lines?: unknown } };
    const what = `${name}, reply ${i + 1}`;
    expect(reply.ok, `${what} is ok: ${line.slice(0, 600)}`).toBe(true);
    expect(typeof reply.shown, `${what} has its shown text`).toBe('string');
    expect(typeof reply.width === 'number' && Number.isFinite(reply.width), `${what} has a finite width`).toBe(true);
    expect(Number.isInteger(reply.run?.lines), `${what} has its run's line count`).toBe(true);
    return { shown: reply.shown as string, width: reply.width as number, lines: reply.run!.lines as number };
  });
}

export function wordsMissing(text: string, shown: string): string[] {
  const missing: string[] = [];
  let at = 0;
  for (const word of text.split(/\s+/).filter((w) => w !== '')) {
    const found = shown.indexOf(word, at);
    if (found === -1) missing.push(word);
    else at = found + word.length;
  }
  return missing;
}

export function cutWrappedFailures(text: string, width: number, wrapped: Reply, unwrapped: Reply): string[] {
  const failures: string[] = [];
  const named = JSON.stringify(text);
  const missing = wordsMissing(text, wrapped.shown);
  if (wrapped.shown.includes(ELLIPSIS)) failures.push(`${named} at width ${width} with no line limit was ellipsized: it shows ${JSON.stringify(wrapped.shown)}`);
  if (missing.length > 0) failures.push(`${named} at width ${width} with no line limit lost ${missing.length} of its words: ${missing.map((w) => JSON.stringify(w)).join(', ')}`);
  if (wrapped.shown !== text) failures.push(`${named} at width ${width} with no line limit isn't shown as written: it shows ${JSON.stringify(wrapped.shown)}`);
  const needed = Math.ceil(unwrapped.width / width);
  if (wrapped.lines < needed) failures.push(`${named} at width ${width} took ${wrapped.lines} lines, fewer than the ${needed} its unwrapped width of ${unwrapped.width} px needs`);
  return failures;
}

export function uncutWordFailures(word: string, width: number, reply: Reply): string[] {
  const failures: string[] = [];
  const named = JSON.stringify(word);
  if (!reply.shown.endsWith(ELLIPSIS)) failures.push(`${named}, one word wider than its box of ${width} px, wasn't cut with an ellipsis: it shows ${JSON.stringify(reply.shown)}`);
  else if (!word.startsWith(reply.shown.slice(0, -ELLIPSIS.length))) failures.push(`${named} at width ${width} shows ${JSON.stringify(reply.shown)}, which isn't the word's start and an ellipsis`);
  if (reply.width > width + 0.01) failures.push(`${named} at width ${width} draws ${reply.width} px wide, past its box`);
  return failures;
}
