import { describe, expect, it } from 'vitest';
import {
  COUNTER, COUNTER_SHA, COUNTER_WRITES, FLICKS, ID, STEP, TIMEOUT, arr, evidenceStore, headBin, int, judged, mergeBase, mergeBaseShow, obj, percentile, runLines, show,
  type JsonObject, type JsonValue,
} from './helpers.ts';

const DOC = '01JB210B000000000000000001';
const PLUGIN = 'test.synth';
const PORT = 'synth';
const START = FLICKS;
const PLAYED_STEPS = 600;
const END = START + (PLAYED_STEPS + 1) * STEP;
const SERIAL = 1;
const PORT_P99_MS = 2;
const EACH_ADDS_MS = 0.05;
const BAKED_STEPS = 1200;
const PER_STEP = 16;

const board = (extra: JsonObject, reads: string[]): JsonObject => ({
  format: 1, profile: 'board', seed: 210, title: 'Port budget', description: 'A piece whose budget is read.', size: [64, 36],
  transport: { span: '20s', frame_rate: [60, 1] },
  items: { counter: { id: 'counter', kind: 'logic@1', name: 'Counter', order: 'a1', params: { program: COUNTER_SHA, step_rate: 60, reads, writes: COUNTER_WRITES } } },
  ...extra,
});

const portPiece = (): JsonObject => board({
  controls: { notes: { kind: 'press', class: 'document', label: 'Notes', role: 'button' } },
  ports: { [PORT]: { plugin: PLUGIN, out: ['notes'] } },
}, ['notes']);

const latestPiece = (): JsonObject => board({ sources: { feed: { shape: 'scalar', delivery: 'latest' } } }, ['reading:feed']);

const notesTrack = (): JsonObject[] => Array.from({ length: PLAYED_STEPS }, (_, i) => ({ t: (i + 1) * STEP - 1_000, control: 'notes', value: 1, writer: 'you' }));

function playScenario(doc: JsonObject, port: boolean): JsonObject {
  const calls: JsonObject[] = [
    { call: 'deep_show', session: 'sess-alpha', doc: DOC, document: doc, include: ['issues'], at: 0 },
    ...(port ? [
      { call: 'install', plugin: PLUGIN, manifest: { grant: { hosts: [] }, ports: { [PORT]: { entries: ['notes'] } } }, at: 0 },
      { call: 'track', doc: DOC, load: notesTrack(), at: 0 },
    ] : []),
    { call: 'input', panel: 'main', event: { type: 'down', pos: [400, 300] }, at: START },
    { call: 'play', panel: 'main', serial: SERIAL, at: START },
    ...(port ? [{ call: 'connect', panel: 'main', port: PORT, serial: SERIAL, at: START }] : []),
    ...(port ? [{ call: 'port', panel: 'main', port: PORT, at: END }] : []),
    { call: 'transport', panel: 'main', from: 0, to: END, at: END },
  ];
  return {
    evidence: evidenceStore(),
    sessions: { 'sess-alpha': { thread: 'thread-alpha', name: 'Alpha', process: { pid: 4100, start: 1000 } } },
    panels: { main: { rect: [0, 0, 800, 600] } },
    docs: { [DOC]: { panel: 'main' } },
    clock: { refresh_hz: 60, lead: 0, check: 5 },
    calls,
  };
}

interface Played { replies: JsonObject[]; byCall: (name: string) => JsonObject }
function play(bin: string, doc: JsonObject, port: boolean): Played {
  const scenario = playScenario(doc, port);
  const [answer] = runLines(bin, ['run'], [scenario]).lines;
  expect(answer!['ok'], `deep-show run took the scenario: ${show(answer)}`).toBe(true);
  const replies = arr(answer!['replies'], 'run: replies').map((r, i) => obj(r, `run: replies[${i}]`));
  const names = arr(scenario['calls'], 'calls').map((c) => String((c as JsonObject)['call']));
  const byCall = (name: string): JsonObject => replies[names.indexOf(name)]!;
  expect(byCall('deep_show')['outcome'], `the piece is presented: ${show(byCall('deep_show'))}`).toBe('presented');
  expect(byCall('input')['serial'], `your press on the panel is gesture serial ${SERIAL}: ${show(byCall('input'))}`).toBe(SERIAL);
  expect(byCall('play')['playing'], `Play from your press plays the piece live: ${show(byCall('play'))}`).toBe(true);
  return { replies, byCall };
}

function delaysMs(p: Played): number[] {
  const port = obj(p.byCall('port')['port'], 'port reply');
  const received = arr(port['received'], 'port.received').map((r, i) => obj(r, `received[${i}]`));
  expect(received.length, `the plug-in received one message for each of the ${PLAYED_STEPS} steps with notes: ${show(port).slice(0, 400)}`).toBe(PLAYED_STEPS);
  return received.map((r, i) => int(r['delay_ns'], `received[${i}].delay_ns`) / 1e6);
}

