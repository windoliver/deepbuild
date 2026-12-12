import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { REPO, RATE, FILM_SECONDS, sha256 } from './film.mjs';

export const HOST = 'http://127.0.0.1:8720';
export const ENGINE = 'kokoro@0.9.4';
export const VOICE = 'af_heart';
export const TRANSCRIBER = 'whisper-cpp@1.9.5';
const START = 0.5;
const BEFORE = 0.15;
const AFTER = 0.25;

export const LINES = [
  'The river runs past the mill before the town is awake.',
  'A baker opens her shop and the street smells of bread.',
  'Two children race their bikes along the narrow canal path.',
  'At the station a train pulls in five minutes late.',
  'The market fills with fruit, flowers and the sound of voices.',
  'By noon the sun is high above the old stone bridge.',
  'A painter sets up by the water and studies the light.',
  'In the afternoon the wind turns and the clouds roll in.',
  'Rain taps on the windows while the cafes stay full.',
  'When the storm passes, the streets shine like glass.',
  'Lamps come on one by one along the quiet river.',
  'And the town goes to sleep to the sound of the water.',
];

async function answers() {
  try {
    const reply = await fetch(`${HOST}/report`, { signal: AbortSignal.timeout(5_000) }); // deadline: a host that answers at all answers its report at once
    return reply.status === 200;
  } catch {
    return false;
  }
}

