import { spawn, type ChildProcess } from 'node:child_process';
import { createServer, type AddressInfo } from 'node:net';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { afterAll } from 'vitest';
import { REPO, blocked, obj, sha256, str, type JsonObject, type JsonValue } from '../190/helpers.ts';

export const SPEAKS = 'platform-say@1.0.0', HEARS = 'whisper-cpp@1.9.5';
export interface Take { wav: Buffer; seconds: number; speech: JsonObject; transcript: JsonObject }

const freePort = (): Promise<number> => new Promise((done, fail) => {
  const server = createServer();
  server.on('error', fail);
  server.listen(0, '127.0.0.1', () => { const { port } = server.address() as AddressInfo; server.close(() => done(port)); });
});
let child: ChildProcess | undefined;
let ready: Promise<string> | undefined;
afterAll(() => {
  if (!child?.pid || child.exitCode !== null || child.signalCode !== null) return;
  try { process.kill(-child.pid, 'SIGTERM'); } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ESRCH') throw e; }
});
async function startHost(): Promise<string> {
  const port = await freePort();
  const host = spawn('uv', ['run', '--script', join(REPO, 'packages', 'jobs', 'speech', 'host', 'host.py'), '--port', String(port)], { cwd: REPO, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
  child = host;
  let said = '';
  host.stderr.on('data', (d: Buffer) => { said = `${said}${d.toString('utf8')}`.slice(-2000); });
  return new Promise((done, fail) => {
    const never = (why: string): void => fail(Error(`BLOCKED: the speech host (packages/jobs/speech/host/host.py) ${why}; it said: ${said}`));
    host.on('error', (e) => never(`could not start: ${e.message}`));
    host.on('exit', (code, signal) => never(`exited ${String(code ?? signal)} before it was ready`));
    createInterface({ input: host.stdout }).on('line', (line) => { if (line.includes('"ready"')) done(`http://127.0.0.1:${port}`); });
  });
}
const hostAt = (): Promise<string> => (ready ??= startHost());
async function ask(tool: string, params: JsonObject, inputs: JsonObject): Promise<Record<string, Buffer>> {
  const reply = await fetch(`${await hostAt()}/${tool}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ params, inputs }) });
  const body = obj(await reply.json() as JsonValue, `${tool}'s answer`);
  if (reply.status !== 200) blocked(`${tool} answered ${reply.status}: ${JSON.stringify(body).slice(0, 600)}`);
  return Object.fromEntries(Object.entries(obj(body['outputs'], `${tool}.outputs`)).map(([name, b64]) => [name, Buffer.from(str(b64, name), 'base64')]));
}

function monoOf(wav: Buffer): { rate: number; data: Buffer } {
  let rate = 0;
  for (let at = 12; at + 8 <= wav.length;) {
    const id = wav.toString('latin1', at, at + 4), size = wav.readUInt32LE(at + 4);
    if (id === 'fmt ') {
      if (wav.readUInt16LE(at + 10) !== 1 || wav.readUInt16LE(at + 22) !== 16) throw Error(`${SPEAKS}'s audio isn't 16-bit mono`);
      rate = wav.readUInt32LE(at + 12);
    }
    if (id === 'data') return { rate, data: wav.subarray(at + 8, at + 8 + size) };
    at += 8 + size + (size % 2);
  }
  throw Error(`${SPEAKS}'s audio has no data chunk`);
}
function wavOf(data: Buffer, rate: number): Buffer {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0, 'latin1'); h.writeUInt32LE(36 + data.length, 4); h.write('WAVEfmt ', 8, 'latin1'); h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(rate, 24); h.writeUInt32LE(2 * rate, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36, 'latin1'); h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}
async function takeOf(wav: Buffer, record: JsonObject): Promise<Take> {
  const { rate, data } = monoOf(wav);
  const samples = data.length / 2;
  const pcm = Buffer.alloc(4 * samples);
  for (let i = 0; i < samples; i++) pcm.writeFloatLE(data.readInt16LE(2 * i) / 32768, 4 * i);
  const heard = await ask(HEARS, { sample_rate: rate, channels: 1, locale: 'en', names: [] }, { pcm: pcm.toString('base64') });
  return { wav, seconds: samples / rate, speech: { ...record, samples, audio_sha256: sha256(wav) }, transcript: JSON.parse(heard['transcript']!.toString('utf8')) as JsonObject };
}
export async function speak(say: string, voice: string): Promise<Take> {
  const made = await ask(SPEAKS, { say, voice, rate: 1 }, {});
  return takeOf(made['audio']!, JSON.parse(made['record']!.toString('utf8')) as JsonObject);
}
export async function cutFromEnd(take: Take, seconds: number): Promise<Take> {
  const { rate, data } = monoOf(take.wav);
  return takeOf(wavOf(data.subarray(0, data.length - 2 * Math.round(seconds * rate)), rate), take.speech);
}
