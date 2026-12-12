import { createHash } from 'node:crypto';
import { control } from '../325/helpers.ts';
import {
  answerTo, imageModel, install, modelPackage, openFixture, openWorld, pictureFor, promptOf, show, type Fixture, type Json, type World,
} from '../1446/jobs/helpers.ts';

export { REPO, failsNaming, none } from '../1446/jobs/helpers.ts';

export const AC1 = 'AC1 #1447.7ab57628';
export const TIMEOUT = 3_600_000;
export const STEP_RATE = 60;
export const STEP_NS = 1e9 / STEP_RATE;
export const STEPS = 600;
export const ASK_EVERY = 60;
export const ANSWER_MS = 2000;
export const MODEL = 'lantern-painter';
export const TEMPLATE = 'lantern';
export const ASKING_STEPS = Array.from({ length: STEPS / ASK_EVERY }, (_, i) => i * ASK_EVERY);
const SIZE = 256;
const READS_AT = 0;
const WRITES_AT = 4096;
const SERVICES_AT = 65_536;

const sha256 = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

const uleb = (n: number): number[] => {
  const out: number[] = [];
  do { let b = n & 0x7f; n >>>= 7; if (n) b |= 0x80; out.push(b); } while (n);
  return out;
};
const sleb = (n: number): number[] => {
  const out: number[] = [];
  for (;;) {
    const b = n & 0x7f;
    n >>= 7;
    if ((n === 0 && !(b & 0x40)) || (n === -1 && b & 0x40)) { out.push(b); return out; }
    out.push(b | 0x80);
  }
};
const named = (s: string): number[] => [...uleb(s.length), ...Buffer.from(s, 'utf8')];
const section = (id: number, items: number[][]): number[] => {
  const content = [...uleb(items.length), ...items.flat()];
  return [id, ...uleb(content.length), ...content];
};
const functionBody = (code: number[]): number[] => {
  const b = [0x00, ...code, 0x0b];
  return [...uleb(b.length), ...b];
};
const i32Const = (n: number): number[] => [0x41, ...sleb(n)];
const i64Const = (n: number): number[] => [0x42, ...sleb(n)];
const stepNumber = [0x20, 0x00];
const storeI32 = (at: number, value: number[]): number[] => [...i32Const(at), ...value, 0x36, 0x02, 0x00];
const storeF64 = (at: number, value: number[]): number[] => [...i32Const(at), ...value, 0x39, 0x03, 0x00];

const lampStep = (asks: boolean): number[] => [
  ...storeI32(WRITES_AT, [...stepNumber, 0xa7]),
  ...stepNumber, ...i64Const(ASK_EVERY), 0x82, 0x50, ...i32Const(asks ? 1 : 0), 0x71,
  0x04, 0x40,
  ...storeI32(SERVICES_AT, i32Const(1)),
  ...storeI32(SERVICES_AT + 8, i32Const(0)),
  ...storeI32(SERVICES_AT + 12, i32Const(0)),
  ...storeF64(SERVICES_AT + 16, [...stepNumber, 0xba]),
  0x05,
  ...storeI32(SERVICES_AT, i32Const(0)),
  0x0b,
];

export interface Program { bytes: Buffer; sha: string }
export function lampProgram(asks: boolean): Program {
  const bytes = Buffer.from([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...section(1, [[0x60, 0x01, 0x7e, 0x00]]),
    ...section(3, [[0x00], [0x00]]),
    ...section(5, [[0x01, 0x02, 0x02]]),
    ...section(6, [READS_AT, WRITES_AT, SERVICES_AT].map((at) => [0x7f, 0x00, ...i32Const(at), 0x0b])),
    ...section(7, [
      [...named('memory'), 0x02, 0x00], [...named('reads_at'), 0x03, 0x00], [...named('writes_at'), 0x03, 0x01],
      [...named('services_at'), 0x03, 0x02], [...named('init'), 0x00, 0x00], [...named('step'), 0x00, 0x01],
    ]),
    ...section(10, [functionBody([]), functionBody(lampStep(asks))]),
  ]);
  if (!WebAssembly.validate(bytes)) throw Error(`BLOCKED: this suite's encoder wrote an invalid lamp program (asks: ${asks})`);
  return { bytes, sha: sha256(bytes) };
}

export const FALLBACK = pictureFor('a plain paper lantern, the baked fallback', 0, SIZE, SIZE);
export const templateFor = (play: string): string => `a paper lantern glowing over tile {tile}, play ${play}`;

