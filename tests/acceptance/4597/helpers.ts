import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as real from '../../../packages/evidence/src/scrubbing.ts';
import * as reference from './fixtures/reference/scrubbing.ts';
import * as planted from './fixtures/planted/drops-base64-offset-2/scrubbing.ts';

export const AC = { 1: 'AC1 #4597.6607cf3f', 2: 'AC2 #4597.3808c26d' } as const;
export const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
export const HERE = fileURLToPath(new URL('./', import.meta.url));

export type Scrubber = Pick<typeof reference, 'scrubText' | 'scrubValues' | 'scrubPrefix' | 'patternMatches'>;
export const REAL: Scrubber = real;
export const REFERENCE: Scrubber = reference;
export const PLANTED: Scrubber = planted;

export const CASES = 1000;
export const SEED = 4597;
export const SECRET_BYTES = { min: 16, max: 4096 } as const;
export const FORMS = ['raw', 'url lower hex', 'url upper hex', 'base64 at offset 0', 'base64 at offset 1', 'base64 at offset 2', 'base64url at offset 0', 'base64url at offset 1', 'base64url at offset 2'] as const;
export type Form = (typeof FORMS)[number];
type Final = boolean | 'stable' | 'growing';

export function seededRandom(seed: number): (below: number) => number {
  let x = seed | 1;
  return (below) => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return (x >>> 0) % below; };
}

const UNRESERVED = /[A-Za-z0-9\-_.~]/;
const MULTIBYTE = ['é', 'ß', '一', '🛒'];
const WORDS = ['alpha', 'river', 'stone', 'window', 'garden', 'lamp', 'orbit', 'copper', 'meadow', 'signal', 'harbor', 'violet'];

export function seededSecret(rand: (below: number) => number, bytes: number): string {
  let value = '';
  let size = 0;
  while (size < bytes) {
    const wide = MULTIBYTE[rand(MULTIBYTE.length)]!;
    const char = rand(10) === 0 && size + Buffer.byteLength(wide) <= bytes ? wide : String.fromCharCode(0x20 + rand(95));
    value += char; size += Buffer.byteLength(char);
  }
  return value;
}

export function seededFiller(rand: (below: number) => number, bytes: number): string {
  const words: string[] = [];
  let size = 0;
  while (size < bytes) {
    const word = WORDS[rand(WORDS.length)]!;
    const gap = rand(9) === 0 ? '\n' : ' ';
    words.push(word, gap); size += word.length + 1;
  }
  return words.join('').slice(0, bytes);
}

const urlEncoded = (value: Buffer, upper: boolean) => [...value].map((b) => {
  const c = String.fromCharCode(b);
  if (UNRESERVED.test(c)) return c;
  const hex = b.toString(16).padStart(2, '0');
  return `%${upper ? hex.toUpperCase() : hex}`;
}).join('');
const urlSafe = (b64: string) => b64.replaceAll('+', '-').replaceAll('/', '_');

export function printedForms(value: string): Map<Form, string> {
  const bytes = Buffer.from(value, 'utf8');
  const forms = new Map<Form, string>([['raw', value], ['url lower hex', urlEncoded(bytes, false)], ['url upper hex', urlEncoded(bytes, true)]]);
  for (const lead of [0, 1, 2] as const) {
    const b64 = Buffer.concat([Buffer.alloc(lead), bytes]).toString('base64');
    const core = b64.slice(Math.ceil((8 * lead) / 6), Math.floor((8 * (lead + bytes.length)) / 6));
    forms.set(`base64 at offset ${lead}`, core).set(`base64url at offset ${lead}`, urlSafe(core));
  }
  return forms;
}

export function written(rand: (below: number) => number, value: string, form: Form): string {
  const bytes = Buffer.from(value, 'utf8');
  if (form === 'raw') return value;
  if (form === 'url lower hex' || form === 'url upper hex') return urlEncoded(bytes, form === 'url upper hex');
  const lead = Number(form.at(-1));
  const before = Buffer.from(Array.from({ length: 3 * rand(3) + lead }, () => rand(256)));
  const after = Buffer.from(Array.from({ length: rand(6) }, () => rand(256)));
  const b64 = Buffer.concat([before, bytes, after]).toString('base64');
  return form.startsWith('base64url') ? urlSafe(b64).replace(/=+$/, '') : b64;
}

export function leakedForms(output: string, value: string): Form[] {
  return [...printedForms(value)].filter(([, printed]) => output.includes(printed)).map(([form]) => form);
}

export interface Case { index: number; form: Form; value: string; text: string; without: string; chunks: Buffer[]; target: number; drain: Final }

