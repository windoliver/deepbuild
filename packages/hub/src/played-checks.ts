import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Asks } from '@deepbuild/asks';
import type { CheckResult, CheckSpec } from '@deepbuild/conformance';
import { isRecord as isObj } from '@deepbuild/contracts';
import { packageDigest, type ExtensionHost, type ReleaseEntry } from '@deepbuild/extension-host';
import type { Connection, RecordStore } from '@deepbuild/record';
import type { CheckKinds } from './checks-port.js';
import { playedCheck, PLAYTEST_PLUGIN, type DocSpec } from './doc-checks.js';
import { DAY } from './hub-shared.js';

const SHIPPED_FOLDERS = ['playtest', 'game-project'].map((name) => fileURLToPath(new URL(`../../checks/${name}/`, import.meta.url)));

export interface PlayedChecksOptions {
  safe: () => boolean;
  extensions: () => ExtensionHost | undefined;
  raw: RecordStore['raw'];
  asks: () => Pick<Asks, 'raise'>;
  connection: (by: Partial<Connection>) => Connection;
  agentOf: (session: string) => string | undefined;
  registry: () => Promise<unknown[]>;
  kinds: () => Promise<CheckKinds>;
  canvasCheck: (run: { run: string; check: string; claim: string }, spec: DocSpec) => Promise<CheckResult & { stdout: string }>;
  unsaved: (spec: DocSpec) => Promise<(CheckResult & { stdout: string }) | undefined>;
  now: () => number;
}

export class PlayedChecks {
  private shipped?: (ReleaseEntry & { folder: string })[];
  private readonly loads = new Map<string, Promise<void>>();

  constructor(private readonly o: PlayedChecksOptions) {}

  private get entries(): (ReleaseEntry & { folder: string })[] {
    return (this.shipped ??= this.o.safe() ? [] : SHIPPED_FOLDERS.filter((folder) => existsSync(join(folder, 'deepbuild.json'))).map((folder) => {
      const { id, version } = JSON.parse(readFileSync(join(folder, 'deepbuild.json'), 'utf8')) as ReleaseEntry;
      return { folder, id, version, digest: packageDigest(folder) };
    }));
  }

  release(): ReleaseEntry[] {
    return this.entries.map(({ id, version, digest }) => ({ id, version, digest }));
  }

  load(plugin: string): Promise<void> {
    const s = this.entries.find((x) => x.id === plugin);
    const extensions = this.o.extensions();
    if (!s || !extensions) return Promise.resolve();
    const loading = this.loads.get(plugin) ?? (async () => {
      if ((await extensions.installed()).some((p) => p.id === s.id && p.digest === s.digest)) return;
      const pkg = await extensions.install({ from: s.folder, builtBy: null });
      await extensions.check(pkg);
      const load = await extensions.load(pkg);
      if (load.status === 'refused') process.stderr.write(`deep hub: the release's ${s.id}@${s.version} not loaded: ${load.reason}\n`);
    })().catch((error: unknown) => { process.stderr.write(`deep hub: the release's ${s.id}@${s.version} wasn't installed: ${error instanceof Error ? error.message : String(error)}\n`); });
    this.loads.set(plugin, loading);
    return loading;
  }

  async documentCheck(run: { run: string; check: string; claim: string }, spec: DocSpec, play: (kinds: CheckKinds, input: CheckSpec) => Promise<CheckResult & { runs?: unknown[] }>): Promise<CheckResult & { stdout: string }> {
    const kinds = await this.o.kinds();
    if (kinds.plugin(spec.kind) !== PLAYTEST_PLUGIN) return this.o.canvasCheck(run, spec);
    return (await this.o.unsaved(spec)) ?? playedCheck(spec, {
      modules: async () => (await this.o.registry()).map((m) => String(isObj(m) ? m.name : m)),
      run: (input) => play(kinds, input),
      blocked: (ask) => this.unblock(run, ask),
    });
  }

  async unblock(run: { check: string; claim: string }, ask: Record<string, unknown>): Promise<void> {
    const [owner] = (await this.o.raw(`SELECT session_id FROM claims WHERE id = ?`, [run.claim.slice('claim:'.length)])) as { session_id: string | null }[];
    const session = owner?.session_id ?? undefined;
    const by = session ? { session, agent: this.o.agentOf(session) ?? 'claude-code' } : {};
    await this.o.asks().raise(this.o.connection(by), 'check.unblock', { ...ask, deadline: this.o.now() + 2 * DAY, unblocks: [run.claim], proves: run.check })
      .catch((error: unknown) => process.stderr.write(`deep hub: ${run.check}'s unblock ask wasn't raised: ${error instanceof Error ? error.message : String(error)}\n`));
  }
}
