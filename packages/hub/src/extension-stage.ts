import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import type { PlanInput } from '@deepbuild/asks';
import { canonicalize, sha256Hex } from '@deepbuild/contracts';
import { approvalOf, packageDigest, type Approval, type ExtensionHost, type Installed } from '@deepbuild/extension-host';
import { DAY, type Obj } from './hub-shared.js';
import { refuse, ulid } from './wire.js';

const HEALTH_MS = 5_000;
const HEALTH_STEP_MS = 100;
const ANSWER_MS = 10_000;
const sleep = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));
const why = (error: unknown): string => (error instanceof Error ? error.message : String(error));

interface Staged { stage: string; id: string; version: string; folder: string; digest: string; builtBy: string; approval: Approval; ask: string | null }
interface ExtensionStagesOptions {
  dir(): string;
  now(): number;
  extensions(): ExtensionHost | undefined;
  scratch(home: string): Promise<ExtensionHost>;
  raise(source: 'extension.activate', ask: Obj, plan: PlanInput): Promise<string>;
  raw(sql: string, params: string[]): Promise<unknown[]>;
  appendCore(kind: string, data: Obj): Promise<void>;
  panelKits(id: string): Promise<string | undefined>;
}

export class ExtensionStages {
  private readonly staged = new Map<string, Staged>();
  constructor(private readonly o: ExtensionStagesOptions) {}

  stage(params: Obj, agent: string | undefined): Obj {
    const { from, digest } = params;
    if (!this.staged.size) rmSync(this.o.dir(), { recursive: true, force: true });
    if (typeof from !== 'string' || !isAbsolute(from)) throw refuse('type', '/params/from', 'Give the package folder as an absolute path.', from);
    const builtBy = agent ?? params.built_by;
    if (typeof builtBy !== 'string' || !builtBy) throw refuse('type', '/params/built_by', 'Name who built the package: its agent session, or agent.', params.built_by);
    const manifest = manifestAt(from);
    if (typeof manifest.id !== 'string' || typeof manifest.version !== 'string') throw refuse('type', '/params/from', `${from}/deepbuild.json names no id and version to stage.`, from);
    const stage = ulid(this.o.now());
    const folder = join(this.o.dir(), stage);
    mkdirSync(this.o.dir(), { recursive: true });
    let copied: string;
    try {
      cpSync(from, folder, { recursive: true });
      copied = packageDigest(folder);
    } catch (error) {
      rmSync(folder, { recursive: true, force: true });
      throw refuse('type', '/params/from', `${from} can't be staged: ${why(error)}`, from);
    }
    if (copied !== digest) {
      rmSync(folder, { recursive: true, force: true });
      throw refuse('changed', '/params/digest', `${manifest.id}@${manifest.version}'s files' digest is ${copied}, not ${String(digest)}: it changed since it was built, so nothing is staged.`, digest);
    }
    const approval = approvalOf(manifestAt(folder), copied);
    const { id, version } = approval;
    this.staged.set(stage, { stage, id, version, folder, digest: copied, builtBy, approval, ask: null });
    return { stage, id, version, digest: copied };
  }

  async verify(params: Obj): Promise<Obj> {
    const s = this.of(params);
    const home = mkdtempSync(join(this.o.dir(), 'v-'));
    let host: ExtensionHost | undefined;
    let reasons: string[];
    try {
      host = await this.o.scratch(home);
      const pkg = await host.install({ from: s.folder, builtBy: s.builtBy, approval: s.approval });
      ({ reasons } = await host.check(pkg));
    } catch (error) {
      reasons = [why(error)];
    } finally {
      await host?.close().catch(() => undefined);
      rmSync(home, { recursive: true, force: true });
    }
    const shown = { stage: s.stage, id: s.id, version: s.version, digest: s.digest };
    if (reasons.length) return { ...shown, passed: false, status: 'failed', reasons };
    s.ask ??= await this.raise(s);
    return { ...shown, passed: true, status: 'verified', ask: s.ask };
  }

  async activate(params: Obj): Promise<Obj> {
    const s = this.of(params);
    const host = this.o.extensions();
    if (!host) throw refuse('unavailable', '', 'The hub has no extension host yet; try again once it is ready.', s.id, true);
    if (!s.ask) throw refuse('blocked', '/params/stage', `Verify ${s.id}@${s.version} first: that raises the one card your yes answers.`, s.stage);
    const row = await this.answerOf(s.ask);
    if (row?.decision !== 'allow') {
      const open = !row || row.status === 'open' || row.status === 'later';
      throw refuse('blocked', '/params/stage', open ? `${s.id}@${s.version} waits on your answer to ${s.ask}.` : `You didn't approve ${s.ask}, so ${s.id}@${s.version} stays off.`, s.ask, open);
    }
    this.staged.delete(s.stage);
    let pkg: Installed;
    try {
      pkg = await host.install({ from: s.folder, builtBy: s.builtBy, approval: s.approval });
    } finally {
      rmSync(s.folder, { recursive: true, force: true });
    }
    const checked = await host.check(pkg);
    const load = checked.passed ? await host.load(pkg) : { status: 'refused' as const, reason: `it failed conformance: ${checked.reasons.join('; ')}` };
    if (load.status === 'refused') return this.back(host, pkg, load.reason);
    const panels = await this.o.panelKits(pkg.id);
    if (!(await this.stays(host, pkg.id, load.run))) return this.back(host, pkg, `${pkg.id}@${pkg.version} stopped within ${HEALTH_MS} ms of loading`);
    return { status: 'activated', id: pkg.id, version: pkg.version, ...(panels ? { not_shown: panels } : {}) };
  }

