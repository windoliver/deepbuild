import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { constants, copyFileSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const SHOW = 'deep-show';
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
const CARGO_ENV: NodeJS.ProcessEnv = {
  CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
  CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
  ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}),
};
const MIB = 1024 * 1024;

export const TIMEOUT = 5_400_000;
export const AC5 = 'AC5 #928.a07af53a';
export const FLICKS = 705_600_000;
export const RATE = 48_000;
export const BLOCK_FLICKS = (128 * FLICKS) / RATE;

const places: [string, string][] = [];
for (const [path, word] of [[tmpdir(), '<tmp>'], [REPO, '<checkout>'], [homedir(), '~']] as const) {
  for (const form of new Set([path, existsSync(path) ? realpathSync(path) : path])) places.push([form.replace(/\/+$/, ''), word]);
}
export const tidy = (text: string): string => places.reduce((said, [path, word]) => said.split(path).join(word), text);
export const show = (v: JsonValue | undefined, most = 1500): string => tidy((JSON.stringify(v) ?? 'undefined').slice(0, most));
export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}; this is not a pass`); };

export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object, got ${show(v, 600)}`).toBe(true);
  return v as JsonObject;
}
function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is an array, got ${show(v, 600)}`).toBe(true);
  return v as JsonValue[];
}
function num(v: JsonValue | undefined, what: string): number {
  expect(typeof v === 'number' && Number.isFinite(v), `${what} is a finite number, got ${show(v, 200)}`).toBe(true);
  return v as number;
}

function buildShow(to: string): string {
  const args = ['build', '--locked', '--bin', SHOW];
  const ran = spawnSync('cargo', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * MIB, env: { ...process.env, ...CARGO_ENV } });
  if (ran.error) return `cargo could not run: ${ran.error.message}`;
  if (ran.status !== 0) return `cargo ${args.join(' ')} failed:\n${tidy(ran.stderr).slice(-4000)}`;
  copyFileSync(join(TARGET, 'debug', SHOW), to, constants.COPYFILE_FICLONE);
  return '';
}
export function useShow(): () => string {
  let folder = '';
  let bin = '';
  let error = '';
  beforeAll(() => {
    const lent = process.env['DEEP_BIN_DIR'];
    if (lent && existsSync(join(lent, SHOW))) {
      bin = join(lent, SHOW);
      return;
    }
    folder = mkdtempSync(join(tmpdir(), 'deep-928-web-bins-'));
    bin = join(folder, SHOW);
    error = buildShow(bin);
  }, TIMEOUT);
  afterAll(() => { if (folder) rmSync(folder, { recursive: true, force: true }); });
  return () => {
    expect(error, `${SHOW} builds on this host`).toBe('');
    return bin;
  };
}
export function useTemp(): () => string {
  const made: string[] = [];
  afterEach(() => { for (const folder of made.splice(0)) rmSync(folder, { recursive: true, force: true }); });
  return () => {
    const folder = mkdtempSync(join(tmpdir(), 'deep-928-web-'));
    made.push(folder);
    return folder;
  };
}

const AGENT: JsonObject = { thread: 'thread-928', name: 'Test agent: the web player', process: { pid: 4100, start: 1_000 } };
const PROCESSES: JsonObject[] = [
  { pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 },
  { pid: 4100, ppid: 3001, start: 1_000 },
];
const YOUR_SHELL: JsonObject = { pid: 3002, start: 3_000 };

export const presentCall = (doc: string, document: JsonObject): JsonObject => ({ call: 'deep show', peer: YOUR_SHELL, doc, document, include: ['issues'] });
export const webExportCall = (doc: string, out: string, track: JsonObject[]): JsonObject => ({ call: 'export', doc, out, video: { codec: 'web' }, track });
export interface Span { from: number; to: number }
export const mediaMixCall = (doc: JsonObject, span: Span, track: JsonObject[]): JsonObject => ({ call: 'media_mix', doc, segments: [{ from: span.from, to: span.to }], track });

export function runShow(bin: string, evidence: string, doc: string, calls: JsonObject[], what: string): JsonObject[] {
  const scenario: JsonObject = {
    evidence, sessions: { 'sess-928': AGENT }, processes: PROCESSES, panels: { main: { rect: [0, 0, 1280, 720] } }, docs: { [doc]: { panel: 'main' } }, record: {}, calls,
  };
  const ran = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 1024 * MIB, timeout: 3_600_000, killSignal: 'SIGKILL' });
  expect(ran.error?.message ?? '', `${what}: deep-show run starts and ends within an hour`).toBe('');
  const stdout = ran.stdout ?? '';
  expect(ran.status, `${what}: deep-show run exits 0; stdout: ${tidy(stdout.slice(0, 1200))}; stderr: ${tidy((ran.stderr ?? '').slice(-1200))}`).toBe(0);
  const lines = stdout.split('\n').filter((line) => line !== '');
  expect(lines.length, `${what}: deep-show run writes one answer line`).toBe(1);
  const answer = obj(JSON.parse(lines[0]!) as JsonValue, `${what}: the answer`);
  expect(answer['ok'], `${what}: deep-show run takes the scenario; it answers ${show(answer)}`).toBe(true);
  const replies = arr(answer['replies'], `${what}: replies`).map((reply, i) => obj(reply, `${what}: replies[${i}]`));
  expect(replies.length, `${what}: deep-show run answers one reply a call`).toBe(calls.length);
  return replies;
}

export const sha256 = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');
export function putEvidence(evidence: string, bytes: Uint8Array): string {
  const hash = sha256(bytes);
  mkdirSync(join(evidence, hash.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, hash.slice(0, 2), hash.slice(2)), bytes);
  return hash;
}
export function toneWav(hz: number, seconds: number): Buffer {
  const frames = seconds * RATE;
  const bytes = Buffer.alloc(44 + frames * 2);
  bytes.write('RIFF', 0, 'latin1');
  bytes.writeUInt32LE(36 + frames * 2, 4);
  bytes.write('WAVEfmt ', 8, 'latin1');
  bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20);
  bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(RATE, 24);
  bytes.writeUInt32LE(RATE * 2, 28);
  bytes.writeUInt16LE(2, 32);
  bytes.writeUInt16LE(16, 34);
  bytes.write('data', 36, 'latin1');
  bytes.writeUInt32LE(frames * 2, 40);
  for (let i = 0; i < frames; i++) bytes.writeInt16LE(Math.round(6_000 * Math.sin((2 * Math.PI * hz * i) / RATE)), 44 + 2 * i);
  return bytes;
}

export interface BlockRow { t: number; pitch: number; sends: Record<string, number> }
export type Readings = Map<string, BlockRow[]>;
export const emitterName = (id: string): string => `emitter ${id}`;
export const voiceName = (spawn: string, occurrence: number): string => `voice ${occurrence} of spawn ${spawn}`;

function rowsOf(v: JsonValue | undefined, what: string): BlockRow[] {
  return arr(v, `${what}.blocks`).map((x, i) => {
    const at = `${what}.blocks[${i}]`;
    const row = obj(x, at);
    for (const field of ['gain', 'pan']) num(row[field], `${at}.${field}`);
    const sends = Object.entries(obj(row['sends'], `${at}.sends`)).map(([bus, dB]) => [bus, num(dB, `${at}.sends.${bus}`)] as const);
    return { t: num(row['t'], `${at}.t`), pitch: num(row['pitch'], `${at}.pitch`), sends: Object.fromEntries(sends) };
  });
}
function readingsOf(v: JsonValue | undefined, emitterRows: (emitter: JsonValue, what: string) => JsonValue | undefined, what: string): Readings {
  const held = obj(v, what);
  const out: Readings = new Map();
  for (const [id, emitter] of Object.entries(obj(held['emitters'], `${what}.emitters`))) {
    out.set(emitterName(id), rowsOf(emitterRows(emitter, `${what}.emitters.${id}`), `${what}.emitters.${id}`));
  }
  for (const [i, x] of arr(held['voices'], `${what}.voices`).entries()) {
    const voice = obj(x, `${what}.voices[${i}]`);
    const name = voiceName(String(voice['spawn']), num(voice['occurrence'], `${what}.voices[${i}].occurrence`));
    expect(out.has(name), `${what}.voices names ${name} once`).toBe(false);
    out.set(name, rowsOf(voice['blocks'], `${what}.voices[${i}]`));
  }
  for (const [name, rows] of out) if (rows.length === 0) out.delete(name);
  return out;
}
export const appReadings = (reply: JsonObject, what: string): Readings => {
  expect(isObject(reply['mix']), `${what}: media_mix answers a mix; it answers ${show(reply)}`).toBe(true);
  return readingsOf(reply['mix'], (emitter, at) => obj(emitter, at)['blocks'], `${what}: mix`);
};
export const playerReadings = (probed: JsonObject, what: string): Readings => {
  expect(isObject(probed['blocks']), `${what}: the player answers blocks: {emitters, voices}; its blocks are ${show(probed['blocks'], 300)} and it holds ${Object.keys(probed).join(', ')}`).toBe(true);
  return readingsOf(probed['blocks'], (emitter) => emitter, `${what}: blocks`);
};

const said = (sends: Record<string, number>): string => JSON.stringify(Object.fromEntries(Object.entries(sends).sort(([a], [b]) => (a < b ? -1 : 1))));
export function differences(app: Readings, player: Readings, what: string): string[] {
  const failures: string[] = [];
  for (const name of player.keys()) if (!app.has(name)) failures.push(`${what}: the player reads ${name}, which the app doesn't`);
  for (const [name, want] of app) {
    const got = player.get(name);
    if (!got) {
      failures.push(`${what}: the player reads no block of ${name}, the app ${want.length}`);
      continue;
    }
    if (got.length !== want.length) failures.push(`${what}: the player reads ${got.length} blocks of ${name}, the app ${want.length}`);
    want.forEach((row, i) => {
      const other = got[i];
      if (!other) return;
      const at = `${what}: ${name}, block ${row.t / BLOCK_FLICKS} (t ${row.t} flicks)`;
      if (other.t !== row.t) failures.push(`${at}: the player's row ${i} is at t ${other.t}`);
      if (other.pitch !== row.pitch) failures.push(`${at}: the pitch ratio is ${other.pitch} in the player, ${row.pitch} in the app`);
      if (said(other.sends) !== said(row.sends)) failures.push(`${at}: the sends are ${said(other.sends)} in the player, ${said(row.sends)} in the app`);
    });
  }
  return failures;
}
