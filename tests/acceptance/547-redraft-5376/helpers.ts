import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import {
  CACHE_BUDGET, MATCH_ID, STEPS,
  matchPiece, matchProgram, recordedTrack, seekTargets, terrainMap, type Layout,
} from './match.ts';

export const ID = '#547.636c1d36';
export const REPO = fileURLToPath(new URL('../../../', import.meta.url)).replace(/\/$/, '');
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
const CHUNK = 6_000;

export type Reply = Record<string, any>;

export const tilde = (text: string): string => text.split(homedir()).join('~').split(tmpdir()).join('<tmp>');
export const shown = (value: unknown, most = 1500): string => tilde(JSON.stringify(value) ?? String(value)).slice(0, most);
export const fmt = (n: number): string => n.toLocaleString('en-US');

export function builtLogic(): Promise<string> {
  const env: NodeJS.ProcessEnv = {
    ...process.env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
    ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}),
  };
  const bin = join(TARGET, 'release', 'deep-logic');
  return new Promise((done, failed) => {
    const child = spawn('cargo', ['build', '--locked', '--release', '-p', 'deep-logic', '--bin', 'deep-logic'], { cwd: REPO, env, stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk: string) => { stderr = (stderr + chunk).slice(-20_000); });
    child.on('error', (error) => failed(Error(`BLOCKED: cargo could not start: ${error.message}`)));
    child.on('close', (code) => (code === 0 && existsSync(bin)
      ? done(bin)
      : failed(Error(`BLOCKED: cargo build --locked --release -p deep-logic --bin deep-logic exited ${code}: ${tilde(stderr).slice(-3000)}`))));
  });
}

export interface Logic { call(line: Reply): Promise<Reply>; timed(line: Reply): Promise<{ reply: Reply; ms: number }>; end(): Promise<void> }

export function logic(bin: string): Logic {
  const child = spawn(bin, [], { cwd: REPO, stdio: ['pipe', 'pipe', 'pipe'] });
  let stderr = '';
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (chunk: string) => { stderr = (stderr + chunk).slice(-20_000); });
  child.stdin.on('error', () => undefined);
  const waiting: ((line: string | null) => void)[] = [];
  createInterface({ input: child.stdout, crlfDelay: Infinity }).on('line', (line) => waiting.shift()?.(line));
  const closed = new Promise<void>((done) => child.on('close', () => {
    while (waiting.length) waiting.shift()!(null);
    done();
  }));
  const call = (line: Reply): Promise<Reply> => new Promise((done, failed) => {
    waiting.push((text) => (text === null
      ? failed(Error(`deep-logic ended before it answered ${String(line['call'])}: ${tilde(stderr).slice(-2000)}`))
      : done(JSON.parse(text) as Reply)));
    child.stdin.write(`${JSON.stringify(line)}\n`);
  });
  return {
    call,
    async timed(line) {
      const began = performance.now();
      const reply = await call(line);
      const ms = performance.now() - began;
      return { reply, ms };
    },
    async end() {
      child.stdin.end();
      await closed;
    },
  };
}

export interface StepFuel { least: number; most: number; mean: number; steps: number }
export interface Played {
  d: Logic;
  session: string;
  targets: number[];
  straight: Map<number, unknown>;
  fuel: StepFuel;
  failedAt: number | null;
  cache: string;
}

export async function answered(d: Logic, line: Reply, what: string): Promise<Reply> {
  const reply = await d.call(line);
  if (reply['ok'] !== true) throw Error(`${what}: deep-logic refused ${String(line['call'])}: ${shown(reply)}`);
  return reply;
}

export async function playedMatch(bin: string): Promise<Played> {
  const d = logic(bin);
  const map = terrainMap();
  const mapSha = createHash('sha256').update(map).digest('hex');
  const probe = await answered(d, { call: 'check', piece: matchPiece(matchProgram(null), map, mapSha) }, 'the layout of the match');
  const layout = probe['items']?.[MATCH_ID]?.['layout'] as Layout;
  const piece = matchPiece(matchProgram(layout), map, mapSha);
  const cache = mkdtempSync(join(tmpdir(), 'deep-547-redraft-5376-cache-'));
  const opened = await answered(d, { call: 'open', piece, track: recordedTrack(), cache: { dir: cache, budget: CACHE_BUDGET } }, 'opening the recorded match');
  const session = String(opened['session']);
  const targets = seekTargets();
  const stops = [...new Set([...targets, STEPS - 1])].sort((a, b) => a - b);
  const straight = new Map<number, unknown>();
  let [least, most, total, steps, at] = [Infinity, 0, 0, 0, -1];
  let failedAt: number | null = null;
  for (const stop of stops) {
    while (at < stop) {
      const to = Math.min(stop, at + CHUNK);
      const reply = await answered(d, { call: 'step', session, to }, `playing the match to step ${fmt(to)}`);
      for (const record of reply['steps'] as Reply[]) {
        const item = record['items']?.[MATCH_ID];
        if (!item) continue;
        if (item['failed'] === true && failedAt === null) failedAt = Number(record['step']);
        const fuel = Number(item['fuel']);
        least = Math.min(least, fuel);
        most = Math.max(most, fuel);
        total += fuel;
        steps += 1;
      }
      if (reply['failed'] && Object.keys(reply['failed']).length && failedAt === null) failedAt = to;
      at = to;
      if (at === stop) straight.set(stop, reply['deep_hash']);
    }
  }
  return { d, session, targets, straight, fuel: { least, most, mean: total / Math.max(1, steps), steps }, failedAt, cache };
}

export async function ended(played: Played | undefined): Promise<void> {
  if (!played) return;
  await played.d.end();
  rmSync(played.cache, { recursive: true, force: true });
}

export function cacheBytes(dir: string): number {
  return readdirSync(dir).reduce((sum, name) => sum + statSync(join(dir, name)).size, 0);
}

export interface Landed { n: number; to: number; from: number; rerun: number; ms: number; hash: unknown; reply: Reply }

export async function seekPass(played: Played): Promise<Landed[]> {
  const out: Landed[] = [];
  for (const [index, to] of played.targets.entries()) {
    const { reply, ms } = await played.d.timed({ call: 'seek', session: played.session, to });
    const from = Number(reply['from']);
    out.push({ n: index + 1, to, from, rerun: to + 1 - from, ms, hash: reply['deep_hash'], reply });
  }
  return out;
}

export const seekLine = (s: Landed): string =>
  `seek ${s.n} to step ${fmt(s.to)} restored step ${fmt(s.from)} and re-ran ${fmt(s.rerun)} steps in ${(s.ms / 1000).toFixed(3)} s`;

