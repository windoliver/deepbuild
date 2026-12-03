import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import fc from 'fast-check';
import { Digest as RealDigest, type DigestState } from '../../../packages/evidence/src/digest.ts';
import { continueDigest as realContinueDigest } from '../../../packages/evidence/src/continuation.ts';
import { Digest as ReferenceDigest } from './fixtures/reference/digest.ts';
import { continueDigest as referenceContinueDigest } from './fixtures/reference/continuation.ts';
import { Digest as PlantedDigest } from './fixtures/planted/resume-drops-tail/digest.ts';
import { continueDigest as plantedContinueDigest } from './fixtures/planted/resume-drops-tail/continuation.ts';

export const AC = { 1: 'AC1 #4482.50d5ddaa', 2: 'AC2 #4482.3808c26d' } as const;
export const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
export const HERE = fileURLToPath(new URL('./', import.meta.url));

interface Hasher { update(bytes: Uint8Array): unknown; state(): DigestState; hex(): string }
export interface Sha256 {
  Digest: new (state?: DigestState) => Hasher;
  continueDigest(state: DigestState | undefined, bytes: AsyncIterable<Uint8Array>): Promise<{ state: DigestState; sha256: string }>;
}
export const REAL: Sha256 = { Digest: RealDigest, continueDigest: realContinueDigest };
export const REFERENCE: Sha256 = { Digest: ReferenceDigest, continueDigest: referenceContinueDigest };
export const PLANTED: Sha256 = { Digest: PlantedDigest, continueDigest: plantedContinueDigest };

const show = (x: unknown) => JSON.stringify(x);
const sameState = (a: DigestState, b: DigestState) => show({ words: a.words, bytes: a.bytes, tail: a.tail }) === show({ words: b.words, bytes: b.bytes, tail: b.tail });
const roundTrip = (state: DigestState): DigestState => JSON.parse(JSON.stringify(state)) as DigestState;
const nodeHex = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

export function seededBytes(size: number, seed: number): Buffer {
  const bytes = Buffer.alloc(size);
  let x = seed | 1;
  for (let i = 0; i < size; i++) { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; bytes[i] = x & 0xff; }
  return bytes;
}

interface Case { bytes: Buffer; chunks: Buffer[]; resumes: boolean[] }
const caseArbitrary = fc.record({
  size: fc.oneof(fc.nat({ max: 200 }), fc.nat({ max: 5000 }), fc.integer({ min: 60_000, max: 300_000 })),
  seed: fc.integer(),
  cuts: fc.array(fc.oneof(fc.double({ min: 0, max: 1, noNaN: true }), fc.nat({ max: 80 }).map((k) => -k)), { maxLength: 12 }),
  resumes: fc.array(fc.boolean(), { minLength: 13, maxLength: 13 }),
}).map(({ size, seed, cuts, resumes }): Case => {
  const bytes = seededBytes(size, seed);
  const offsets = cuts.map((c) => Math.min(size, c <= 0 ? -c * 64 : Math.floor(c * size))).sort((a, b) => a - b);
  const edges = [0, ...offsets, size];
  return { bytes, chunks: edges.slice(1).map((end, i) => bytes.subarray(edges[i]!, end)), resumes };
});

export function digestMismatch(impl: Sha256, { bytes, chunks, resumes }: Case): string | undefined {
  const want = new ReferenceDigest();
  let got = new impl.Digest();
  let at = 0;
  for (const [i, chunk] of chunks.entries()) {
    want.update(chunk); got.update(chunk); at += chunk.length;
    if (!resumes[i]) continue;
    const state = roundTrip(got.state());
    if (!sameState(state, want.state())) return `state() after ${at} B is ${show(state)}, not ${show(want.state())}`;
    got = new impl.Digest(state);
    if (got.hex() !== want.hex()) return `hex() of the state resumed after ${at} B is ${got.hex()}, not ${want.hex()}`;
  }
  if (!sameState(got.state(), want.state())) return `state() after all ${at} B is ${show(got.state())}, not ${show(want.state())}`;
  if (got.hex() !== nodeHex(bytes)) return `hex() over ${at} B in ${chunks.length} chunks is ${got.hex()}, not ${nodeHex(bytes)}`;
  return undefined;
}

async function* each(chunks: readonly Uint8Array[]): AsyncGenerator<Uint8Array> { for (const chunk of chunks) yield chunk; }

