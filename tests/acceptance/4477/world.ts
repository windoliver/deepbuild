import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { openAsks } from '../../../packages/asks/src/index.ts';
import { openExtensionHost, openTrust, type ExtensionHost } from '../../../packages/extension-host/src/index.ts';
import { openRecord } from '../../../packages/record/src/index.ts';
import { openSupervisor } from '../../../packages/supervisor/src/index.ts';
import { atEnd, tempDir } from './temp.ts';

export const AGENT = 'session:01K8A0000000000000000AGENT';
const DAY = 86_400_000;

export interface World { host: ExtensionHost; root: string }
export async function openWorld(): Promise<World> {
  const dir = tempDir('world');
  const root = join(dir, 'deepbuild');
  mkdirSync(root);
  const now = Date.now;
  const record = await openRecord({ path: join(dir, 'ledger.db'), now });
  atEnd(() => record.close());
  const asks = await openAsks({ record, now, deliver: () => undefined });
  const supervisor = await openSupervisor({ record, asks, now, settings: { asks: { unblock: { deadline_ms: DAY } } } });
  atEnd(() => supervisor.close());
  const trust = await openTrust({ record, now });
  const host = await openExtensionHost({ record, asks, supervisor, trust, home: root, release: [], now });
  atEnd(() => host.close());
  await host.ready();
  return { host, root };
}
const keptAt = (root: string, file: string): Record<string, unknown> => {
  const path = join(root, 'extensions', file);
  return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown> : {};
};
export const boundKeys = (root: string): Record<string, unknown> => keptAt(root, 'keys.json');
export const installedIds = (root: string): string[] => Object.keys(keptAt(root, 'installed.json')).sort();
export const outcomeOf = (attempt: Promise<unknown>): Promise<string> => attempt.then(() => 'installed', (error: unknown) => `refused: ${error instanceof Error ? error.message : String(error)}`);
