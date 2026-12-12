import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = resolve(fileURLToPath(new URL('../../../', import.meta.url)));
export const FLICKS = 705_600_000;
export const RATE = 48_000;
export const FILM_SECONDS = 60;
export const DOC = '01JB509R000000000000000001';

const SHOW = 'deep-show';
const CC0 = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Synthesized by the #509 budget redraft tests.' };
const PEER = { pid: 3002, start: 3_000 };
const PROCESSES = [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 }];

export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

export function putEvidence(evidence, bytes) {
  const h = sha256(bytes);
  mkdirSync(join(evidence, h.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, h.slice(0, 2), h.slice(2)), bytes);
  return h;
}

export function evidencePath(evidence, h) {
  return join(evidence, h.slice(0, 2), h.slice(2));
}

export function deepShow(into) {
  const ready = process.env.DEEP_BIN_DIR ? join(process.env.DEEP_BIN_DIR, SHOW) : null;
  if (ready && existsSync(ready)) return ready;
  const args = ['build', '--locked', '--bin', SHOW];
  const built = spawnSync('cargo', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 900_000 }); // deadline: a cold build of deep-show inside the suite's 20-minute cap
  if (built.error) throw Error(`BLOCKED: cargo ${args.join(' ')} could not run: ${built.error.message}`);
  if (built.status !== 0) throw Error(`BLOCKED: cargo ${args.join(' ')} failed:\n${built.stderr.slice(-4000)}`);
  const target = process.env.CARGO_TARGET_DIR ? resolve(REPO, process.env.CARGO_TARGET_DIR) : join(REPO, 'target');
  const bin = join(into, SHOW);
  copyFileSync(join(target, 'debug', SHOW), bin);
  return bin;
}

export function wav16(left, right, rate) {
  const frames = left.length;
  const data = frames * 4;
  const b = Buffer.alloc(44 + data);
  b.write('RIFF', 0, 'ascii'); b.writeUInt32LE(36 + data, 4); b.write('WAVE', 8, 'ascii');
  b.write('fmt ', 12, 'ascii'); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36, 'ascii'); b.writeUInt32LE(data, 40);
  const clip = (x) => Math.max(-32768, Math.min(32767, Math.round(x * 32767)));
  for (let i = 0; i < frames; i++) {
    b.writeInt16LE(clip(left[i]), 44 + 4 * i);
    b.writeInt16LE(clip(right[i]), 46 + 4 * i);
  }
  return b;
}

function tone(hz, seconds, level, pulse) {
  const x = new Float32Array(seconds * RATE);
  for (let i = 0; i < x.length; i++) {
    const on = pulse ? Math.floor(i / (RATE / 2)) % 2 === 0 : true;
    x[i] = on ? level * Math.sin((2 * Math.PI * hz * i) / RATE) : 0;
  }
  return x;
}

export function busFilm(evidence) {
  const voice = tone(220, FILM_SECONDS, 0.2, true);
  const music = tone(110, FILM_SECONDS, 0.05, false);
  const voiceSha = putEvidence(evidence, wav16(voice, voice, RATE));
  const musicSha = putEvidence(evidence, wav16(music, music, RATE));
  const out = FILM_SECONDS * FLICKS;
  const rect = (id, box, role, order) => ({ id, kind: 'rect@1', name: `Rect ${id}`, order, params: { box, paint: { fill: { role } } } });
  return {
    format: 1, id: 'buses', profile: 'film', title: 'Two buses for the power bakes', description: 'A 60 s film whose sound runs on two buses, for the #509 budget redraft.',
    size: [64, 64], camera: 'cam', transport: { span: `${FILM_SECONDS}s`, frame_rate: [24, 1], sample_rate: RATE },
    items: {
      cam: { id: 'cam', kind: 'camera@1', name: 'Camera cam', order: 'a0cam', params: { projection: 'orthographic', target: [32, 32, 0], view_width: 64 } },
      back: rect('back', [0, 0, 64, 64], 'ground', 'a1'),
      mover: rect('mover', [0, 24, 16, 16], 'accent', 'a2'),
    },
    channels: { slide: { target: 'items/mover/params/box/0', type: 'f32', keys: { k0: { t: '0s', value: 0, interp: 'linear' }, k1: { t: `${FILM_SECONDS}s`, value: 48, interp: 'linear' } } } },
    assets: { voice: { sha256: voiceSha, license: CC0 }, music: { sha256: musicSha, license: CC0 } },
    strips: {
      voice: { track: 1, src: voiceSha, start: '0s', in: 0, out, rate: 1, bus: 'voice' },
      music: { track: 2, src: musicSha, start: '0s', in: 0, out, rate: 1, bus: 'music' },
    },
    buses: { voice: {}, music: {} },
  };
}

export function exportFilm(bin, evidence, document, out) {
  const scenario = {
    evidence, sessions: {}, processes: PROCESSES, panels: { main: { rect: [0, 0, 1280, 720] } }, docs: { [DOC]: { panel: 'main' } },
    calls: [
      { call: 'deep show', peer: PEER, doc: DOC, document, include: ['issues'] },
      { call: 'export', doc: DOC, out, video: { codec: 'h264' }, audio: { codec: 'pcm' } },
    ],
  };
  const ran = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 900_000, killSignal: 'SIGKILL' }); // deadline: one 60 s export of a 64 px film by a debug build
  if (ran.error) throw Error(`BLOCKED: ${SHOW} run: ${ran.error.message}`);
  const first = (ran.stdout ?? '').split('\n').find((line) => line.trim() !== '');
  let answer;
  try {
    answer = JSON.parse(first ?? '');
  } catch {
    throw Error(`${SHOW} run exited ${ran.status} with no JSON answer; stdout: ${(ran.stdout ?? '').slice(0, 800)}; stderr: ${(ran.stderr ?? '').slice(-1500)}`);
  }
  return { status: ran.status, answer, stderr: ran.stderr ?? '' };
}

export const readStored = (evidence, h) => (existsSync(evidencePath(evidence, h)) ? readFileSync(evidencePath(evidence, h)) : null);
