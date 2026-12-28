import { spawnSync } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { control } from '../../325/helpers.ts';
import {
  REPO, answerTo, failsNaming, imageModel, install, message, modelPackage, none, openFixture, openWorld, pictureFor, promptOf, sha256, show, stored,
  type Call, type Fixture, type Json, type World,
} from '../../1446/jobs/helpers.ts';

export { failsNaming, message, none, promptOf, sha256, show, stored, type Call, type Fixture, type Json, type World };

export const TIMEOUT = 3_600_000;
export const AC = {
  1: 'AC1 #1447.7ab57628', 2: 'AC2 #1447.f19d14e6', 3: 'AC3 #1447.1103e731', 4: 'AC4 #1447.49ee0a4a', 5: 'AC5 #1447.a4f12659', 8: 'AC8 #1447.e4112fce',
} as const;

export const SIZE = 256;
export const ITEM = 'painter';
export const FALLBACK = pictureFor('the baked fallback of the 1447 hub suite', 0, SIZE, SIZE);
export const FALLBACK_SHA = sha256(FALLBACK);

const READS_AT = 0;
const WRITES_AT = 4096;
const SERVICES_AT = 8192;
const MAX_PER_STEP = 1;
const REQUEST_BYTES = 72;
const requestAt = (i: number): number => SERVICES_AT + 8 + REQUEST_BYTES * i;
const resultAt = (i: number): number => SERVICES_AT + 16 + REQUEST_BYTES * MAX_PER_STEP + 8 * i;

export type Slot = string[] | { min: number; max: number };
export interface Template { template: string; slots: Record<string, Slot>; per_minute: number }
export interface Ask { step: number; template: string; values: number[]; shows?: string }
export interface Spec { templates: Record<string, Template>; asks: Ask[]; images?: string[] }

const uleb = (n: number): number[] => { const o: number[] = []; do { let b = n & 0x7f; n >>>= 7; if (n) b |= 0x80; o.push(b); } while (n); return o; };
const sleb = (n: number): number[] => {
  const o: number[] = [];
  for (;;) { const b = n & 0x7f; n >>= 7; if ((n === 0 && !(b & 0x40)) || (n === -1 && (b & 0x40))) { o.push(b); return o; } o.push(b | 0x80); }
};
const name = (s: string): number[] => [...uleb(s.length), ...Buffer.from(s, 'latin1')];
const section = (id: number, body: number[]): number[] => [id, ...uleb(body.length), ...body];
const vec = (items: number[][]): number[] => [...uleb(items.length), ...items.flat()];
const fn = (code: number[]): number[] => { const b = [0x00, ...code, 0x0b]; return [...uleb(b.length), ...b]; };
const i32 = (n: number): number[] => [0x41, ...sleb(n)];
const i64 = (n: number): number[] => [0x42, ...sleb(n)];
const f64 = (v: number): number[] => { const b = Buffer.alloc(8); b.writeDoubleLE(v); return [0x44, ...b]; };
const atStep = (k: number, body: number[]): number[] => [0x20, 0x00, ...i64(k), 0x51, 0x04, 0x40, ...body, 0x0b];
const store32 = (at: number, value: number[]): number[] => [...i32(at), ...value, 0x36, 0x02, 0x00];
const storeF64 = (at: number, v: number): number[] => [...i32(at), ...f64(v), 0x39, 0x03, 0x00];
const load32 = (at: number): number[] => [...i32(at), 0x28, 0x02, 0x00];

export interface Program { bytes: Buffer; sha: string; b64: string }
function encode(step: number[]): Program {
  const globals: [string, number][] = [['reads_at', READS_AT], ['writes_at', WRITES_AT], ['services_at', SERVICES_AT]];
  const bytes = Buffer.from([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...section(1, vec([[0x60, 0x01, 0x7e, 0x00]])),
    ...section(3, vec([[0x00], [0x00]])),
    ...section(5, vec([[0x01, 0x01, 0x01]])),
    ...section(6, vec(globals.map(([, v]) => [0x7f, 0x00, ...i32(v), 0x0b]))),
    ...section(7, vec([[...name('memory'), 0x02, 0x00], ...globals.map(([g], i) => [...name(g), 0x03, ...uleb(i)]), [...name('init'), 0x00, 0x00], [...name('step'), 0x00, 0x01]])),
    ...section(10, vec([fn([]), fn(step)])),
  ]);
  if (!WebAssembly.validate(bytes)) throw Error('BLOCKED: this suite wrote an invalid WebAssembly module');
  return { bytes, sha: sha256(bytes), b64: bytes.toString('base64') };
}

