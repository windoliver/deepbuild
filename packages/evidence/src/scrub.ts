import { MessageChannel, receiveMessageOnPort, Worker, type MessagePort } from 'node:worker_threads';
import { helperPath } from './helper.js';
import { loadRules } from './patterns.js';

export interface Run { env?: Readonly<Record<string, string>>; held?: readonly string[] }

const SECRET_NAME = /TOKEN|KEY|SECRET|PASSWORD|AUTH/i;
const MULTILINE_WINDOW = 65_536;
const FIRST_SIZE = 1 << 20;
const LEAST_WAIT_MS = 30_000;
const SLOWEST_BYTES_PER_MS = 8;
const FINAL = { false: 'f', true: 't', stable: 's', growing: 'g' } as const;

interface Answer { line?: string; length?: number; output?: SharedArrayBuffer; error?: string }
interface Bridge { port: MessagePort; signal: Int32Array<SharedArrayBuffer>; input: SharedArrayBuffer; output: SharedArrayBuffer }
let bridge: Bridge | undefined;

function open(): Bridge {
  const rules = loadRules().map((r) => `${r.group}\t${r.multiline ? 1 : 0}\t${r.keywords.join('\x1f')}\t${r.regex}`).join('\n');
  const { port1, port2 } = new MessageChannel();
  const opened = { port: port1, signal: new Int32Array(new SharedArrayBuffer(4)), input: new SharedArrayBuffer(FIRST_SIZE), output: new SharedArrayBuffer(FIRST_SIZE) };
  const worker = new Worker(new URL(import.meta.url.endsWith('.ts') ? './scrub-worker.ts' : './scrub-worker.js', import.meta.url), {
    execArgv: [], workerData: { program: helperPath(), rules, signal: opened.signal, port: port2, input: opened.input, output: opened.output }, transferList: [port2],
  });
  worker.unref();
  port1.unref();
  return opened;
}

export function startScrubber(): void {
  bridge ??= open();
}

function ask(request: string, values: readonly string[], text: string | Uint8Array): { line: string[]; bytes: Buffer } {
  const at = bridge ??= open();
  const encoded = values.map((value) => Buffer.from(value, 'utf8'));
  const head = encoded.reduce((sum, value) => sum + value.length, 0);
  const length = typeof text === 'string' ? Buffer.byteLength(text, 'utf8') : text.length;
  const grown = head + length > at.input.byteLength ? at.input = new SharedArrayBuffer(Math.max(head + length, 2 * at.input.byteLength)) : undefined;
  const view = Buffer.from(at.input, 0, head + length);
  let offset = 0;
  for (const value of encoded) offset += value.copy(view, offset);
  if (typeof text === 'string') view.write(text, offset, 'utf8');
  else view.set(text, offset);
  const header = `scrub ${request} ${encoded.map((value) => value.length).join(',') || '-'} ${length}\n`;
  const limit = LEAST_WAIT_MS + (head + length) / SLOWEST_BYTES_PER_MS;
  Atomics.store(at.signal, 0, 0);
  at.port.postMessage({ header, size: head + length, ...(grown && { input: grown }) });
  if (Atomics.wait(at.signal, 0, 0, limit) === 'timed-out') {
    bridge = undefined;
    at.port.postMessage('stuck');
    throw Error(`deep-evidence gave no answer in ${Math.round(limit / 1000)} s`);
  }
  const answer = receiveMessageOnPort(at.port)?.message as Answer | undefined;
  if (!answer || answer.error !== undefined) throw Error(answer?.error ?? 'deep-evidence gave no answer');
  if (answer.output) at.output = answer.output;
  return { line: answer.line!.split(' '), bytes: Buffer.from(at.output, 0, answer.length) };
}

/** The values a run's output is scrubbed of: what the hub holds, and the env values that look secret. */
export function scrubList(run: Run | undefined): string[] {
  const values = [...(run?.held ?? [])];
  for (const [name, value] of Object.entries(run?.env ?? {})) {
    const longWord = /^\S{16,}$/.test(value) && !value.split(':').every((part) => part.includes('/'));
    if (value && (SECRET_NAME.test(name) || longWord || !scrub(Buffer.from(value), []).equals(Buffer.from(value)))) values.push(value);
  }
  return values.filter(Boolean);
}

/** Scrubs bytes by value, in every printed form, and then, unless `patterns` is false, by pattern. */
export function scrub(text: string | Uint8Array, values: readonly string[], patterns = true): Buffer {
  return ask(`${patterns ? 'text' : 'values'} 0 f 0`, values, text).bytes;
}

/** How far a multi-line match reaches: what a cut looks ahead by, and what a continued copy reads again before its end. */
export const scrubReach = (values: readonly string[]): number => Math.max(MULTILINE_WINDOW, ...values.map((v) => Buffer.byteLength(v) * 3));

/**
 * A complete-line prefix whose masks do not cross the cut. Lookahead keeps multi-line rules and held values whole;
 * field masks can extend beyond that window, so an unfinished one keeps its opening line until more text arrives.
 * `end` is a byte offset in the UTF-8 input. Zero asks the caller for more complete lines, never an unsafe cut.
 * The first `from` bytes are whole lines an earlier pass copied, here as context: `bytes` and `matches` start after
 * them, and the result is `stale` when the text after them changes how they scrub, so nothing can be appended.
 */
export function scrubPrefix(text: Buffer, values: readonly string[], target: number, final: boolean | 'stable' | 'growing', from = 0): { end: number; bytes: Buffer; continuable: boolean; stale?: true; matches: { at: number; match: string; field: boolean }[] } {
  const { line: [, end, continuable, stale, ...found], bytes } = ask(`prefix ${Math.min(target, Number.MAX_SAFE_INTEGER)} ${FINAL[`${final}`]} ${from}`, values, text);
  const matches = found.map((entry) => {
    const [at, length, field] = entry.split(':').map(Number) as [number, number, number];
    return { at, match: text.toString('utf8', from + at, from + at + length), field: field === 1 };
  });
  return { end: Number(end), bytes: Buffer.from(bytes), continuable: continuable === '1', matches, ...(stale === '1' && { stale: true as const }) };
}

/** Each pattern rule's match in `text`, in order and once, as printed, and whether a field rule's mask covers part of it too. */
export function patternMatches(text: Buffer): [match: Buffer, field: boolean][] {
  return ask('matches 0 f 0', [], text).line.slice(1).map((entry) => {
    const [at, length, field] = entry.split(':').map(Number) as [number, number, number];
    return [text.subarray(at, at + length), field === 1];
  });
}
