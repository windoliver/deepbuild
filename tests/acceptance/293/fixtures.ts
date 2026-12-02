import {
  FLICKS, RATE, SAMPLE, SILENCE, STEP_60, atSample, channelAt, dB, fit, flicks, fmt, joined, minus, noise, peak, piece, power, sampleAt, secs, sineAmplitude, tone,
  type Asset, type Emits, type JsonObject, type Pcm, type Row, type Voice,
} from './helpers.ts';
import { CUE_EMITS, CUE_STEP, NOTES, NOTE_EMITS, SIXTEENTH_AT_140, sequencer } from './programs.ts';

const SEED = 293;
const CAMERA: JsonObject = { position: [0, 0, 0], forward: [0, 0, -1] };
const logicItem = (program: string, emits: Emits): JsonObject => ({ kind: 'logic@1', params: { program, step_rate: 60, emits: emits as unknown as JsonObject } });
const template = (sha: string, frames: number): JsonObject => ({ src: { asset: sha }, in: 0, out: frames * SAMPLE });

export const SEQ = 'seq';
export const NOTE_SPAWN = 'notes';
export const NOTE_FRAMES = 3_600;
export const SEQ_STEPS = 840;
export const EIGHT_BARS = NOTES * SIXTEENTH_AT_140;
export const BAR_5 = 64 * SIXTEENTH_AT_140;
export const noteFlick = (n: number): number => n * SIXTEENTH_AT_140;
export const noteStep = (n: number): number => Math.floor(noteFlick(n) / STEP_60);
export const noteSample = (n: number): number => sampleAt(noteFlick(n));
export const noteName = (n: number): string => `note ${n} (line ${n} at ${flicks(noteFlick(n))} flicks, in step ${noteStep(n)})`;
export function noteSoundingAt(sample: number): number {
  let n = 0;
  while (n + 1 < NOTES && noteSample(n + 1) <= sample) n++;
  return n;
}
export const noteTone = (): Float32Array => tone(1000, NOTE_FRAMES, 0.5);
export const sequencerPiece = (): JsonObject => piece(SEED, { [SEQ]: { program: sequencer(), emits: NOTE_EMITS } });
export function sequencerDoc(program: string, toneSha: string, emits: Emits = NOTE_EMITS): JsonObject {
  return {
    seed: SEED,
    transport: { span: SEQ_STEPS * STEP_60, sample_rate: RATE },
    items: { [SEQ]: logicItem(program, emits) },
    spawns: { [NOTE_SPAWN]: { on: { list: `${SEQ}.occurrences`, kinds: ['note'] }, play: template(toneSha, NOTE_FRAMES) } },
  };
}
export function noteRowFailures(rows: Row[] | undefined, what: string): string[] {
  if (!rows) return [`${what}: the bake holds no occurrence list for ${SEQ}`];
  const failures: string[] = [];
  for (let n = 0; n < NOTES; n++) {
    const want = `step ${noteStep(n)} t ${noteFlick(n)} note a ${n + 1} b 0 {"line":${n}}`;
    const r = rows[n];
    const got = r ? `step ${r.step} t ${r.t} ${r.kind} a ${r.a} b ${r.b} ${JSON.stringify(r.fields)}` : 'no row';
    if (got !== want) failures.push(`${what}: ${noteName(n)}: its row is ${got}, not ${want} (its offset ${flicks(noteFlick(n) - noteStep(n) * STEP_60)} flicks after its step's time)`);
  }
  if (rows.length !== NOTES) failures.push(`${what}: the list holds ${rows.length} rows, not the ${NOTES} sixteenths of 8 bars`);
  return failures;
}
export function noteVoiceListFailures(voices: Voice[], what: string): string[] {
  const failures: string[] = [];
  for (let n = 0; n < NOTES; n++) {
    const v = voices[n];
    const got = v ? `${v.spawn} occurrence ${v.occurrence} start ${v.start}` : 'no voice';
    const want = `${NOTE_SPAWN} occurrence ${n} start ${noteFlick(n)}`;
    if (got !== want) failures.push(`${what}: ${noteName(n)}: its voice is ${got}, not ${want}`);
  }
  if (voices.length !== NOTES) failures.push(`${what}: ${voices.length} voices, not ${NOTES}`);
  return failures;
}
export function noteSoundFailures(p: Pcm, source: Float32Array, what: string): string[] {
  const failures: string[] = [];
  let quietFrom = p.first;
  for (let n = 0; n < NOTES; n++) {
    const s = noteSample(n);
    const at = `${noteName(n)}, whose first sample at or after its flick is ${s}`;
    const early = peak(p, quietFrom, s);
    if (early > SILENCE) failures.push(`${what}: ${at}: the mix isn't silent before it, from sample ${quietFrom} (peak ${early}): a voice starts early or runs on`);
    const gains: number[] = [];
    for (let ch = 0; ch < p.channels.length; ch++) {
      const f = fit(p, ch, s, s + NOTE_FRAMES, (i) => source[i - s] ?? 0);
      gains.push(Math.abs(f.k));
      if (!(f.residual <= 1e-4)) failures.push(`${what}: ${at}: its voice doesn't start there: channel ${ch} over its ${NOTE_FRAMES} samples is not the tone's (relative residual ${f.residual}, gain ${f.k})`);
    }
    if (!(Math.max(...gains) > 0.1)) failures.push(`${what}: ${at}: its voice is silent (gains ${gains.join(', ')})`);
    quietFrom = s + NOTE_FRAMES;
  }
  const late = peak(p, quietFrom, p.first + p.frames);
  if (late > SILENCE) failures.push(`${what}: after the last note the mix isn't silent, from sample ${quietFrom} (peak ${late})`);
  return failures;
}

