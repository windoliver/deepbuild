import { realpathSync } from 'node:fs';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { Worker } from 'node:worker_threads';
import { canonicalize, sha256Hex } from '@deepbuild/contracts';
import { overlap, type LeaseView } from '@deepbuild/leases';
import type { Changed, Root, StateJob } from './path-state-worker.js';
import { calledIn } from './rows.js';
import { gitDirs } from './session-facts.js';
import type { Draft, HookMeta } from './wire.js';

interface Place { id: string; agent: string; cwd: string; top: string; common: string }
interface Writes { writes: string[]; known: boolean }
interface Lease { id: string; key: string; mode: string; holder: Place }
interface Pending { id: number; call: string; command: string; leases: Lease[]; own: string[]; holders: Set<string>; background: boolean }
type Reply = { id: number; files: Changed[] }[];
interface PathLeaseOptions {
  raw(query: string, params?: readonly (string | number | null)[]): Promise<unknown[]>;
  leases(): Promise<LeaseView[]>;
  mapped(session: string, agent: string, cwd: string): Promise<Place | undefined>;
  holder(handle: string): Place | undefined;
  ask(session: string, agent: string, cwd: string, source: string, ask: Record<string, unknown>): Promise<string>;
  tell(session: string, notice: { source: string; files: string[]; key: string; version: string; text: string }): void;
  background(session: string, call: string): boolean;
  leased(): Promise<void>;
  now(): number;
}

const TURN_ENDS = new Set(['Stop', 'UserPromptSubmit', 'SessionEnd']);
const COMPARE_AGAIN_MS = 1000;
const FILES_NAMED = 20;
const SOURCE = 'lease.broken';

export function realSync(path: string): string {
  const rest: string[] = [];
  for (let at = path; ; at = dirname(at)) {
    try {
      return join(realpathSync(at), ...rest.reverse());
    } catch {
      if (dirname(at) === at) return path;
      rest.push(basename(at));
    }
  }
}
const handle = (id: string): string => `session:${id.replace(/[^0-9A-Za-z]/g, '')}`;
const short = (id: string): string => id.slice(0, 8);
const named = (lease: Lease): string => `session ${lease.holder.id} (${lease.holder.agent})'s ${lease.mode} path lease ${lease.key} (${lease.id})`;

export class PathLeases {
  any = false;
  private refreshing: Promise<void> | undefined;
  private readonly pending = new Map<string, Pending[]>();
  private readonly writing = new Map<string, Map<string, string[]>>();
  private readonly passes = new Map<string, Promise<void>>();
  private readonly compared = new Map<string, number>();
  private readonly asking = new Set<string>();
  private worker: Worker | undefined;
  private jobs = 0;
  private readonly replies = new Map<number, { resolve(changed: Reply): void; reject(error: Error): void }>();
  constructor(private readonly o: PathLeaseOptions) {}

  refresh(): Promise<void> {
    return this.refreshing ??= (async () => {
      const any = (await this.o.raw("SELECT 1 FROM leases WHERE kind = 'path' AND state IN ('held', 'stale') LIMIT 1")).length > 0;
      if (any === this.any) return;
      this.any = any;
      await this.o.leased().catch(() => { this.any = !any; });
    })().catch(() => undefined).finally(() => { this.refreshing = undefined; });
  }

  forget(session: string): void {
    this.worker?.postMessage({ op: 'drop', ids: (this.pending.get(session) ?? []).map((p) => p.id) });
    for (const of of [this.pending, this.writing, this.passes, this.compared]) of.delete(session);
  }

  async gate(meta: HookMeta, call: Writes, command: string): Promise<{ deny: string; rule: string } | undefined> {
    const me = await this.o.mapped(meta.session, meta.agent, meta.cwd);
    if (!me) return undefined;
    const { theirs, own } = await this.held(me);
    if (!theirs.length) return undefined;
    if (!call.known) {
      const id = ++this.jobs;
      await this.state({ op: 'before', id, roots: this.roots(me, theirs) });
      const holders = new Set(theirs.flatMap((l) => [...(this.writing.get(l.holder.id)?.values() ?? [])].flat().map((path) => `${l.holder.id}\0${path}`)));
      const waiting = this.pending.get(me.id) ?? this.pending.set(me.id, []).get(me.id)!;
      waiting.push({ id, call: meta.toolUse ?? meta.id, command, leases: theirs, own, holders, background: false });
      return undefined;
    }
    for (const written of call.writes) {
      const at = await this.under(me, meta.cwd, written);
      if (!at || own.some((key) => overlap('glob', key, at))) continue;
      const lease = theirs.find((l) => overlap('glob', l.key, `${at}/**`));
      if (lease) {
        return {
          deny: `DeepBuild blocked this: ${at} is under ${named(lease)}, so only that session writes there. To write there, ask the person for the lease with deep_ask, naming ${lease.key} and session ${lease.holder.id}; a path the lease doesn't cover is free.`,
          rule: `${handle(lease.holder.id)}'s path lease ${lease.key} (#354)`,
        };
      }
    }
    return undefined;
  }