function askingStep(spec: Spec, writes: Record<string, number>): number[] {
  const names = Object.keys(spec.templates);
  const code = [...store32(SERVICES_AT, i32(0))];
  const steps = [...new Set(spec.asks.map((a) => a.step))];
  for (const k of steps) {
    const here = spec.asks.filter((a) => a.step === k);
    code.push(...atStep(k, [
      ...store32(SERVICES_AT, i32(here.length)),
      ...here.flatMap((a, i) => [
        ...store32(requestAt(i), i32(names.indexOf(a.template))),
        ...Array.from({ length: 8 }, (_, j) => storeF64(requestAt(i) + 8 + 8 * j, a.values[j] ?? 0)).flat(),
      ]),
    ]));
  }
  spec.asks.forEach((a, n) => {
    const i = spec.asks.filter((b) => b.step === a.step).indexOf(a);
    const results = WRITES_AT + writes.results! + 8 * n;
    code.push(...atStep(a.step + 1, [
      ...store32(results, load32(resultAt(i))),
      ...store32(results + 4, load32(resultAt(i) + 4)),
      ...(a.shows ? store32(WRITES_AT + writes[a.shows]!, load32(resultAt(i))) : []),
    ]));
  });
  return code;
}

const writesOf = (spec: Spec): Json => ({
  results: { type: 'i32', count: 2 * Math.max(1, spec.asks.length) },
  ...Object.fromEntries((spec.images ?? []).map((id) => [id, { type: 'i32' }])),
});

function pieceWith(spec: Spec, program: Program): Json {
  const names = Object.keys(spec.templates);
  const live = Object.fromEntries(names.map((t) => [t, { ...spec.templates[t], size: [SIZE, SIZE], fallback: FALLBACK_SHA }]));
  const liveOf = (id: string): string => spec.asks.find((a) => a.shows === id)?.template ?? names[0]!;
  return {
    seed: 1447,
    sources: Object.fromEntries(names.map((t) => [t, { shape: 'asset' }])),
    items: {
      [ITEM]: {
        kind: 'logic@1',
        params: {
          program: program.sha, step_rate: 60, reads: names.map((t) => `reading:${t}`), writes: writesOf(spec),
          services: { 'gen.ask@1': { max_per_step: MAX_PER_STEP } }, live,
        },
      },
    },
    assets: { [program.sha]: program.b64, [FALLBACK_SHA]: FALLBACK.toString('base64') },
    ...(spec.images?.length ? { images: Object.fromEntries(spec.images.map((id) => [id, { live: liveOf(id), request: `${ITEM}.${id}` }])) } : {}),
  };
}

export function logicBin(): string {
  const built = ['release', 'debug'].map((p) => join(REPO, 'target', p, 'deep-logic')).filter((p) => existsSync(p));
  if (!built.length) throw Error(`BLOCKED: no deep-logic is built under ${join(REPO, 'target')}; run cargo build --locked --bin deep-logic`);
  return built.sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0]!;
}