export const barLine = (bpm: number, n: number): number => Number((BigInt(n) * 4n * 60n * BigInt(FLICKS)) / BigInt(bpm));
export const CUE = 'cue';
export const STING = 'sting';
export const CUE_T = CUE_STEP * STEP_60;
export const STING_FRAMES = 4_800;
export const stingTone = (): Float32Array => tone(1000, STING_FRAMES, 0.5);
export function cueDoc(program: string, toneSha: string): JsonObject {
  return {
    seed: SEED,
    transport: { span: secs(8), sample_rate: RATE },
    items: { [CUE]: logicItem(program, CUE_EMITS) },
    spawns: { [STING]: { on: { list: `${CUE}.occurrences`, kinds: ['cue'] }, play: template(toneSha, STING_FRAMES), quantize: { tempo: 140, grid: 'bar' } } },
  };
}
export const DRIFT_OCCURRENCES = [barLine(124, 999) + 1, barLine(124, 1001)] as const;
export function driftDoc(toneSha: string): JsonObject {
  return {
    transport: { span: secs(1940), sample_rate: RATE },
    occurrences: { calls: DRIFT_OCCURRENCES.map((t, i) => ({ t, kind: 'call', a: i + 1, b: 0 })) },
    spawns: { [STING]: { on: { list: 'calls' }, play: template(toneSha, STING_FRAMES), quantize: { tempo: 124, grid: 'bar' } } },
  };
}
export function startFailures(p: Pcm, start: number, source: Float32Array, named: string, what: string): string[] {
  const failures: string[] = [];
  const s = sampleAt(start);
  const early = peak(p, p.first, s);
  if (early > SILENCE) {
    let first = p.first;
    while (Math.abs(p.channels[0]![first - p.first]!) <= SILENCE && Math.abs(p.channels[1]![first - p.first]!) <= SILENCE) first++;
    failures.push(`${what}: ${named}: its voice sounds from ${atSample(first)}, before ${atSample(s)}, the first sample at or after ${flicks(start)} flicks (${(start / FLICKS).toFixed(3)} s)`);
  }
  for (let ch = 0; ch < p.channels.length; ch++) {
    const f = fit(p, ch, s, s + source.length, (i) => source[i - s] ?? 0);
    if (!(f.residual <= 1e-4) || !(Math.abs(f.k) > 0.1)) failures.push(`${what}: ${named}: its voice doesn't start on ${atSample(s)}, the first sample at or after ${flicks(start)} flicks: channel ${ch} there is not the tone's (relative residual ${f.residual}, gain ${f.k})`);
  }
  return failures;
}

