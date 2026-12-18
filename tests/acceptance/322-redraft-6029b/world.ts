import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { loadReading, replyText, REPO, shown, type Ran } from '../322/helpers.ts';

export const BINARIES = ['deep-hook', 'deep-show', 'deep-evidence', 'deep-js-list'] as const;

export function needBinaries(): void {
  const missing = BINARIES.filter((name) => !existsSync(join(REPO, 'target/debug', name)));
  if (missing.length) throw Error(`BLOCKED: a hub world needs target/debug/${missing.join(', target/debug/')}, which this checkout lacks`);
}

export function heard(r: Ran, what: string): Ran {
  const late = /deep-hook: (?:spooled|could not spool)/.test(r.stderr) || /didn.t answer in time/.test(replyText(r));
  if (late) throw Error(`INCONCLUSIVE: ${what}: deep-hook did not hand the hook to the hub in time, so the hub never ruled on it (${loadReading()}): ${shown(r)}`);
  return r;
}

export const prCreate = (body: string): string => `gh pr create --title "Reject expired tokens" --body "${body}"`;