  async rollback(params: Obj, agent: string | undefined): Promise<Obj> {
    const { id } = params;
    if (typeof id !== 'string' || !id) throw refuse('type', '/params/id', 'Name the extension by its ID, owner/name.', id);
    if (agent) throw refuse('role', '/method', `Nothing was rolled back: this deep command runs inside agent session ${agent}'s process tree, and no agent rolls one back. Roll it back from your own terminal.`, 'extension.rollback');
    const host = this.o.extensions();
    const current = (await host?.installed())?.find((p) => p.id === id);
    if (!host || !current) throw refuse('not_found', '/params/id', `No extension ${id} is installed, so there is nothing to roll back.`, id);
    return this.back(host, current, 'you rolled it back');
  }

  async crashed(params: Obj): Promise<Obj> {
    const { id, view, why } = params;
    if (typeof id !== 'string' || !id || typeof view !== 'string' || typeof why !== 'string') throw refuse('type', '/params', 'Name the extension by its ID, the view whose host stopped and why.', params);
    const host = this.o.extensions();
    const current = (await host?.installed())?.find((p) => p.id === id);
    if (!host || !current) throw refuse('not_found', '/params/id', `No extension ${id} is installed, so there is nothing to roll back.`, id);
    return this.back(host, current, `its view ${view} stopped 3 times: ${why}`);
  }

  private of(params: Obj): Staged {
    const s = typeof params.stage === 'string' ? this.staged.get(params.stage) : undefined;
    if (!s) throw refuse('not_found', '/params/stage', 'Name a stage extension.stage returned; it holds until its activate.', params.stage);
    if ((params.id !== undefined && params.id !== s.id) || (params.version !== undefined && params.version !== s.version)) {
      throw refuse('conflict', '/params/id', `Stage ${s.stage} holds ${s.id}@${s.version}.`, `${String(params.id)}@${String(params.version)}`);
    }
    return s;
  }

  private raise(s: Staged): Promise<string> {
    const { access, replaces, publisher_key } = s.approval;
    const key = sha256Hex(canonicalize({ ...s.approval }));
    const question = `Turn on ${s.id}@${s.version}, which ${s.builtBy} built (${s.digest})? It passed its sandbox conformance; its access is ${access.length ? access.join(', ') : 'none'}, and it replaces ${replaces.length ? replaces.join(', ') : 'nothing'}.${publisher_key ? ` It's signed by ${publisher_key}, the key its updates are held to.` : ''}`;
    return this.o.raise('extension.activate', {
      kind: 'authority', may_answer: 'trusted_path', question,
      options: [{ id: 'approve', label: `Turn on ${s.id}@${s.version}`, decision: 'allow' }, { id: 'decline', label: 'Keep it off', decision: 'deny' }],
      recommended: null, deadline: this.o.now() + DAY, fallback: 'you', default: 'decline', provisional: false, owner: 'you', key, pinned_to: { kind: 'evidence', ref: key },
    }, { steps: [{ does: `Install and load ${s.id}@${s.version} (${s.digest}), rolling back to the version before if it stops within ${HEALTH_MS} ms`, changes: [`${s.id}@${s.version}`], undo: `Load the version of ${s.id} installed before it, or remove ${s.id}`, public: false, cost: 0 }], diff: key });
  }

  private async answerOf(ask: string): Promise<{ status: string; decision: string | null } | undefined> {
    for (let waited = 0; ; waited += HEALTH_STEP_MS) {
      const [row] = (await this.o.raw('SELECT status, decision FROM asks WHERE id = ?', [ask.slice(4)])) as { status: string; decision: string | null }[];
      if (waited >= ANSWER_MS || (row && row.status !== 'open' && row.status !== 'later')) return row;
      await sleep(HEALTH_STEP_MS);
    }
  }

  private async stays(host: ExtensionHost, id: string, run: string | null): Promise<boolean> {
    for (let waited = 0; waited < HEALTH_MS; waited += HEALTH_STEP_MS) {
      if (!(await host.loaded()).some((l) => l.id === id && l.run === run)) return false;
      await sleep(HEALTH_STEP_MS);
    }
    return true;
  }

  private async back(host: ExtensionHost, pkg: Installed, reason: string): Promise<Obj> {
    const load = await host.rollback(pkg.id);
    if (load.status !== 'loaded') return { status: 'failed', id: pkg.id, version: pkg.version, reason: `${reason}; it wasn't rolled back: ${load.reason}` };
    await this.o.appendCore('extension.rolled_back', { id: pkg.id, version: pkg.version, restored: load.version, why: reason });
    return { status: 'rolled_back', id: pkg.id, version: pkg.version, restored: load.version, reason };
  }
}

function manifestAt(folder: string): { id?: unknown; version?: unknown; access?: { words?: unknown }; replaces?: unknown; publisher_key?: unknown } {
  try {
    return JSON.parse(readFileSync(join(folder, 'deepbuild.json'), 'utf8')) as ReturnType<typeof manifestAt>;
  } catch (error) {
    throw refuse('type', '/params/from', `${folder} holds no readable deepbuild.json: ${why(error)}`, folder);
  }
}