export function lampPiece(asks: boolean, play: string): Json {
  const program = lampProgram(asks);
  const fallback = sha256(FALLBACK);
  return {
    seed: 1447,
    sources: { [TEMPLATE]: { shape: 'asset' } },
    items: {
      lamp: {
        kind: 'logic@1',
        params: {
          program: program.sha, step_rate: STEP_RATE, reads: [`reading:${TEMPLATE}`], writes: { n: { type: 'i32' } },
          services: { 'gen.ask@1': { max_per_step: 1 } },
          live: { [TEMPLATE]: { template: templateFor(play), slots: { tile: { min: 0, max: 100_000 } }, size: [SIZE, SIZE], per_minute: 600, fallback } },
        },
      },
    },
    assets: { [program.sha]: program.bytes.toString('base64'), [fallback]: FALLBACK.toString('base64') },
  };
}

export interface Live { w: World; fixture: Fixture }
export async function openLive(plant?: string): Promise<Live> {
  const w = await openWorld(plant ? { plant } : {});
  const fixture = await openFixture();
  const installed = await install(w, modelPackage(w, 'test/lantern-painter', [imageModel(MODEL, fixture.endpoint, { concurrent: 8 })]));
  if (!installed.open) throw Error(`BLOCKED: test/lantern-painter, registering ${MODEL} at ${fixture.endpoint}, isn't installed and loaded: ${installed.reason}`);
  fixture.respond = (body) => ({ ...answerTo(body), wait: new Promise((resolve) => setTimeout(resolve, ANSWER_MS)) });
  return { w, fixture };
}

export interface Played { label: string; asks: boolean; reply: Json; ns: number[] }
export async function play(live: Live, asks: boolean, label: string, timeoutMs = 300_000): Promise<Played> {
  const reply = await control(live.w.hub, 'live.play', { piece: lampPiece(asks, label), model: MODEL, steps: STEPS }, timeoutMs);
  const steps: Json[] = Array.isArray(reply.steps) ? reply.steps : [];
  return { label, asks, reply, ns: steps.map((s) => Number(s?.ns)) };
}

const ms = (ns: number): string => (ns / 1e6).toFixed(3);

export function lateSteps(p: Played): string[] {
  if (p.reply.status !== 'done') return [`the play "${p.label}" didn't end done: ${show(p.reply)}`];
  const steps: Json[] = Array.isArray(p.reply.steps) ? p.reply.steps : [];
  return steps.filter((s) => !(Number(s.ns) <= STEP_NS)).map((s) =>
    `step ${String(s.step)} took ${ms(Number(s.ns))} ms, past one step length of ${ms(STEP_NS)} ms at ${STEP_RATE} Hz, so step ${Number(s.step) + 1} of the play "${p.label}" wasn't on time`);
}

export function playFailures(p: Played, fixture: Fixture): string[] {
  const out: string[] = [];
  const r = p.reply;
  if (r.status !== 'done') return [`the play "${p.label}" didn't end done: ${show(r)}`];
  const steps: Json[] = Array.isArray(r.steps) ? r.steps : [];
  const numbered = steps.every((s, i) => s.step === i && Number.isFinite(s.ns) && s.ns > 0);
  if (steps.length !== STEPS || !numbered) out.push(`the play "${p.label}" didn't answer steps 0 to ${STEPS - 1}, each with its ns: ${show(steps.slice(0, 4))}, ${steps.length} in all`);
  const asks: Json[] = Array.isArray(r.asks) ? r.asks : [];
  const requests = asks.map((a) => Number(a.request)).sort((a, b) => a - b);
  const expected = p.asks ? ASKING_STEPS.map((k) => 1 + k) : [];
  if (show(requests) !== show(expected)) out.push(`the play "${p.label}" answered asks for requests ${show(requests)}, not ${show(expected)}, one for each step that asked`);
  if (!p.asks) return out;
  for (const a of asks.filter((x) => x.state === 'ready')) {
    const call = fixture.calls.find((c) => promptOf(c) === a.prompt);
    if (!call || call.sent !== a.sha256) out.push(`request ${String(a.request)}'s ready answer ${String(a.sha256)} isn't the picture the fixture answered, after ${ANSWER_MS} ms, for its prompt ${show(a.prompt)}`);
  }
  const first = asks.find((a) => Number(a.request) === 1);
  if (first?.state !== 'ready') out.push(`step 0's ask, request 1, didn't settle ready in the play "${p.label}" of ${STEPS / STEP_RATE} s, so no answer the fixture held ${ANSWER_MS} ms reached it: ${show(first)}`);
  return out;
}

export function p99(ns: readonly number[]): number {
  const sorted = [...ns].sort((a, b) => a - b);
  return sorted[Math.ceil(0.99 * sorted.length) - 1] ?? Number.NaN;
}
