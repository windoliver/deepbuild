import { FLICKS, RATE, SAMPLE, blockHolding, blockName, fmt, secs, tone, type BlockRow, type JsonObject, type VoiceBlocks } from './helpers.ts';

export type Vec3 = [number, number, number];
const STILL_CAMERA: JsonObject = { position: [0, 0, 0], forward: [0, 0, -1] };
const DOPPLER: JsonObject = { c: 343, scale: 1 };
const template = (sha: string, frames: number): JsonObject => ({ src: { asset: sha }, in: 0, out: frames * SAMPLE });
const linearKeys = (from: Vec3, to: Vec3, seconds: number): JsonObject => ({ keys: [{ t: 0, value: from, interp: 'linear' }, { t: secs(seconds), value: to }] });

export const engineTone = (seconds: number): Float32Array => tone(220, seconds * RATE, 0.2);

export const FLYBY_SECONDS = 10;
export const KART = 'kart';
const FLYBY_FROM: Vec3 = [-150, 0, -5];
const FLYBY_TO: Vec3 = [150, 0, -5];
const FLYBY_SPEED = 30;
const ALONG_AT_100_M = Math.sqrt(100 ** 2 - 5 ** 2);
export const CLOSING_AT_100_M = Math.round(((150 - ALONG_AT_100_M) / FLYBY_SPEED) * FLICKS);
export const LEAVING_AT_100_M = Math.round(((150 + ALONG_AT_100_M) / FLYBY_SPEED) * FLICKS);
export const CLOSING_RATIO = 343 / 313;
export const LEAVING_RATIO = 343 / 373;
export function flybyDoc(sha: string, frameRate: number): JsonObject {
  return {
    transport: { span: secs(FLYBY_SECONDS), sample_rate: RATE, frame_rate: frameRate },
    strips: { engine: { track: 0, src: { asset: sha }, start: 0, in: 0, out: secs(FLYBY_SECONDS) } },
    emitters: { [KART]: { item: KART, src: { strip: 'engine' }, doppler: DOPPLER } },
    scene: { camera: STILL_CAMERA, items: { [KART]: { position: linearKeys(FLYBY_FROM, FLYBY_TO, FLYBY_SECONDS) } } },
  };
}
export function flybyFailures(rows: BlockRow[], what: string): string[] {
  const failures: string[] = [];
  for (const [t, ratio, label] of [[CLOSING_AT_100_M, CLOSING_RATIO, '100 m away and closing'], [LEAVING_AT_100_M, LEAVING_RATIO, '100 m away and leaving']] as const) {
    const row = blockHolding(rows, t, what);
    if (!(Math.abs(row.pitch / ratio - 1) <= 0.005)) failures.push(`${what}: emitter ${KART}, ${label}, ${blockName(row)} reads a pitch ratio of ${fmt(row.pitch)}, not ${fmt(ratio)} within 0.5%`);
  }
  return failures;
}

export const HERO = 'hero';
export const CHIME = 'chime';
export const HERO_SECONDS = 1;
export function listenerDoc(sha: string, listener: 'camera' | 'hero'): JsonObject {
  return {
    transport: { span: secs(HERO_SECONDS), sample_rate: RATE },
    strips: { bell: { track: 0, src: { asset: sha }, start: 0, in: 0, out: secs(HERO_SECONDS) } },
    emitters: { [CHIME]: { item: 'gem', src: { strip: 'bell' }, distance: { model: 'inverse', ref: 1, rolloff: 1 } } },
    scene: {
      camera: { position: [0, 0, -6], forward: [0, 0, 1] },
      listener: listener === 'hero' ? { item: HERO } : 'camera',
      items: { [HERO]: { position: [0, 0, 0], yaw: 0 }, gem: { position: [2, 0, 0] } },
    },
  };
}