export const PROBE_TONES = [200, 1000, 4242.6407, 12_000] as const;
const TONE_FRAMES = 14_400;
const SETTLE = 2_400;
export const PROBE_FRAMES = PROBE_TONES.length * TONE_FRAMES;
export const probe = (): Float32Array => joined(PROBE_TONES.map((hz) => tone(hz, TONE_FRAMES, 0.25)));
export const SHOT_GAP = 2 * RATE;
export const shotSample = (i: number): number => i * SHOT_GAP;
export type Point = [number, number, number];
export const AIR_AT_DEFAULTS: JsonObject = { lowpass: {}, send: { bus: 'reverb' } };
export function airDoc(probeSha: string, points: Point[], send: 'sent' | 'none' | 'bus muted' = 'sent'): JsonObject {
  return {
    transport: { span: points.length * SHOT_GAP * SAMPLE, sample_rate: RATE },
    occurrences: { shots: points.map((point, i) => ({ t: shotSample(i) * SAMPLE, kind: 'shot', a: i + 1, b: 0, point })) },
    spawns: {
      shots: {
        on: { list: 'shots' }, play: template(probeSha, PROBE_FRAMES), at: 'point',
        distance: { model: 'inverse', ref: 1, max: 10_000, rolloff: 0 },
        air: send === 'none' ? { lowpass: {}, send: 'none' } : AIR_AT_DEFAULTS,
      },
    },
    buses: { reverb: send === 'bus muted' ? { mute: true } : {} },
    scene: { camera: CAMERA, items: {} },
  };
}
const toneWindow = (start: number, k: number): [number, number] => [start + k * TONE_FRAMES + SETTLE, start + (k + 1) * TONE_FRAMES - SETTLE];
export function responseOf(p: Pcm, start: number, source: Float32Array): number[] {
  const gains = PROBE_TONES.map((hz, k) => {
    const [from, to] = toneWindow(start, k);
    const heard = Math.hypot(...p.channels.map((_, ch) => sineAmplitude(channelAt(p, ch), from, to, hz)));
    return heard / sineAmplitude((n) => source[n - start]!, from, to, hz);
  });
  return gains.map((g) => dB(g / gains[0]!));
}
export function sendLevelOf(sent: Pcm, dry: Pcm, start: number): number {
  const [from, to] = toneWindow(start, 0);
  return 10 * Math.log10(power(minus(sent, dry), from, to) / power(dry, from, to));
}
export const cutoffAt = (m: number): number => 20_000 * (900 / 20_000) ** Math.min(1, Math.max(0, (m - 10) / 50));
export const sendAt = (m: number): number => -40 + 34 * Math.min(1, Math.max(0, (m - 3) / 37));
const HALF_POWER = -3.0103;
export function cutoffFailures(dry: Pcm, start: number, source: Float32Array, named: string, what: string): string[] {
  const [, passband, cutoff, stopband] = responseOf(dry, start, source);
  const read = `its measured response, against its level at ${PROBE_TONES[0]} Hz, reads ${fmt(passband!)} dB at 1,000 Hz, ${fmt(cutoff!)} dB at 4,242.6 Hz and ${fmt(stopband!)} dB at 12,000 Hz`;
  const failures: string[] = [];
  if (!(Math.abs(cutoff! - HALF_POWER) <= 0.1)) failures.push(`${what}: ${named} is not filtered at 4,242.6 Hz: ${read}, not −3.01 dB within 0.1 dB at 4,242.6 Hz`);
  if (!(Math.abs(passband!) <= 0.5) || !(stopband! <= -12)) failures.push(`${what}: ${named} is not low-passed: ${read}, not flat within 0.5 dB at 1,000 Hz and under −12 dB at 12,000 Hz`);
  return failures;
}
export function sendFailures(sent: Pcm, dry: Pcm, start: number, want: number, named: string, what: string): string[] {
  const level = sendLevelOf(sent, dry, start);
  return Math.abs(level - want) <= 0.05 ? [] : [`${what}: ${named} is sent to the bus reverb at ${fmt(level)} dB of its own level, not ${fmt(want)} dB within 0.05 dB`];
}
export function sameAirFailures(sent: Pcm, dry: Pcm, source: Float32Array, named: string, what: string): string[] {
  const failures: string[] = [];
  const [ahead, behind] = [0, 1].map((i) => responseOf(dry, shotSample(i), source));
  PROBE_TONES.forEach((hz, k) => {
    if (!(Math.abs(behind![k]! - ahead![k]!) <= 0.02)) failures.push(`${what}: ${named} gets another cutoff than the voice ahead: at ${hz} Hz its response reads ${fmt(behind![k]!)} dB against ${fmt(ahead![k]!)} dB`);
  });
  const [sendAhead, sendBehind] = [0, 1].map((i) => sendLevelOf(sent, dry, shotSample(i)));
  if (!(Math.abs(sendBehind! - sendAhead!) <= 0.02)) failures.push(`${what}: ${named} gets another send than the voice ahead: ${fmt(sendBehind!)} dB against ${fmt(sendAhead!)} dB`);
  return failures;
}