export function onLogic(calls: Json[]): Json[] {
  const run = spawnSync(logicBin(), [], { cwd: REPO, input: `${calls.map((c) => JSON.stringify(c)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 600_000 });
  const lines = (run.stdout ?? '').split('\n').filter((l) => l.trim() !== '');
  if (run.status !== 0 || lines.length !== calls.length) throw Error(`deep-logic answered ${lines.length} lines to ${calls.length} calls, exit ${String(run.status)}: ${(run.stdout ?? '').slice(0, 800)} ${(run.stderr ?? '').slice(-800)}`);
  return lines.map((l) => JSON.parse(l) as Json);
}

export function buildPiece(spec: Spec): Json {
  const probe = pieceWith(spec, encode(store32(SERVICES_AT, i32(0))));
  const [checked] = onLogic([{ call: 'check', piece: probe }]);
  const entries = checked?.ok === true ? (checked.items?.[ITEM]?.layout?.entries as Json[] | undefined) : undefined;
  if (!Array.isArray(entries)) throw Error(`deep-logic's check doesn't admit the piece with live templates ${Object.keys(spec.templates).join(', ')}: ${show(checked)}`);
  const writes: Record<string, number> = {};
  for (const w of Object.keys(writesOf(spec))) {
    const e = entries.find((x) => x.region === 'writes' && x.name === w);
    if (!e) throw Error(`deep-logic's layout has no write ${w}: ${show(entries)}`);
    writes[w] = Number(e.offset);
  }
  return pieceWith(spec, encode(askingStep(spec, writes)));
}

export const requestNumber = (step: number, i = 0): number => 1 + i + MAX_PER_STEP * step;

export function fill(t: Template, values: number[]): string {
  const slots = Object.entries(t.slots);
  return t.template.replace(/\{([^{}]+)\}/g, (_, s: string) => {
    const j = slots.findIndex(([k]) => k === s);
    const slot = slots[j]![1];
    const v = values[j] ?? 0;
    return Array.isArray(slot) ? slot[v]! : JSON.stringify(v);
  });
}

export interface Live { w: World; fixture: Fixture; model: string }
export async function openLive(plant?: string): Promise<Live> {
  const w = await openWorld(plant ? { plant } : {});
  const fixture = await openFixture();
  const model = 'easel';
  const installed = await install(w, modelPackage(w, 'test/images-1447', [imageModel(model, fixture.endpoint)]));
  if (!installed.open) throw Error(`BLOCKED: test/images-1447, registering the images@1 model ${model} at ${fixture.endpoint}, isn't installed and loaded: ${installed.reason}`);
  return { w, fixture, model };
}

const PLAY_MS = 900_000;
export async function play(l: Live, piece: Json, steps: number): Promise<Json> {
  try { return await control(l.w.hub, 'live.play', { piece, model: l.model, steps }, PLAY_MS); } catch (e) { return { status: 'unanswered', error: message(e) }; }
}
export async function replay(l: Live, run: string, seek?: number): Promise<Json> {
  try { return await control(l.w.hub, 'live.replay', { run, ...(seek === undefined ? {} : { seek }) }, PLAY_MS); } catch (e) { return { status: 'unanswered', error: message(e) }; }
}

export function runFile(l: Live, sha: unknown): Json | null {
  const bytes = stored(l.w, typeof sha === 'string' ? sha : null);
  if (!bytes || sha256(bytes) !== sha) return null;
  try { return JSON.parse(bytes.toString('utf8')) as Json; } catch { return null; }
}

export const asksOf = (r: Json): Json[] => (Array.isArray(r.asks) ? r.asks as Json[] : []);
export const framesOf = (r: Json | null): Json[] => (Array.isArray(r?.frames) ? r.frames as Json[] : []);

const SESSION = 's1';
export function playedSteps(piece: Json, track: unknown, to: number): Json[] {
  const [opened, stepped] = onLogic([{ call: 'open', piece, track: Array.isArray(track) ? track : [] }, { call: 'step', session: SESSION, to }]);
  if (opened?.ok !== true || opened.session !== SESSION) throw Error(`deep-logic didn't open the piece over the run's track as session ${SESSION}: ${show(opened)}`);
  if (stepped?.ok !== true || !Array.isArray(stepped.steps)) throw Error(`deep-logic didn't step the piece over the run's track to ${to}: ${show(stepped)}`);
  return stepped.steps as Json[];
}

export function playedFailures(r: Json, steps: number, what: string): string[] {
  if (r.status !== 'done') return [`${what}: live.play didn't end done: ${show(r)}`];
  const ran = Array.isArray(r.steps) ? (r.steps as Json[]).map((s) => Number(s.step)) : [];
  if (ran.length !== steps || ran.some((s, i) => s !== i)) return [`${what}: live.play's steps aren't 0 to ${steps - 1}: ${show(r.steps, 300)}`];
  return [];
}

export function holdAnswers(l: Live, ms: number): void {
  l.fixture.respond = (body) => ({ ...answerTo(body), wait: new Promise<void>((resolve) => setTimeout(resolve, ms)) });
}
export function failPrompts(l: Live, prompts: string[]): void {
  l.fixture.respond = (body) => (prompts.includes(String(body.prompt ?? '')) ? { status: 500 } : answerTo(body));
}

export const HOLD_MS = 2000;
export const WAVE_STEPS = 600;
export const WAVE: Template = { template: 'A lighthouse keeper counting wave {n} at night.', slots: { n: { min: 0, max: 1_000_000 } }, per_minute: 65_535 };
export const waveSteps = (): number[] => Array.from({ length: 12 }, (_, i) => 25 + 50 * i);
export const wavePiece = (run: number): Json => buildPiece({ templates: { wave: WAVE }, asks: waveSteps().map((step): Ask => ({ step, template: 'wave', values: [run * 10_000 + step] })) });
export const calmPiece = (): Json => buildPiece({ templates: { wave: WAVE }, asks: [] });