  async hook(me: Place, drafts: Draft[], meta: HookMeta): Promise<void> {
    await this.refresh();
    const call = drafts.find((d) => d.kind === 'tool.before' || d.kind === 'tool.after');
    const edits = call && (call.data.kind === 'edit' || call.data.kind === 'write') && Array.isArray(call.data.paths) ? call.data.paths.filter((p): p is string => typeof p === 'string') : [];
    const paths = (edits.length ? edits : meta.reach?.known ? meta.reach.writes : []).map((path) => realSync(resolve(meta.cwd, path)));
    if (meta.toolUse && call) {
      for (const [session, waiting] of this.pending) if (session !== me.id) for (const p of waiting) for (const path of paths) p.holders.add(`${me.id}\0${path}`);
      const mine = this.writing.get(me.id) ?? this.writing.set(me.id, new Map()).get(me.id)!;
      if (call.kind === 'tool.before' && paths.length) mine.set(meta.toolUse, paths);
      else mine.delete(meta.toolUse);
    }
    const turn = TURN_ENDS.has(meta.event);
    if (turn) this.writing.delete(me.id);
    const waiting = this.pending.get(me.id);
    if (!waiting?.length) return;
    const ended = meta.event === 'PostToolUse' || meta.event === 'PostToolUseFailure' ? waiting.find((p) => p.call === meta.toolUse) : undefined;
    if (ended && this.o.background(me.id, ended.call)) ended.background = true;
    if (!ended && !turn && this.o.now() - (this.compared.get(me.id) ?? 0) < COMPARE_AGAIN_MS) return;
    this.compare(me, (p) => !p.background && (p === ended || turn));
  }

  settle(): void {
    for (const [session, waiting] of this.pending) {
      const me = waiting.length ? this.o.holder(handle(session)) : undefined;
      if (me && waiting.some((p) => p.background && !this.o.background(session, p.call))) this.compare(me, (p) => p.background && !this.o.background(session, p.call));
    }
  }

  private compare(me: Place, over: (p: Pending) => boolean): void {
    this.compared.set(me.id, this.o.now());
    const pass = (this.passes.get(me.id) ?? Promise.resolve()).then(() => this.pass(me, over)).catch(() => undefined);
    this.passes.set(me.id, pass);
  }

  private async pass(me: Place, over: (p: Pending) => boolean): Promise<void> {
    const waiting = [...this.pending.get(me.id) ?? []];
    if (!waiting.length) return;
    const leases = new Map(waiting.flatMap((p) => p.leases).map((l) => [l.id, l]));
    const changed = await this.state({ op: 'compare', ids: waiting.map((p) => p.id), roots: this.roots(me, [...leases.values()]) });
    const broken = new Map<Lease, { files: Map<string, Changed>; commands: Set<string> }>();
    for (const p of waiting) {
      for (const file of changed.find((c) => c.id === p.id)?.files ?? []) {
        const lease = leases.get(file.lease);
        if (!lease || p.holders.has(`${lease.holder.id}\0${file.path}`) || p.own.some((key) => overlap('glob', key, file.rel))) continue;
        const found = broken.get(lease) ?? broken.set(lease, { files: new Map(), commands: new Set() }).get(lease)!;
        found.files.set(file.path, file);
        found.commands.add(p.command);
      }
    }
    for (const [lease, found] of broken) await this.broke(me, [...found.commands], lease, [...found.files.values()]);
    this.worker?.postMessage({ op: 'drop', ids: waiting.filter(over).map((p) => p.id) });
    this.pending.set(me.id, (this.pending.get(me.id) ?? []).filter((p) => !waiting.includes(p) || !over(p)));
  }