function transport(p: Played): { frames: number; steps: number; portWork: number } {
  const t = obj(p.byCall('transport')['transport'], 'transport reply');
  return { frames: arr(t['frames'], 'transport.frames').length, steps: arr(t['steps'], 'transport.steps').length, portWork: int(t['port_work'], 'transport.port_work') };
}

const feedTrack = (): JsonObject[] => Array.from({ length: BAKED_STEPS * PER_STEP }, (_, n) => {
  const k = Math.floor(n / PER_STEP);
  return { t: k * STEP, seq: n % PER_STEP, reading: 'reading:feed', value: n % 97, as_of: k * 16_667 + (n % PER_STEP), writer: 'plugin', player: 1 };
});

const feedPiece = (delivery: JsonObject): JsonObject => ({
  seed: 210, sources: { feed: { shape: 'scalar', ...delivery } },
  items: { counter: { kind: 'logic@1', params: { program: COUNTER_SHA, step_rate: 60, reads: ['reading:feed'], writes: COUNTER_WRITES } } },
  assets: { [COUNTER_SHA]: COUNTER.toString('base64') },
});

function firstNumber(v: JsonValue | undefined, what: string): number {
  const n = Array.isArray(v) ? v[0] : v;
  expect(typeof n === 'number' && Number.isFinite(n), `${what} is a number, got ${show(v)}`).toBe(true);
  return n as number;
}

function bakeMs(bin: string, delivery: JsonObject, track: JsonValue[]): { ms: number; presses: number } {
  const call = { call: 'bake', piece: feedPiece(delivery), track, steps: BAKED_STEPS, arrays: ['counter.presses'] };
  const { lines, ms } = runLines(bin, [], [call]);
  const reply = lines[0]!;
  expect(reply['ok'], `deep-logic bakes the piece reading feed as ${show(delivery)}: ${show(reply)}`).toBe(true);
  const steps = arr(reply['steps'], 'bake.steps');
  expect(steps.length, 'the bake ran every step').toBe(BAKED_STEPS);
  const last = obj(obj(steps.at(-1), 'the last step')['arrays'], 'the last step arrays');
  return { ms, presses: firstNumber(last['counter.presses'], 'the last step\'s counter.presses') };
}

describe(`${ID} budgets of ports and readings on the reference Mac, judged on each run's idle cores`, () => {
  it(`${ID} a port delivers a step's entries within 2 ms of the step at the 99th percentile, over 10 s of live play`, async () => {
    const bin = headBin('deep-show');
    await judged(`the port's handoff after its step, p99 over ${PLAYED_STEPS} steps`, PORT_P99_MS, 'ms', () => percentile(delaysMs(play(bin, portPiece(), true)), 99));
  }, TIMEOUT);

  it(`${ID} an each reading of 16 values a step adds under 0.05 ms a step over the same reading delivered latest`, async () => {
    const bin = headBin('deep-logic');
    const track = feedTrack();
    const each = bakeMs(bin, { delivery: 'each', max_per_step: PER_STEP }, track);
    const latest = bakeMs(bin, { delivery: 'latest' }, track);
    expect([each.presses, latest.presses], `the item counted ${PER_STEP} values a step read each and one read latest, over ${BAKED_STEPS} steps`).toEqual([PER_STEP * BAKED_STEPS, BAKED_STEPS]);
    await judged(`an each reading of ${PER_STEP} values over latest, ms a step`, EACH_ADDS_MS, 'ms', () => {
      const then = bakeMs(bin, { delivery: 'latest' }, track).ms;
      return Math.max(0, (bakeMs(bin, { delivery: 'each', max_per_step: PER_STEP }, track).ms - then) / BAKED_STEPS);
    });
  }, TIMEOUT);

  it(`${ID} a piece with no port and only latest readings does no more work a frame than at the merge base, and no port work`, () => {
    const head = headBin('deep-show');
    const ported = transport(play(head, portPiece(), true));
    expect(ported.portWork, `the port fixture's transport counts its port's work, so the count reads: ${show(ported)}`).toBeGreaterThan(0);
    const now = transport(play(head, latestPiece(), false));
    expect(now.portWork, `no port, no port work over 10 s of play: ${show(now)}`).toBe(0);
    const base = mergeBaseShow();
    console.log(`the merge base ${mergeBase().slice(0, 12)}: ${base.how}`);
    const then = transport(play(base.bin, latestPiece(), false));
    expect(now, `the same frames, steps and port work as the merge base's deep-show: this checkout ${show(now)}, the merge base ${show(then)}`).toEqual(then);
  }, TIMEOUT);
});