export const ENGINE_TONES = [300, 6000] as const;
export const MOVE_SPAN = secs(2.5);
export const engine = (): Float32Array => {
  const [low, high] = ENGINE_TONES.map((hz) => tone(hz, 2.5 * RATE, 0.2));
  return low!.map((x, i) => x + high![i]!);
};
export function movingDoc(sha: string): JsonObject {
  return {
    transport: { span: MOVE_SPAN, sample_rate: RATE },
    strips: { engine: { track: 0, src: { asset: sha }, start: 0, in: 0, out: MOVE_SPAN } },
    emitters: { siren: { item: 'car', src: { strip: 'engine' }, air: { lowpass: {}, send: { bus: 'room' } } } },
    buses: { room: {} },
    scene: { camera: CAMERA, items: { car: { position: { keys: [{ t: 0, value: [0, 0, -10], interp: 'linear' }, { t: secs(2), value: [0, 0, -60] }] } } } },
  };
}
export function brightnessAt(p: Pcm, from: number, to: number): number {
  const [low, high] = ENGINE_TONES.map((hz) => Math.hypot(...p.channels.map((_, ch) => sineAmplitude(channelAt(p, ch), from, to, hz))));
  return dB(high! / low!);
}

export const TRACK_A = 'a';
export const TRACK_B = 'b';
export const TRACK_C = 'c';
export const LINE_AT_6S = secs(6);
export const FADE_ENDS = secs(6.5);
export const trackNoise = (track: 'a' | 'b' | 'c', seconds: number): Float32Array => noise({ a: 293, b: 2930, c: 29_300 }[track], seconds * RATE, 0.25);
const QUANTIZE_120: JsonObject = { tempo: 120, grid: 'bar' };
const trackSpawn = (kind: string, sha: string, seconds: number, pan: number, more: JsonObject = {}): JsonObject =>
  ({ on: { list: 'music', kinds: [kind] }, play: template(sha, seconds * RATE), pan, ...more });
const cueRow = (seconds: number, kind: string, a: number): JsonObject => ({ t: secs(seconds), kind, a, b: 0 });
export function firstFixture(a: Asset, b: Asset): JsonObject {
  return {
    transport: { span: secs(12), sample_rate: RATE },
    occurrences: { music: [cueRow(0, 'a', 1), cueRow(5.2, 'b', 2)] },
    spawns: {
      [TRACK_A]: trackSpawn('a', a.sha, 12, -1),
      [TRACK_B]: trackSpawn('b', b.sha, 12, 1, { quantize: QUANTIZE_120, ends: { spawns: [TRACK_A] } }),
    },
  };
}
export function samePositionFixture(a: Asset, b: Asset): JsonObject {
  return {
    transport: { span: secs(60), sample_rate: RATE },
    occurrences: { music: [cueRow(0, 'a', 1), cueRow(5.2, 'b', 2), cueRow(37.2, 'a', 3)] },
    spawns: {
      [TRACK_A]: trackSpawn('a', a.sha, 60, -1, { quantize: QUANTIZE_120, ends: { spawns: [TRACK_B] }, enter: 'same_position' }),
      [TRACK_B]: trackSpawn('b', b.sha, 60, 1, { quantize: QUANTIZE_120, ends: { spawns: [TRACK_A] }, enter: 'same_position' }),
    },
  };
}
export function threeTrackFixture(a: Asset, b: Asset, c: Asset): JsonObject {
  return {
    transport: { span: secs(12), sample_rate: RATE },
    occurrences: { music: [cueRow(0, 'a', 1), cueRow(5.2, 'b', 2), cueRow(5.6, 'c', 3)] },
    spawns: {
      [TRACK_A]: trackSpawn('a', a.sha, 12, -1),
      [TRACK_B]: trackSpawn('b', b.sha, 12, 1, { quantize: QUANTIZE_120, ends: { spawns: [TRACK_A, TRACK_C] } }),
      [TRACK_C]: trackSpawn('c', c.sha, 12, 1, { quantize: QUANTIZE_120, ends: { spawns: [TRACK_A, TRACK_B] } }),
    },
  };
}
export const LEFT = 0;
export const RIGHT = 1;
export function gainAt(p: Pcm, ch: number, sample: number, source: Float32Array, strip: number, half = 48): { k: number; residual: number } {
  return fit(p, ch, sample - half, sample + half, (n) => source[strip + (n - sample)] ?? 0);
}
export function playsFrom(p: Pcm, ch: number, sample: number, source: Float32Array, strip: number, frames: number): { k: number; residual: number } {
  return fit(p, ch, sample, sample + frames, (n) => source[strip + (n - sample)] ?? 0);
}