export function propertyCase(index: number): Case {
  const rand = seededRandom(SEED * 7919 + index);
  const size = index % 10 === 0 ? SECRET_BYTES.min : index % 10 === 1 ? SECRET_BYTES.max : SECRET_BYTES.min + rand(SECRET_BYTES.max - SECRET_BYTES.min + 1);
  const value = seededSecret(rand, size);
  const form = FORMS[index % FORMS.length]!;
  const large = index % 5 === 4;
  const filler = seededFiller(rand, large ? 66_000 + rand(80_000) : rand(6_000));
  const at = rand(filler.length + 1);
  const printed = written(rand, value, form);
  const text = filler.slice(0, at) + printed + filler.slice(at);
  const bytes = Buffer.from(text, 'utf8');
  const start = Buffer.byteLength(filler.slice(0, at));
  const end = start + Buffer.byteLength(printed);
  const cuts = [start + 1 + rand(end - start - 1), ...Array.from({ length: rand(8) }, () => rand(bytes.length + 1))].sort((a, b) => a - b);
  const edges = [0, ...cuts, bytes.length];
  const chunks = edges.slice(1).map((stop, i) => bytes.subarray(edges[i]!, stop));
  const target = large ? 16_384 + rand(49_153) : 1 + rand(4_096);
  const drain = ([true, 'stable', 'growing'] as const)[rand(3)]!;
  return { index, form, value, text, without: filler, chunks, target, drain };
}

const showPrefix = (r: ReturnType<Scrubber['scrubPrefix']>) => JSON.stringify({ ...r, bytes: r.bytes.toString('latin1') });

export function streamed(impl: Scrubber, values: readonly string[], chunks: readonly Buffer[], target: number, drain: Final): { output: string; mismatch?: string } {
  let pending = Buffer.alloc(0);
  const out: Buffer[] = [];
  let calls = 0;
  let mismatch: string | undefined;
  const step = (final: Final): number => {
    calls++;
    const got = impl.scrubPrefix(pending, values, target, final);
    const want = REFERENCE.scrubPrefix(pending, values, target, final);
    if (!mismatch && showPrefix(got) !== showPrefix(want)) mismatch = `scrubPrefix call ${calls} (final ${String(final)}, ${pending.length} B pending) gave end ${got.end}, continuable ${got.continuable}, stale ${got.stale}, ${got.matches.length} matches, ${got.bytes.length} B, not end ${want.end}, continuable ${want.continuable}, stale ${want.stale}, ${want.matches.length} matches, ${want.bytes.length} B`;
    out.push(got.bytes); pending = pending.subarray(got.end);
    return got.end;
  };
  for (const chunk of chunks) {
    pending = Buffer.concat([pending, chunk]);
    while (step(false) > 0 && pending.length);
  }
  let final = drain;
  while (pending.length) {
    if (step(final) > 0) continue;
    if (final === true) return { output: Buffer.concat(out).toString('utf8'), mismatch: mismatch ?? `scrubPrefix call ${calls} with final true didn't advance over ${pending.length} B` };
    final = true;
  }
  return { output: Buffer.concat(out).toString('utf8'), ...(mismatch ? { mismatch } : {}) };
}

export function caseProblem(impl: Scrubber, c: Case): string | undefined {
  const label = `${c.form}: case ${c.index} (${Buffer.byteLength(c.value)} B value, ${Buffer.byteLength(c.text)} B text, ${c.chunks.length} chunks)`;
  const run = { held: [c.value] };
  const stream = streamed(impl, [c.value], c.chunks, c.target, c.drain);
  const outputs: [string, string, string][] = [
    ['scrubText', impl.scrubText(c.text, run), REFERENCE.scrubText(c.text, run)],
    ['scrubValues', impl.scrubValues(c.text, run), REFERENCE.scrubValues(c.text, run)],
    ['the concatenated scrubPrefix parts', stream.output, REFERENCE.scrubText(c.text, run)],
  ];
  for (const [surface, got] of outputs) {
    const leaked = leakedForms(got, c.value);
    if (leaked.length) return `${label}: ${surface} kept the value as ${leaked.join(', ')}`;
  }
  if (stream.mismatch) return `${label}: ${stream.mismatch}`;
  for (const [surface, got, want] of outputs) if (got !== want) return `${label}: ${surface} gave ${got.length} chars that differ from the base's ${want.length}`;
  const matches = JSON.stringify(impl.patternMatches(c.text));
  if (matches !== JSON.stringify(REFERENCE.patternMatches(c.text))) return `${label}: patternMatches gave ${matches.slice(0, 300)}, not the base's`;
  const without = impl.scrubText(c.without, run);
  if (without !== c.without) return `${label}: scrubText changed the same text without the value`;
  return undefined;
}

export function canaryKeys(seed: number): string[] {
  const rand = seededRandom(seed);
  const pick = (alphabet: string, n: number) => Array.from({ length: n }, () => alphabet[rand(alphabet.length)]).join('');
  const upper = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  return [`${'ghp'}_${pick(`${upper}abcdefghijklmnopqrstuvwxyz0123456789`, 36)}`, `${'AK'}IA${pick(`${upper}234567`, 16)}`];
}