export async function continuedMismatch(impl: Sha256, { bytes, chunks, resumes }: Case): Promise<string | undefined> {
  const want = new ReferenceDigest();
  let state: DigestState | undefined;
  let segment: Buffer[] = [];
  let at = 0;
  for (const [i, chunk] of chunks.entries()) {
    segment.push(chunk);
    if (!resumes[i] && i < chunks.length - 1) continue;
    const got = await impl.continueDigest(state, each(segment));
    for (const part of segment) { want.update(part); at += part.length; }
    if (!sameState(got.state, want.state())) return `continueDigest's state after ${at} B is ${show(got.state)}, not ${show(want.state())}`;
    if (got.sha256 !== want.hex()) return `continueDigest's sha256 after ${at} B is ${got.sha256}, not ${want.hex()}`;
    state = roundTrip(got.state);
    segment = [];
  }
  if (state && want.hex() !== nodeHex(bytes)) return `the reference hex over ${at} B is not node:crypto's`;
  return undefined;
}

export function largeCase(): Case {
  const bytes = seededBytes(9 * 1024 * 1024 + 37, 4482);
  const chunks: Buffer[] = [];
  for (let at = 0; at < bytes.length; at += 65_536) chunks.push(bytes.subarray(at, at + 65_536));
  const resumes = chunks.map((_, i) => i === 70);
  chunks.splice(71, 1, chunks[71]!.subarray(0, 1001), chunks[71]!.subarray(1001));
  resumes.splice(71, 0, true);
  return { bytes, chunks, resumes };
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

export async function equalityProblems(impl: Sha256): Promise<string[]> {
  const problems: string[] = [];
  const digest = fc.check(fc.property(caseArbitrary, (c) => { const m = digestMismatch(impl, c); if (m) throw Error(m); }), { seed: 4482, numRuns: 400, endOnFailure: true });
  if (digest.failed) problems.push(`Digest: ${messageOf(digest.errorInstance)}`);
  const continued = await fc.check(fc.asyncProperty(caseArbitrary, async (c) => { const m = await continuedMismatch(impl, c); if (m) throw Error(m); }), { seed: 4482, numRuns: 60, endOnFailure: true });
  const large = continued.failed ? undefined : await continuedMismatch(impl, largeCase()).catch(messageOf);
  if (continued.failed) problems.push(`continueDigest: ${messageOf(continued.errorInstance)}`);
  else if (large) problems.push(`continueDigest: over 9 MiB, ${large}`);
  return problems;
}

export interface NativeHelper { pid: number; name: string; cpuSeconds: number }
export interface DriverReading {
  side: 'real' | 'reference';
  bytes: number;
  chunk: number;
  passes: number[];
  p50Ms: number;
  mbps: number;
  wrong: number;
  helpers: { afterWarmup: NativeHelper[]; afterPasses: NativeHelper[] };
  load: number[];
  cores: number;
  model: string;
}

export function runDriver(side: 'real' | 'reference'): DriverReading {
  const run = spawnSync(process.execPath, [`${HERE}fixtures/driver.ts`, side], { cwd: ROOT, encoding: 'utf8', timeout: 240_000 });
  const line = run.stdout.trim().split('\n').at(-1) ?? '';
  try { return JSON.parse(line) as DriverReading; } catch { throw Error(`the ${side} driver printed no reading (exit ${run.status}, signal ${run.signal}): ${run.stderr.slice(-2000)}`); }
}

export function helpersServingThePasses(reading: DriverReading): NativeHelper[] {
  return reading.helpers.afterPasses.filter((after) => reading.helpers.afterWarmup.some((before) => before.pid === after.pid && after.cpuSeconds > before.cpuSeconds));
}

export const REFERENCE_MACS = ['Mac15,7', 'Mac15,12', 'Mac17,10', 'Mac18,1'];

export function whyOnlyAReading(readings: readonly DriverReading[]): string | undefined {
  const model = readings[0]!.model;
  if (!REFERENCE_MACS.includes(model)) return `${model || process.platform} is not a reference Mac`;
  const peak = Math.max(...readings.flatMap((r) => r.load));
  if (peak > readings[0]!.cores) return `the 1-minute load reached ${peak.toFixed(2)} on ${readings[0]!.cores} cores`;
  return undefined;
}
