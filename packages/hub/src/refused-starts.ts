import { clockTime } from '@deepbuild/contracts';
import type { Plant } from './plant.js';

const FIRST_WAIT_MS = 10_000;
const LONGEST_WAIT_MS = 5 * 60_000;

interface Refusal { reason: string; at: number; wait: number; next: number; busy: boolean }
export interface Unstarted { started: false; why: string; busy: boolean }

const refusedFor = (reason: string): string => `its start was refused: ${reason}`;
export const reasonOf = (words: string): string => words.slice(0, 8000).replace(/[\uD800-\uDBFF]$/, '');
export const ownKey = (ask: string, issue: number): string => `${ask} #${issue}`;

export class RefusedStarts {
  private readonly refusals = new Map<string, Refusal>();
  constructor(private readonly o: { now(): number; plant: Plant | undefined }) {}

  refuse(key: string, reason: string, busy: boolean): Unstarted {
    const wait = Math.min(2 * (this.refusals.get(key)?.wait ?? FIRST_WAIT_MS / 2), LONGEST_WAIT_MS);
    const at = this.o.now();
    this.refusals.set(key, { reason, at, wait, next: at + wait, busy });
    return { started: false, why: refusedFor(reason), busy };
  }
  waiting(keys: string[]): Unstarted | undefined {
    if (this.o.plant === 'refused-start-no-wait') return undefined;
    const holding = this.o.plant === 'refused-agent-holds-run' ? [...this.refusals.keys()] : keys;
    const r = holding.map((k) => this.refusals.get(k)).find((x) => x && this.o.now() < x.next);
    return r && { started: false, why: refusedFor(r.reason), busy: r.busy };
  }
  told(...keys: string[]): string[] {
    return keys.flatMap((k) => this.refusals.get(k)?.reason ?? []);
  }
  forget(...keys: string[]): void {
    for (const k of keys) this.refusals.delete(k);
  }
  forgetBefore(began: number, ...keys: string[]): void {
    this.forget(...keys.filter((k) => (this.refusals.get(k)?.at ?? began) < began));
  }
  withNextTry<R extends { issue: number; waits_on: string | null }>(ask: string, row: R): R {
    const r = [this.refusals.get(ownKey(ask, row.issue)), ...this.refusals.values()].find((x) => x && refusedFor(x.reason) === row.waits_on);
    return r ? { ...row, waits_on: `its next try at ${clockTime(r.next)}; ${row.waits_on}` } : row;
  }
}