  private async broke(me: Place, commands: string[], lease: Lease, files: Changed[]): Promise<void> {
    const where = (seen: Changed): string => (seen.top === me.top ? seen.rel : `${seen.rel} in ${basename(seen.top)}`);
    const all = [...new Set(files.map(where))].sort();
    const listed = `${all.slice(0, FILES_NAMED).join(', ')}${all.length > FILES_NAMED ? ` and ${all.length - FILES_NAMED} more` : ''}`;
    const key = `${SOURCE}:${me.id}:${lease.id}`;
    const asked = this.asking.has(key) || (await this.o.raw('SELECT 1 FROM asks WHERE key = ? LIMIT 1', [sha256Hex(canonicalize({ kind: SOURCE, key }))])).length > 0;
    this.asking.add(key);
    const [writer, holder] = asked ? [] : await calledIn(this.o.raw, [me, lease.holder]);
    const raised = asked ? undefined : this.o.ask(me.id, me.agent, me.cwd, SOURCE, {
      kind: 'exception', may_answer: 'verified_channel',
      question: `${writer} ran ${commands.map((command) => `\`${command}\``).join(' and ')}, and when it ended ${listed} had changed, which ${holder} holds under ${lease.key}. Let the change stand?`,
      options: [{ id: 'stand', label: 'Let it stand', decision: 'none' }, { id: 'back', label: 'Have it put back', decision: 'none' }],
      recommended: null, default: 'stand', fallback: 'you', provisional: false, owner: 'you', key,
    });
    this.o.tell(lease.holder.id, {
      source: handle(me.id), files: [...new Set(files.map((seen) => seen.rel))].sort().slice(0, FILES_NAMED), key: `lease:${lease.id}:${me.id}`, version: `${this.o.now()}`,
      text: `DeepBuild: a command of session ${short(me.id)} (${me.agent}) changed ${listed} under this session's path lease ${lease.key}; the person is asked once whether its changes there stand.`,
    });
    await raised?.catch((error: unknown) => {
      this.asking.delete(key);
      throw error;
    });
  }

  private async held(me: Place): Promise<{ theirs: Lease[]; own: string[] }> {
    const paths = (await this.o.leases()).map((view) => view.lease).filter((l) => l.resource.kind === 'path' && l.resource.host === 'local');
    const theirs = paths.flatMap((l) => {
      const holder = this.o.holder(l.holder);
      return holder && holder.id !== me.id && holder.common === me.common ? [{ id: l.id, key: l.resource.key, mode: l.mode, holder }] : [];
    });
    return { theirs, own: paths.filter((l) => l.holder === handle(me.id)).map((l) => l.resource.key) };
  }

  private async under(me: Place, cwd: string, path: string): Promise<string | undefined> {
    const real = realSync(resolve(cwd, path));
    const dirs = await gitDirs(dirname(real)).catch(() => undefined);
    if (!dirs || realSync(dirs.common) !== me.common) return undefined;
    const rel = relative(realSync(dirs.top), real);
    return rel && !rel.startsWith('..') ? rel.split(sep).join('/') : undefined;
  }

  private roots(me: Place, leases: Lease[]): Root[] {
    const tops = new Map<string, Root>();
    for (const lease of leases) for (const top of new Set([me.top, lease.holder.top])) (tops.get(top) ?? tops.set(top, { top, leases: [] }).get(top)!).leases.push({ id: lease.id, key: lease.key });
    return [...tops.values()];
  }

  private state(job: StateJob): Promise<Reply> {
    if (!this.worker) {
      const started = this.worker = new Worker(new URL(import.meta.url.endsWith('.ts') ? './path-state-worker.ts' : './path-state-worker.js', import.meta.url), { execArgv: [] });
      started.on('message', (m: { n: number; changed: Reply }) => {
        const reply = this.replies.get(m.n);
        this.replies.delete(m.n);
        if (!this.replies.size) started.unref();
        reply?.resolve(m.changed);
      });
      const gone = (error: Error): void => {
        if (this.worker === started) this.worker = undefined;
        for (const reply of this.replies.values()) reply.reject(error);
        this.replies.clear();
      };
      started.on('error', gone);
      started.on('exit', (code) => gone(Error(`the path-state thread exited ${code}`)));
    }
    const n = ++this.jobs;
    this.worker.ref();
    return new Promise((resolve, reject) => {
      this.replies.set(n, { resolve, reject });
      this.worker!.postMessage({ n, ...job });
    });
  }
}
