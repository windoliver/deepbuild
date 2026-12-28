import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { FLICKS } from './lib.mjs';

export const TIMES = 120;
export const SUITES = ['489', '495'];

const sha256 = (text) => createHash('sha256').update(text).digest('hex');

function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function spanFlicks(doc) {
  const span = doc?.transport?.span;
  const seconds = typeof span === 'string' && /^\d+(\.\d+)?s$/.test(span) ? Number(span.slice(0, -1)) : 6;
  return Math.max(1, Math.round(seconds * FLICKS));
}

export function sampledTimes(fixture, seed) {
  const span = spanFlicks(fixture.doc);
  const rand = seeded(seed);
  const times = new Set();
  while (times.size < TIMES) times.add(Math.floor(rand() * span));
  return [...times].sort((a, b) => a - b);
}

export function shuffled(xs, seed) {
  const rand = seeded(seed);
  const out = [...xs];
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}

export function fixturesOf(recorded) {
  const seen = new Map();
  for (const { suite, via, line } of recorded) {
    if (!line || typeof line !== 'object' || line.planted !== undefined || !line.doc) continue;
    const { times: _times, timing: _timing, ...fixture } = line;
    const key = JSON.stringify(fixture);
    if (!seen.has(key)) seen.set(key, { suite, via, sha256: sha256(key), fixture });
  }
  return [...seen.values()];
}

function answerHash(bin, line) {
  const run = spawnSync(bin, ['eval'], { input: `${JSON.stringify(line)}\n`, encoding: 'utf8', maxBuffer: 1 << 29, timeout: 3_600_000, killSignal: 'SIGKILL' });
  if (run.error || run.status !== 0) throw Error(`deep-motion eval exited ${run.status ?? run.error?.message}: ${String(run.stderr).slice(-2000)}`);
  const answers = run.stdout.split('\n').filter((l) => l !== '');
  if (answers.length !== 1) throw Error(`deep-motion eval gave ${answers.length} answers to one line`);
  const answer = JSON.parse(answers[0]);
  if (!answer.ok) return { ok: false, hash: sha256(JSON.stringify(answer)) };
  const hash = createHash('sha256').update('[');
  [...answer.frames].sort((a, b) => a.t - b.t).forEach((frame, i) => hash.update(`${i ? ',' : ''}${JSON.stringify(frame)}`));
  return { ok: true, hash: hash.update(']').digest('hex') };
}

export function hashesOf(bin, fixtures, extra = {}) {
  return fixtures.map(({ suite, via, sha256: id, fixture }, k) => {
    const times = sampledTimes(fixture, 2659 + k);
    const played = answerHash(bin, { ...fixture, ...extra, times });
    const sought = answerHash(bin, { ...fixture, ...extra, times: shuffled(times, 9562 + k) });
    return { fixture: id, suite, via, ok: played.ok, played: played.hash, sought: sought.hash };
  });
}
