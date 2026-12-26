import { createHash } from 'node:crypto';
import type { Shown } from './pages.ts';

const LIMIT = 1.5;
const FEWEST_ROUNDS = 3;
const PAST_ANY_LOAD = 4;

export interface Round { large: number; small: number }
export function judgeSeeks(rounds: readonly Round[]): { status: 'PASS' | 'FAIL' | 'INCONCLUSIVE'; shown: string } {
  const large = rounds.map((round) => round.large), small = rounds.map((round) => round.small);
  const best = Math.min(...large) / Math.min(...small);
  const apart = Math.min(...large) / Math.max(...small);
  const enough = rounds.length >= FEWEST_ROUNDS;
  const status = apart > PAST_ANY_LOAD || (enough && apart > LIMIT) ? 'FAIL' : enough && best <= LIMIT ? 'PASS' : 'INCONCLUSIVE';
  const seconds = (all: number[]): string => all.map((ms) => (ms / 1000).toFixed(2)).join(', ');
  return { status, shown: `16 MiB: ${seconds(large)} s; 640 KiB: ${seconds(small)} s; best against best ${best.toFixed(2)} times, at most ${LIMIT}` };
}

export interface Recorded { digest: string; at: Record<string, { hash: string; state: number[] }> }
export const digestOf = (walk: readonly Shown[]): string =>
  createHash('sha256').update(walk.map(({ step, hash, state }) => `${step} ${hash} ${JSON.stringify(state)}\n`).join('')).digest('hex');
export const heldAt = ({ hash, state }: Shown): string => `${hash} ${JSON.stringify(state)}`;

export function hashFailures(what: string, walk: readonly Shown[], base: Recorded): string[] {
  const byStep = new Map(walk.map((shown) => [String(shown.step), heldAt(shown)]));
  const named = Object.entries(base.at).flatMap(([step, { hash, state }]) => {
    const want = `${hash} ${JSON.stringify(state)}`, got = byStep.get(step);
    return got === want ? [] : [`${what}: step ${step} holds ${String(got)}, at the base ${want}`];
  });
  const digest = digestOf(walk);
  return digest === base.digest ? named : [...named, `${what}: the digest of its ${walk.length} steps is ${digest}, at the base ${base.digest}`];
}