export const CAVE = 'cave';
export const STEPS = 'steps';
export const CAVE_SECONDS = 1;
export const CAVE_ZONE: JsonObject = { box: { min: [-4, -4, -24], max: [4, 4, -16] }, send: { bus: CAVE, dB: -6 }, fade: 1 };
export const CAVE_VOICES: { point: Vec3; name: string; dB: number | null }[] = [
  { point: [2, 0, -20], name: 'the voice 2 m inside the cave', dB: -6 },
  { point: [3.5, 0, -20], name: 'the voice 0.5 m inside the cave', dB: -12 },
  { point: [6, 0, -20], name: 'the voice outside the cave', dB: null },
];
export function caveDoc(sha: string): JsonObject {
  return {
    transport: { span: secs(CAVE_SECONDS), sample_rate: RATE },
    occurrences: { [STEPS]: CAVE_VOICES.map((v, i) => ({ t: 0, kind: 'step', a: i + 1, b: 0, point: v.point })) },
    spawns: { [STEPS]: { on: { list: STEPS }, play: template(sha, CAVE_SECONDS * RATE), at: 'point' } },
    buses: { [CAVE]: {} },
    scene: { camera: STILL_CAMERA, items: {}, zones: [CAVE_ZONE] },
  };
}
export function caveFailures(voices: VoiceBlocks[], what: string): string[] {
  const failures: string[] = [];
  CAVE_VOICES.forEach((v, i) => {
    const name = `${v.name} (spawn ${STEPS}, occurrence ${i})`;
    const voice = voices.find((x) => x.spawn === STEPS && x.occurrence === i);
    if (!voice) { failures.push(`${what}: ${name} is not among mix.voices`); return; }
    for (const row of voice.blocks) {
      const sent = row.sends[CAVE];
      const others = Object.keys(row.sends).filter((bus) => bus !== CAVE);
      if (others.length) failures.push(`${what}: ${name} sends to ${others.join(', ')} at ${blockName(row)}, buses no zone names`);
      if (v.dB === null && sent !== undefined) failures.push(`${what}: ${name} sends ${fmt(sent, 2)} dB to bus ${CAVE} at ${blockName(row)}, not nothing`);
      if (v.dB !== null && !(sent !== undefined && Math.abs(sent - v.dB) <= 0.1)) failures.push(`${what}: ${name} sends ${sent === undefined ? 'nothing' : `${fmt(sent, 2)} dB`} to bus ${CAVE} at ${blockName(row)}, not ${v.dB.toFixed(1)} dB within 0.1 dB`);
      if (failures.length > 20) return;
    }
  });
  return failures;
}

export const SEEK_SECONDS = 6;
export function seekDoc(sha: string): JsonObject {
  return {
    transport: { span: secs(SEEK_SECONDS), sample_rate: RATE, frame_rate: 60 },
    strips: { engine: { track: 0, src: { asset: sha }, start: 0, in: 0, out: secs(SEEK_SECONDS) } },
    emitters: { [KART]: { item: KART, src: { strip: 'engine' }, doppler: DOPPLER } },
    occurrences: { [STEPS]: CAVE_VOICES.slice(0, 2).map((v, i) => ({ t: secs(0.5 * i), kind: 'step', a: i + 1, b: 0, point: v.point })) },
    spawns: { [STEPS]: { on: { list: STEPS }, play: template(sha, (SEEK_SECONDS - 1) * RATE), at: 'point', doppler: DOPPLER } },
    buses: { [CAVE]: {} },
    scene: {
      camera: STILL_CAMERA,
      listener: { item: 'walker' },
      items: { [KART]: { position: linearKeys([-90, 0, -5], [90, 0, -5], SEEK_SECONDS) }, walker: { position: linearKeys([0, 0, 0], [0, 0, -12], SEEK_SECONDS) } },
      zones: [CAVE_ZONE, { box: { min: [-100, -5, -8], max: [100, 5, -2] }, send: { bus: CAVE, dB: -9 }, fade: 2 }],
    },
  };
}
export function sampledTimes(count: number, below: number, seed: number): number[] {
  let s = seed >>> 0 || 1;
  const out: number[] = [];
  for (let i = 0; i < count; i++) {
    s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
    out.push(Math.floor((s / 2 ** 32) * below));
  }
  return out.sort((a, b) => b - a);
}

export const CROWD = 32;
export const CROWD_SECONDS = 10;
export const CROWD_BLOCKS = (CROWD_SECONDS * RATE) / 128;
const ZONE_CENTRES: Vec3[] = [[-30, 0, -50], [-10, 0, -50], [10, 0, -50], [30, 0, -50]];
export function crowdDoc(sha: string, spatial: boolean): JsonObject {
  return {
    transport: { span: secs(CROWD_SECONDS), sample_rate: RATE, frame_rate: 60 },
    occurrences: { crowd: Array.from({ length: CROWD }, (_, i) => { const c = ZONE_CENTRES[i % 4]!; return { t: 0, kind: 'voice', a: i + 1, b: 0, point: [c[0] + ((i >> 2) - 3.5), 0, c[2]] }; }) },
    spawns: { crowd: { on: { list: 'crowd' }, play: template(sha, CROWD_SECONDS * RATE), at: 'point', max_voices: CROWD, ...(spatial ? { doppler: DOPPLER } : {}) } },
    buses: Object.fromEntries(ZONE_CENTRES.map((_, k) => [`zone${k + 1}`, {}])),
    scene: {
      camera: STILL_CAMERA,
      listener: { item: 'walker' },
      items: { walker: { position: linearKeys([0, 0, 0], [0, 0, -100], CROWD_SECONDS) } },
      ...(spatial ? { zones: ZONE_CENTRES.map((c, k) => ({ box: { min: [c[0] - 10, -10, c[2] - 10], max: [c[0] + 10, 10, c[2] + 10] }, send: { bus: `zone${k + 1}`, dB: -6 }, fade: 1 })) } : {}),
    },
  };
}
