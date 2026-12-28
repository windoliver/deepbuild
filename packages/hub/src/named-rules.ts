import { isRecord as isObj } from '@deepbuild/contracts/json';
import { ASKED, CLOSE_AFTER_PASS, ONE_PR } from './rule-drafts.js';
import type { Gated, HookMeta } from './wire.js';

export const NAMED_RULES: Record<string, 'push' | 'pr' | 'merge' | 'commit' | 'send' | 'delete'> = { 'push-needs-ask': 'push', 'pr-needs-ask': 'pr', 'merge-needs-ask': 'merge', 'merge-names-head': 'merge', 'send-needs-ask': 'send', 'delete-needs-ask': 'delete', ...ASKED };
export const namedEffect = (n: string): NonNullable<Gated['named']>[number]['effect'] | undefined => NAMED_RULES[n] ?? (n === ONE_PR ? 'pr' : n === CLOSE_AFTER_PASS ? 'close' : undefined);
export function mergeNamed(meta: HookMeta, data: Record<string, unknown>): NonNullable<Gated['merge']> {
  const read = Object.values(meta.notes ?? {}).find((n) => n.startsWith('merge'));
  if (read !== undefined) {
    const part = (name: string) => new RegExp(`\\b${name}=(\\S+)`).exec(read)?.[1];
    const [pr, head] = [part('pr'), part('head')];
    return { ...(pr ? { pr } : {}), ...(head ? { head } : {}), ...(/ auto\b/.test(read) ? { auto: true } : {}), ...(/ disable\b/.test(read) ? { disable: true } : {}), ...(/ blind\b/.test(read) ? { blind: true } : {}) };
  }
  const input = isObj(meta.call?.input) ? meta.call.input : {};
  const pr = input.pullNumber ?? input.pull_number;
  return data.effect === 'merge' ? { ...(typeof input.sha === 'string' ? { head: input.sha } : {}), ...(pr !== undefined ? { pr: String(pr) } : {}) } : {};
}
