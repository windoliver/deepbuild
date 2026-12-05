import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import fc from 'fast-check';
import { afterAll, expect, it } from 'vitest';
import { openEvidenceStore, scrubText } from '@deepbuild/evidence';

const AC = '#4579.bd24f0d1';
const WINDOW = 256 * 1024;
const ENV_VALUE = 'Qx8vN2mL5pR7tY1wZ4cB6dF9';
const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const HELD_CHARS = [...'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789+/=@:&?%'];
const root = mkdtempSync(join(tmpdir(), 'ac4579-window-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));
const license = { name: 'CC0-1.0', allows: [] };
const armor = (edge: string) => `-----${edge} RSA ${'PRIVATE'} KEY-----`;
const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

type Form = 'raw' | 'base64' | 'base64url' | 'url' | 'env' | 'pem' | 'json-lines' | 'json-inline';
const FORMS: Form[] = ['raw', 'base64', 'base64url', 'url', 'env', 'pem', 'json-lines', 'json-inline'];

function pemBody(seed: number): string {
  const lines: string[] = [];
  for (let line = 0, x = seed; line < 26; line++) {
    let text = '';
    for (let c = 0; c < 64; c++) { x = (Math.imul(x, 1103515245) + 12345) >>> 0; text += BASE64[x % 64]; }
    lines.push(text);
  }
  return lines.join('\n');
}

function secretOf(form: Form, held: string, seed: number): string {
  if (form === 'raw') return `step: token ${held} accepted\n`;
  if (form === 'base64') return `auth header ${Buffer.from(held).toString('base64')} sent\n`;
  if (form === 'base64url') return `cookie ${Buffer.from(held).toString('base64url')} set\n`;
  if (form === 'url') return `GET /callback?code=${encodeURIComponent(held)}&state=1 200\n`;
  if (form === 'env') return `deploy: API_TOKEN=${ENV_VALUE} exported\n`;
  if (form === 'pem') return `${armor('BEGIN')}\n${pemBody(seed)}\n${armor('END')}\n`;
  if (form === 'json-lines') return `{\n  "user": "ci",\n  "password": "hunter-${seed.toString(36)}-correct-horse",\n  "region": "eu"\n}\n`;
  return `{"client_id": "app", "client_secret": "s3cr3t${seed.toString(36)}Value0123456789", "n": 1}\n`;
}

function fillerOf(length: number, from: number): string {
  let text = '';
  for (let i = from; ; i++) {
    const line = `step ${i}: compiled module m${(Math.imul(i, 2654435761) >>> 0).toString(36)} in ${i % 97} ms\n`;
    if (text.length + line.length > length) break;
    text += line;
  }
  const left = length - text.length;
  return left ? `${text}${'.'.repeat(left - 1)}\n` : text;
}

interface Placed { form: Form; boundary: number; shift: number; seed: number }

function inputOf(held: string, placed: Placed[]): string {
  let text = '';
  for (const { form, boundary, shift, seed } of [...placed].sort((a, b) => a.boundary * WINDOW + a.shift - (b.boundary * WINDOW + b.shift))) {
    const start = boundary * WINDOW + shift;
    if (start > text.length) text += fillerOf(start - text.length, text.length);
    text += secretOf(form, held, seed);
  }
  return text + fillerOf(WINDOW / 2, text.length);
}

function cutsOf(bytes: Buffer, points: number[]): Buffer[] {
  const at = [...new Set(points.map((p) => p % bytes.length).filter((p) => p > 0))].sort((a, b) => a - b);
  return [0, ...at].map((from, i) => bytes.subarray(from, at[i] ?? bytes.length));
}

const heldValue = fc.string({ unit: fc.constantFrom(...HELD_CHARS), minLength: 16, maxLength: 32 });
const placement = fc.record({ form: fc.constantFrom(...FORMS), boundary: fc.integer({ min: 1, max: 3 }), shift: fc.integer({ min: -4096, max: 512 }), seed: fc.integer({ min: 1, max: 2 ** 30 }) });
const placements = fc.array(placement, { minLength: 2, maxLength: 8 });
const writePoints = fc.oneof(fc.array(fc.nat(), { maxLength: 6 }), fc.array(fc.nat(), { minLength: 40, maxLength: 200 }));

interface Stored { sha256: string; bytes: Buffer }
interface Sink { write(chunk: Uint8Array): Promise<void>; close(): Promise<Stored> }
type Run = { held: string[]; env: Record<string, string> };

function storedEqualsWholeScrub(sinkFor: (run: Run) => Sink) {
  return fc.asyncProperty(heldValue, placements, writePoints, async (held, placed, points) => {
    const run = { held: [held], env: { CI: 'true', API_TOKEN: ENV_VALUE } };
    const input = inputOf(held, placed);
    const expected = Buffer.from(scrubText(input, run), 'utf8');
    const sink = sinkFor(run);
    for (const piece of cutsOf(Buffer.from(input, 'utf8'), points)) await sink.write(piece);
    const stored = await sink.close();
    expect(stored.sha256, 'the stored SHA-256 is that of scrubText of the whole input').toBe(sha256(expected));
    expect(stored.bytes.equals(expected), `the stored bytes equal scrubText of the whole input; first difference at byte ${[...expected].findIndex((b, i) => stored.bytes[i] !== b)}`).toBe(true);
  });
}

async function storeTextSinks(): Promise<(run: Run) => Sink> {
  const store = await openEvidenceStore({ root });
  const writer = store.connect({ role: 'deepbuild', via: 'job' });
  return (run) => {
    const sink = writer.text({ kind: 'log', source: 'ac4579', redaction: 'complete', license, run });
    return {
      write: (chunk) => sink.write(chunk),
      async close() {
        const result = await sink.close();
        if (result.status !== 'stored') throw Error(`the text sink refused the input: ${result.reason}`);
        return { sha256: result.evidence.sha256, bytes: Buffer.from(await store.read(result.evidence.sha256)) };
      },
    };
  };
}

it(`${AC} the store's windowed text() sink stores the same bytes and SHA-256 as scrubText of the whole input for every way of cutting it into writes, with held values, base64 and URL forms, multi-line private keys and JSON secret fields straddling window and write boundaries`, async () => {
  await fc.assert(storedEqualsWholeScrub(await storeTextSinks()), { numRuns: 30, seed: 0x4579 });
}, 120_000);

function windowsScrubbedAloneWithoutCarry(run: Run): Sink {
  const chunks: Buffer[] = [];
  return {
    async write(chunk) { chunks.push(Buffer.from(chunk)); },
    async close() {
      const whole = Buffer.concat(chunks);
      const windows: Buffer[] = [];
      for (let at = 0; at < whole.length; at += WINDOW) windows.push(Buffer.from(scrubText(whole.subarray(at, at + WINDOW).toString('latin1'), run), 'latin1'));
      const bytes = Buffer.concat(windows);
      return { sha256: sha256(bytes), bytes };
    },
  };
}

it(`${AC} a planted sink that scrubs each 256 KiB window alone, with no carry across windows, fails the same property`, async () => {
  const found = await fc.check(storedEqualsWholeScrub(windowsScrubbedAloneWithoutCarry), { numRuns: 30, seed: 0x4579, endOnFailure: true });
  expect(found.failed, 'the property finds an input whose windows scrubbed alone differ from scrubText of the whole input').toBe(true);
}, 120_000);
