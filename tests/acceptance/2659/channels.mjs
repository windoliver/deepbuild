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

export function hashesOf(bin, fixtures, extra = {}) {
  const lines = [];
  for (const [k, { fixture }] of fixtures.entries()) {
    const times = sampledTimes(fixture, 2659 + k);
    lines.push({ ...fixture, ...extra, times }, { ...fixture, ...extra, times: shuffled(times, 9562 + k) });
  }
  const run = spawnSync(bin, ['eval'], { input: `${lines.map((l) => JSON.stringify(l)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 3_600_000, killSignal: 'SIGKILL' });
  if (run.error || run.status !== 0) throw Error(`deep-motion eval exited ${run.status ?? run.error?.message}: ${String(run.stderr).slice(-2000)}`);
  const answers = run.stdout.split('\n').filter((l) => l !== '').map((l) => JSON.parse(l));
  if (answers.length !== lines.length) throw Error(`deep-motion eval gave ${answers.length} answers to ${lines.length} lines`);
  return fixtures.map(({ suite, via, sha256: id }, k) => {
    const [played, sought] = [answers[2 * k], answers[2 * k + 1]];
    const byTime = (answer) => (answer.ok ? JSON.stringify([...answer.frames].sort((a, b) => a.t - b.t)) : JSON.stringify(answer));
    return { fixture: id, suite, via, ok: played.ok === true, played: sha256(byTime(played)), sought: sha256(byTime(sought)) };
  });
}