export const CROWD = 48;
export const CROWD_SECONDS = 10;
export const crowdTone = (): Float32Array => tone(440, CROWD_SECONDS * RATE, 0.01);
export function crowdDoc(toneSha: string, air: boolean): JsonObject {
  return {
    transport: { span: secs(CROWD_SECONDS), sample_rate: RATE },
    occurrences: { crowd: Array.from({ length: CROWD }, (_, i) => ({ t: 0, kind: 'voice', a: i + 1, b: 0, point: [0, 0, -(10 + (50 * i) / (CROWD - 1))] })) },
    spawns: {
      crowd: {
        on: { list: 'crowd' }, play: template(toneSha, CROWD_SECONDS * RATE), at: 'point', max_voices: CROWD,
        distance: { model: 'inverse', ref: 1, max: 10_000, rolloff: 0 },
        ...(air ? { air: AIR_AT_DEFAULTS } : {}),
      },
    },
    buses: { reverb: {} },
    scene: { camera: CAMERA, items: {} },
  };
}

const at = (seconds: number): number => Math.round(seconds * RATE);
export const VOICE_A = 'the voice of track A (spawn a, occurrence 0)';
export const VOICE_B = 'the voice of track B (spawn b, occurrence 1)';
export const SECOND_VOICE_A = 'the second voice of track A (spawn a, occurrence 2)';
export const BAR_LINE_3 = 'bar line 3 (6.000 s, 4,233,600,000 flicks)';
export const fadeOfA = (pcm: Pcm, a: Float32Array, seconds: number): number => dB(gainAt(pcm, LEFT, at(seconds), a, at(seconds)).k / gainAt(pcm, LEFT, at(3), a, at(3)).k);
export function handoverFailures(pcm: Pcm, a: Float32Array, b: Float32Array, what: string): string[] {
  const failures: string[] = [];
  const full = gainAt(pcm, LEFT, at(3), a, at(3)).k;
  const opening = playsFrom(pcm, LEFT, 0, a, 0, at(1));
  if (!(opening.residual <= 1e-4) || !(full > 0.1)) failures.push(`${what}: ${VOICE_A} doesn't play its strip from 0 s (relative residual ${opening.residual}, gain ${full})`);
  for (const seconds of [5.5, 5.99]) {
    const reads = fadeOfA(pcm, a, seconds);
    if (!(Math.abs(reads) <= 0.05)) failures.push(`${what}: ${atSample(at(seconds))}: A is already fading before bar line 3: its gain reads ${fmt(reads)} dB there, not 0 dB`);
  }
  const early = peak(pcm, 0, at(6), [RIGHT]);
  const entry = playsFrom(pcm, RIGHT, at(6), b, 0, at(0.1));
  if (early > SILENCE || !(entry.residual <= 1e-4) || !(entry.k > 0.1)) failures.push(`${what}: ${VOICE_B} doesn't start its strip on ${atSample(at(6))}: before it the right channel peaks at ${early}, and from it the channel fits the strip with relative residual ${entry.residual} at gain ${entry.k}`);
  const middle = fadeOfA(pcm, a, 6.25);
  if (!(Math.abs(middle - HALF_POWER) <= 0.05)) failures.push(`${what}: ${VOICE_A}: its gain at 6.25 s reads ${fmt(middle)} dB, not the equal-power curve's −3.01 dB within 0.05 dB half a beat into its fade`);
  const tail = peak(pcm, at(6.49), at(6.4999), [LEFT]);
  if (!(tail > SILENCE)) failures.push(`${what}: ${VOICE_A} is silent before its fade's end: over the last 10 ms before 6.5 s the left channel peaks at ${tail}`);
  const atSeven = peak(pcm, at(7), at(7.01), [LEFT]);
  const after = peak(pcm, at(6.5), at(8), [LEFT]);
  if (atSeven > SILENCE) failures.push(`${what}: ${VOICE_A} still sounds at 7.000 s (peak ${atSeven}): it is not gone from 4,586,400,000 flicks (6.5 s)`);
  else if (after > SILENCE) failures.push(`${what}: ${VOICE_A} sounds after ${atSample(at(6.5))} (peak ${after}): it is not gone from 4,586,400,000 flicks (6.5 s)`);
  return failures;
}
const SHORTEST_FADE = at(0.005);
export function entryFailures(pcm: Pcm, channel: number, line: number, strip: Float32Array, named: string, what: string): string[] {
  const failures: string[] = [];
  const early = peak(pcm, pcm.first, line, [channel]);
  if (early > SILENCE) failures.push(`${what}: ${named} sounds before ${atSample(line)}, its bar line (peak ${early})`);
  const settled = playsFrom(pcm, channel, line + SHORTEST_FADE, strip, line + SHORTEST_FADE, at(0.1));
  if (!(settled.residual <= 1e-4) || !(settled.k > 0.1)) {
    const fromZero = playsFrom(pcm, channel, line + SHORTEST_FADE, strip, SHORTEST_FADE, at(0.1));
    failures.push(`${what}: ${named} doesn't enter at ${(line / RATE).toFixed(1)} s of its strip on ${atSample(line)}: 5 ms in, the mix fits the strip's samples from there with relative residual ${settled.residual} at gain ${settled.k}${fromZero.residual <= 1e-4 ? '; it fits the strip from its start, 0 s' : ''}`);
    return failures;
  }
  for (let n = line; n < line + SHORTEST_FADE; n++) {
    const source = strip[n]!;
    const rise = pcm.channels[channel]![n - pcm.first]! / (settled.k * source);
    if (Math.abs(source) > 0.01 && !(rise >= -1e-3 && rise <= 1 + 1e-3)) {
      failures.push(`${what}: ${named}: ${atSample(n)}, in its first 5 ms, is not its strip's sample at ${(n / RATE).toFixed(4)} s at or under its gain (${rise} of it)`);
      break;
    }
  }
  return failures;
}
export function goneFailures(pcm: Pcm, channel: number, fromSeconds: number, toSeconds: number, named: string, what: string): string[] {
  const after = peak(pcm, at(fromSeconds), at(toSeconds), [channel]);
  return after > SILENCE ? [`${what}: ${named} still sounds after ${fromSeconds} s (peak ${after})`] : [];
}
export function loneEntryFailures(pcm: Pcm, b: Float32Array, c: Float32Array, what: string): string[] {
  const failures: string[] = [];
  const early = peak(pcm, 0, at(6), [RIGHT]);
  if (early > SILENCE) failures.push(`${what}: ${BAR_LINE_3}: a new voice sounds before it (the right channel peaks at ${early})`);
  const onlyC = playsFrom(pcm, RIGHT, at(6), c, 0, at(1));
  if (!(onlyC.residual <= 1e-4) || !(onlyC.k > 0.1)) {
    const alsoB = playsFrom(pcm, RIGHT, at(6), b, 0, at(1));
    failures.push(`${what}: ${BAR_LINE_3}: from it the right channel is not C's strip alone (relative residual ${onlyC.residual} at gain ${onlyC.k}; B's strip fits it at gain ${alsoB.k})`);
  }
  return [...failures, ...goneFailures(pcm, LEFT, 6.5, 8, `${BAR_LINE_3}: A, which C's Spawn names in ends,`, what)];
}
