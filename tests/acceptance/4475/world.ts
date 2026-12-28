import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { openAsks } from '../../../packages/asks/src/index.ts';
import { openExtensionHost, openTrust, type ExtensionHost, type InstallFrom, type Load } from '../../../packages/extension-host/src/index.ts';
import { openRecord, type Connection, type RecordStore } from '../../../packages/record/src/index.ts';
import { openSupervisor, type Supervisor } from '../../../packages/supervisor/src/index.ts';

export const DAY = 86_400_000;
export const YOU: Connection = { writer: 'app', actor: 'you', scope: 'you' };
export const message = (e: unknown): string => String((e as Error)?.message ?? e);
export const homeOf = (dir: string): string => join(dir, 'deepbuild');

export interface World {
  dir: string;
  home: string;
  record: RecordStore;
  sup: Supervisor;
  host: ExtensionHost;
  close(): Promise<void>;
}

export async function openWorld(dir: string): Promise<World> {
  const home = homeOf(dir);
  mkdirSync(home, { recursive: true });
  const now = Date.now;
  const record = await openRecord({ path: join(dir, 'ledger.db'), now });
  const asks = await openAsks({ record, now, deliver: () => undefined });
  const sup = await openSupervisor({ record, asks, now, settings: { asks: { unblock: { deadline_ms: 2 * DAY } } } });
  const trust = await openTrust({ record, now });
  const options = {
    record, supervisor: sup, trust, home, release: [], now, asks,
    http: async () => { throw new TypeError('fetch failed: no network in this suite'); },
    secrets: { get: async () => undefined, set: async () => undefined, delete: async () => undefined },
  };
  const host = await openExtensionHost(options as unknown as Parameters<typeof openExtensionHost>[0]);
  let closed = false;
  return {
    dir, home, record, sup, host,
    close: async () => {
      if (closed) return;
      closed = true;
      await host.close().catch(() => undefined);
      await sup.close().catch(() => undefined);
      await record.close().catch(() => undefined);
    },
  };
}

export interface Started { loads: Load[]; ready: string | null }
export async function hubStart(host: ExtensionHost): Promise<Started> {
  const loads: Load[] = [];
  for (const pkg of await host.installed()) {
    if (!host.checked(pkg)) await host.check(pkg).catch(() => undefined);
    loads.push(await host.load(pkg));
  }
  const ready = await host.ready().then(() => null, (e: unknown) => message(e));
  return { loads, ready };
}

export async function admit(host: ExtensionHost, from: string, grant?: InstallFrom['grant']): Promise<void> {
  const pkg = await host.install({ from, builtBy: null, ...(grant ? { grant } : {}) });
  const checked = await host.check(pkg);
  if (!checked.passed) throw Error(`BLOCKED: setup: ${pkg.id}@${pkg.version}'s conformance fails: ${checked.reasons.join('; ')}`);
  const load = await host.load(pkg);
  if (load.status !== 'loaded') throw Error(`BLOCKED: setup: ${pkg.id}@${pkg.version} didn't load: ${load.reason}`);
}

export async function versionAnswer(host: ExtensionHost, id: string): Promise<string> {
  const version = (await host.loaded()).find((l) => l.id === id)?.version;
  if (!version) return `refused: ${id} isn't loaded`;
  const r = await host.callAction({ action: `ext.${id.slice(id.indexOf('/') + 1)}.version`, target: { handle: `ext:${id}`, version }, input: {}, caller: YOU });
  return r.status === 'done' ? String((r.output as { value?: unknown } | null)?.value) : `refused: ${r.reason}`;
}