export function canaryTranscript(value: string, keys: readonly string[], seed: number): string {
  const rand = seededRandom(seed);
  const lines: string[] = [];
  for (const secret of [...FORMS.map((form) => written(rand, value, form)), ...keys]) {
    lines.push(
      JSON.stringify({ type: 'user', message: { role: 'user', content: `please deploy with ${secret} today` } }),
      JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Bash', input: { command: `curl -s -H 'X-Deploy: ${secret}' https://deploy.example.test/run` } }] } }),
      JSON.stringify({ type: 'user', message: { content: [{ type: 'tool_result', content: `deploying with ${secret}\nok` }] } }),
    );
  }
  return `${lines.join('\n')}\n`;
}

export function canaryProblems(impl: Scrubber): string[] {
  const value = seededSecret(seededRandom(SEED), 48);
  const keys = canaryKeys(SEED + 1);
  const text = canaryTranscript(value, keys, SEED + 2);
  const bytes = Buffer.from(text, 'utf8');
  const rand = seededRandom(SEED + 3);
  const cuts = Array.from({ length: 40 }, () => rand(bytes.length + 1)).sort((a, b) => a - b);
  const edges = [0, ...cuts, bytes.length];
  const stream = streamed(impl, [value], edges.slice(1).map((stop, i) => bytes.subarray(edges[i]!, stop)), 512, 'growing');
  const run = { held: [value] };
  const swept: [string, string, boolean][] = [['scrubText', impl.scrubText(text, run), true], ['scrubValues', impl.scrubValues(text, run), false], ['the concatenated scrubPrefix parts', stream.output, true]];
  const problems: string[] = [];
  for (const [surface, output, byPattern] of swept) {
    for (const form of leakedForms(output, value)) problems.push(`${form}: canary: ${surface} kept the scrub-list value`);
    if (byPattern) for (const key of keys) if (output.includes(key)) problems.push(`raw: canary: ${surface} kept the pattern-shaped key ${key.slice(0, 4)}…`);
  }
  if (impl.scrubText(text, run) !== REFERENCE.scrubText(text, run)) problems.push('canary: scrubText differs from the base\'s');
  if (stream.mismatch) problems.push(`canary: ${stream.mismatch}`);
  else if (stream.output !== REFERENCE.scrubText(text, run)) problems.push('canary: the concatenated scrubPrefix parts differ from the base\'s scrubText');
  return problems;
}

export function scrubProblems(impl: Scrubber): string[] {
  const problems: string[] = [];
  for (let index = 0; index < CASES; index++) {
    const problem = caseProblem(impl, propertyCase(index));
    if (problem) problems.push(problem);
  }
  return [...problems, ...canaryProblems(impl)];
}

export interface NativeHelper { pid: number; name: string; cpuSeconds: number }
export interface DriverReading {
  side: 'real' | 'reference';
  bytes: number;
  passes: number[];
  p50Ms: number;
  mbps: number;
  outputSha256: string;
  leaks: number;
  helpers: { afterWarmup: NativeHelper[]; afterPasses: NativeHelper[] };
  load: number[];
  cores: number;
  model: string;
}

export function runDriver(side: 'real' | 'reference'): DriverReading {
  const run = spawnSync(process.execPath, [`${HERE}fixtures/driver.ts`, side], { cwd: ROOT, encoding: 'utf8', timeout: 300_000, maxBuffer: 64 * 1024 * 1024 });
  const line = run.stdout.trim().split('\n').at(-1) ?? '';
  try { return JSON.parse(line) as DriverReading; } catch { throw Error(`the ${side} driver printed no reading (exit ${run.status}, signal ${run.signal}): ${run.stderr.slice(-2000)}`); }
}

export function helpersServingThePasses(reading: DriverReading): NativeHelper[] {
  return reading.helpers.afterPasses.filter((after) => reading.helpers.afterWarmup.some((before) => before.pid === after.pid && after.cpuSeconds > before.cpuSeconds));
}

export const TIMES_THE_BASE = 15;
export const MB_PER_SECOND = 500;
export const MB_PER_SECOND_MACS = ['Mac15,12', 'Mac17,10'];
export const REFERENCE_MACS = ['Mac15,7', 'Mac15,12', 'Mac17,10', 'Mac18,1'];

export function whyOnlyAReading(readings: readonly DriverReading[]): string | undefined {
  const model = readings[0]!.model;
  if (!REFERENCE_MACS.includes(model)) return `${model || process.platform} is not a reference Mac`;
  const peak = Math.max(...readings.flatMap((r) => r.load));
  if (peak > readings[0]!.cores) return `the 1-minute load reached ${peak.toFixed(2)} on ${readings[0]!.cores} cores`;
  return undefined;
}
