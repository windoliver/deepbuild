import { existsSync, readFileSync, readlinkSync, renameSync, rmSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import type { Root } from './paths.js';
import { writeSynced } from './synced-write.js';
import type { Durable } from './vfs.js';
import { startOf } from './wire.js';

export type Promotion = { commit: string; previous: string; pid: number; start: number; record?: string; why?: string };
export type Notice = { commit: string; restored: string; why: string };

const UNJUDGED = 'the promotion ended before its health check answered';

export const versionsOf = (root: Root): string => join(root.dir, 'versions');
const file = (versions: string) => join(versions, 'promotion.json');
export const recordCopy = (versions: string): string => join(versions, 'promotion-record');

export function inNow(versions: string): string | undefined {
  try { return readlinkSync(join(versions, 'current')).split('/').filter(Boolean).at(-1); } catch { return undefined; }
}

export function switchTo(versions: string, name: string): void {
  const link = join(versions, `.current-${process.pid}`);
  rmSync(link, { force: true });
  symlinkSync(name, link);
  renameSync(link, join(versions, 'current'));
}

export function readPromotion(versions: string): Promotion | undefined {
  try { return JSON.parse(readFileSync(file(versions), 'utf8')) as Promotion; } catch { return undefined; }
}

export function writePromotion(versions: string, promotion: Promotion): void {
  writeSynced(file(versions), Buffer.from(`${JSON.stringify(promotion)}\n`));
}

export function endPromotion(versions: string): void {
  rmSync(file(versions), { force: true });
  rmSync(recordCopy(versions), { recursive: true, force: true });
}

export async function promoterRuns(promotion: Promotion): Promise<boolean> {
  try { process.kill(promotion.pid, 0); } catch { return false; }
  const start = await startOf(promotion.pid);
  return !promotion.start || (start !== undefined && Date.parse(start) === promotion.start);
}

export async function settlePromotion(root: Root, durable: Durable): Promise<'hand back' | Notice | undefined> {
  const versions = versionsOf(root);
  const promotion = readPromotion(versions);
  if (!promotion) return undefined;
  const now = inNow(versions);
  const judging = promotion.why === undefined && (await promoterRuns(promotion));
  if (now === promotion.commit) {
    if (judging) return undefined;
    switchTo(versions, promotion.previous);
    return 'hand back';
  }
  if (now !== promotion.previous) return undefined;
  if (promotion.record && existsSync(join(promotion.record, 'ledger.db')) && (await import('@deepbuild/record')).newerSchema(root.ledger) !== undefined) await (await import('./backup.js')).restoreFrom(root, promotion.record, durable);
  if (judging) return undefined;
  return { commit: promotion.commit, restored: promotion.previous, why: promotion.why ?? UNJUDGED };
}
