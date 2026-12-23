import type { HookRef } from './wire.js';

const LATE_KEPT_MS = 60_000;

export type CarriedBy = Map<string, string>;

export function untell(told: CarriedBy | undefined, hook: Omit<HookRef, 'session'>): void {
  for (const [rule, carrier] of told ?? []) if (carrier === hook.id || (hook.event === 'SessionStart' && carrier < hook.id)) told!.delete(rule);
}

export class LateHooks {
  private readonly spooled = new Map<string, number>();

  has(id: string): boolean { return this.spooled.has(id); }
  add(id: string): void {
    const now = Date.now();
    for (const [old, at] of this.spooled) { if (at > now - LATE_KEPT_MS) break; this.spooled.delete(old); }
    this.spooled.set(id, now);
  }
}
