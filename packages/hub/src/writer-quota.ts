import { performance } from 'node:perf_hooks';

export const DEFAULT_PATCHES_PER_S = 10;

const SECOND_MS = 1000;

export class PatchRate {
  private readonly admitted = new Map<string, number[]>();

  constructor(private readonly now: () => number = () => performance.now()) {}

  admit(writer: string): number | undefined {
    const now = this.now();
    const times = (this.admitted.get(writer) ?? []).filter((t) => t > now - SECOND_MS);
    this.admitted.set(writer, times);
    if (times.length < DEFAULT_PATCHES_PER_S) {
      times.push(now);
      return undefined;
    }
    return Math.ceil(times[0]! + SECOND_MS - now);
  }
}

export function overQuota(retryAfterMs: number): Record<string, unknown> {
  return {
    outcome: 'refused',
    issues: [{
      code: 'over_quota',
      severity: 'error',
      ids: [],
      path: 'patch',
      actual: null,
      what: `this writer's ${DEFAULT_PATCHES_PER_S} patches a second are spent`,
      fix: 'Send fewer patches a second, or coalesce them.',
      retry_after_ms: retryAfterMs,
    }],
  };
}