export async function useHost() {
  if (await answers()) return { started: false, stop: () => {} };
  const script = join(REPO, 'packages', 'jobs', 'speech', 'host', 'host.py');
  const child = spawn('uv', ['run', '--script', script, '--port', '8720'], { cwd: REPO, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
  const stop = () => {
    if (child.exitCode !== null || child.signalCode !== null || !child.pid) return;
    try {
      process.kill(-child.pid, 'SIGTERM');
    } catch (error) {
      if (error.code !== 'ESRCH') throw error;
    }
  };
  let said = '';
  const ready = await new Promise((settle) => {
    const timer = setTimeout(() => settle(`no ready line within 600 s`), 600_000); // deadline: the host's first start builds whisper-cli and loads Kokoro before it answers
    child.on('error', (error) => { clearTimeout(timer); settle(`uv could not start: ${error.message}`); });
    child.on('exit', (code, signal) => { clearTimeout(timer); settle(`it exited ${code ?? signal} before it answered`); });
    child.stderr.on('data', (chunk) => { said = `${said}${chunk}`.slice(-2000); });
    child.stdout.on('data', (chunk) => {
      said = `${said}${chunk}`.slice(-2000);
      if (/"ready"/.test(String(chunk))) { clearTimeout(timer); settle(''); }
    });
  });
  if (ready) {
    stop();
    throw Error(`BLOCKED: the speech plug-in's model host on ${HOST} (uv run --script packages/jobs/speech/host/host.py --port 8720): ${ready}; it said: ${said}`);
  }
  child.stdout.resume();
  child.stderr.resume();
  return { started: true, stop };
}

async function post(tool, body) {
  const reply = await fetch(`${HOST}/${tool}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(300_000) }); // deadline: one line's call to the host, far over what any line takes
  const json = await reply.json();
  if (reply.status !== 200) throw Error(`BLOCKED: ${tool} answered ${reply.status}: ${JSON.stringify(json).slice(0, 600)}`);
  return json.outputs;
}

function monoOf(wav) {
  let rate = 0; let channels = 0; let bits = 0;
  for (let o = 12; o + 8 <= wav.length;) {
    const id = wav.toString('ascii', o, o + 4);
    const size = wav.readUInt32LE(o + 4);
    if (id === 'fmt ') { channels = wav.readUInt16LE(o + 10); rate = wav.readUInt32LE(o + 12); bits = wav.readUInt16LE(o + 22); }
    if (id === 'data') {
      if (bits !== 16 || channels !== 1) throw Error(`${ENGINE} wrote ${channels} channels of ${bits}-bit audio, not 16-bit mono`);
      const n = Math.floor(Math.min(size, wav.length - o - 8) / 2);
      const samples = new Float32Array(n);
      for (let i = 0; i < n; i++) samples[i] = wav.readInt16LE(o + 8 + 2 * i) / 32768;
      return { rate, samples };
    }
    o += 8 + size + (size % 2);
  }
  throw Error(`${ENGINE}'s audio has no fmt and data chunks`);
}

const f32 = (x) => {
  const b = Buffer.alloc(4 * x.length);
  for (let i = 0; i < x.length; i++) b.writeFloatLE(x[i], 4 * i);
  return b;
};

export async function narratedFilm() {
  const lines = [];
  for (const say of LINES) {
    const outputs = await post(ENGINE, { params: { say, voice: VOICE, rate: 1 }, inputs: {} });
    const take = monoOf(Buffer.from(outputs.audio, 'base64'));
    if (!take.samples.length) throw Error(`${ENGINE} spoke nothing for "${say}"`);
    lines.push({ say, ...take });
  }
  const total = lines.reduce((sum, { rate, samples }) => sum + samples.length / rate, 0);
  const gap = (FILM_SECONDS - 2 * START - total) / (lines.length - 1);
  if (gap < 0.3) throw Error(`BLOCKED: the twelve lines last ${total.toFixed(1)} s, too long to lay in a ${FILM_SECONDS} s film`);
  const frames = FILM_SECONDS * RATE;
  const mix = new Float32Array(2 * frames);
  for (let i = 0; i < frames; i++) {
    const bed = 0.02 * Math.sin((2 * Math.PI * 110 * i) / RATE) + 0.01 * Math.sin((2 * Math.PI * 165 * i) / RATE);
    mix[2 * i] = bed;
    mix[2 * i + 1] = bed;
  }
  const placed = [];
  let t = START;
  for (const line of lines) {
    const seconds = line.samples.length / line.rate;
    const at = Math.round(t * RATE);
    const n = Math.round(seconds * RATE);
    for (let i = 0; i < n && at + i < frames; i++) {
      const s = (i * line.rate) / RATE;
      const k = Math.floor(s);
      const a = line.samples[Math.min(k, line.samples.length - 1)];
      const b = line.samples[Math.min(k + 1, line.samples.length - 1)];
      const v = a + (b - a) * (s - k);
      mix[2 * (at + i)] += v;
      mix[2 * (at + i) + 1] += v;
    }
    const from = Math.max(0, Math.round((t - BEFORE) * RATE));
    const to = Math.min(frames, Math.round((t + seconds + AFTER) * RATE));
    placed.push({ say: line.say, t, own: f32(line.samples), ownRate: line.rate, window: null, windowRange: [from, to] });
    t += seconds + gap;
  }
  for (const p of placed) p.window = f32(mix.subarray(2 * p.windowRange[0], 2 * p.windowRange[1]));
  const calls = [
    ...placed.map((p) => ({ line: p.say, scope: 'line', rate: p.ownRate, channels: 1, pcm: p.own })),
    ...placed.map((p) => ({ line: p.say, scope: 'mix', rate: RATE, channels: 2, pcm: p.window })),
  ];
  return { calls, speech: total, gap };
}

export async function transcribe(call) {
  const outputs = await post(TRANSCRIBER, { params: { sample_rate: call.rate, channels: call.channels, locale: 'en', names: [] }, inputs: { pcm: call.pcm.toString('base64') } });
  return JSON.parse(Buffer.from(outputs.transcript, 'base64').toString('utf8'));
}

const words = (text) => String(text ?? '').toLowerCase().replace(/[^a-z0-9' ]+/g, ' ').split(/\s+/).filter(Boolean);

export function unheard(call, record) {
  const where = `the ${call.scope} scope of "${call.line}"`;
  if (record?.kind !== 'narration.transcript') return `${where}: the record's kind is ${JSON.stringify(record?.kind)}, not narration.transcript`;
  if (record.analyzer !== TRANSCRIBER) return `${where}: the record's analyzer is ${JSON.stringify(record.analyzer)}, not ${TRANSCRIBER}`;
  if (record.pcm_sha256 !== sha256(call.pcm)) return `${where}: the record names the PCM ${record.pcm_sha256}, not the one sent, ${sha256(call.pcm)}`;
  const heard = new Set(words(record.text));
  const expected = words(call.line);
  const found = expected.filter((w) => heard.has(w)).length;
  if (found * 2 < expected.length) return `${where}: heard "${record.text}", ${found} of its ${expected.length} words`;
  return null;
}
