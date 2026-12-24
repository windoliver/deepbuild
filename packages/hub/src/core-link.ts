import { Worker } from 'node:worker_threads';
import type { CoreMessage, CoreRequest } from './core-worker.js';
import type { Replaying } from './replay.js';
import { YOUNG } from './settle.js';
import { Refused, type CoreOptions, type HookRef, type Refusal } from './wire.js';

export interface CoreLink {
  post(message: CoreMessage & { op: 'hook' | 'replayed' | 'unspooled' | 'unsubscribe' | 'waiter-gone' | 'notifier-gone' | 'hook-gone' | 'told' | 'overrun' | 'later' | 'line' | 'denied' | 'call-gone' | 'unheld' }): void;
  request(request: CoreRequest): Promise<unknown>;
  started: Promise<{ hooks: string[] }>;
  close(): Promise<void>;
}
type OnFrame = (sub: string, event: string, key?: 'caught_up' | 'push') => void;

export function coreWorker(options: CoreOptions, onFrame: OnFrame, onFatal: (why: string) => void, onAsking: (sessions: string[], judged: string[], resend: string[], cantRun: string[], pathsLeased: boolean, approved: string[]) => void, onAcking: (session: string) => void, onScrub: (values: string[]) => void, onForgot: (session: string) => void, onRebuilding: (at: Replaying | undefined) => void, onUntold: (hook: HookRef) => void): CoreLink {
  const worker = new Worker(new URL('./core-worker.js', import.meta.url), { workerData: { core: options }, resourceLimits: YOUNG });
  const pending = new Map<number, { resolve(v: unknown): void; reject(e: unknown): void }>();
  let n = 0;
  let started!: (v: { hooks: string[] }) => void;
  const ready = new Promise<{ hooks: string[] }>((resolve) => { started = resolve; });
  worker.on('message', (m: { pathsLeased?: boolean; op?: string; n?: number; sub?: string; event?: string; key?: 'caught_up' | 'push'; message?: string; result?: unknown; error?: Refusal; hooks?: string[]; sessions?: string[]; judged?: string[]; resend?: string[]; cantRun?: string[]; approved?: string[]; session?: string; values?: string[]; at?: Replaying; hook?: HookRef }) => {
    if (m.op === 'rebuilding') return onRebuilding(m.at);
    if (m.op === 'frame') return onFrame(m.sub!, m.event!, m.key);
    if (m.op === 'asking') return onAsking(m.sessions ?? [], m.judged ?? [], m.resend ?? [], m.cantRun ?? [], m.pathsLeased === true, m.approved ?? []);
    if (m.op === 'acking') return onAcking(m.session!);
    if (m.op === 'scrub') return onScrub(m.values ?? []);
    if (m.op === 'forgot') return onForgot(m.session!);
    if (m.op === 'untold') return onUntold(m.hook!);
    if (m.op === 'started') return started({ hooks: m.hooks ?? [] });
    if (m.op === 'fatal') return onFatal(m.message!);
    const waiting = pending.get(m.n!);
    pending.delete(m.n!);
    if (m.error) waiting?.reject(new Refused(m.error));
    else waiting?.resolve(m.result);
  });
  worker.on('error', (error) => onFatal(error.stack ?? error.message));
  return {
    post: (message) => worker.postMessage(message),
    request: (request) => new Promise((resolve, reject) => {
      pending.set(++n, { resolve, reject });
      worker.postMessage({ ...request, n });
    }),
    started: ready,
    close: async () => { await worker.terminate(); },
  };
}
export async function coreInline(options: CoreOptions, onFrame: OnFrame, onFatal: (why: string) => void, onAsking: (sessions: string[], judged: string[], resend: string[], cantRun: string[], pathsLeased: boolean, approved: string[]) => void, onAcking: (session: string) => void, onScrub: (values: string[]) => void, onForgot: (session: string) => void): Promise<CoreLink> {
  const { createCore } = await import('./hub-runtime.js');
  const { answer, asRefusal } = await import('./core-worker.js');
  const core = createCore(options, onFrame, onAsking, onAcking, onScrub, onForgot);
  const started = core.started().then(() => ({ hooks: core.hooks() }));
  started.catch((error: unknown) => onFatal(error instanceof Error ? error.stack ?? error.message : String(error)));
  return {
    started,
    post: (message) => {
      if (message.op === 'hook') void core.hook(message.drafts, message.meta, message.writer).catch(() => undefined);
      else if (message.op === 'replayed') void core.replayed(message.drafts, message.meta).catch(() => undefined);
      else if (message.op === 'unspooled') core.unspooled(message.drafts, message.meta);
      else if (message.op === 'waiter-gone') core.waiterGone(message.key);
      else if (message.op === 'notifier-gone') void core.notifierGone();
      else if (message.op === 'hook-gone') core.hookGone(message.id, message.session, message.sent === true);
      else if (message.op === 'told') void core.told(message.session, message.rules).catch(() => undefined);
      else if (message.op === 'overrun') void core.overrun(message).catch(() => undefined);
      else if (message.op === 'later') core.later(message.session, message.cwd, message.text);
      else if (message.op === 'line') void core.line(message.session, message.agent, message.text).catch(() => undefined);
      else if (message.op === 'denied') core.denied(message.session, message.call, { guard: message.guard, label: message.label });
      else if (message.op === 'call-gone') core.callGone(message.call, message.closed === true);
      else if (message.op === 'unheld') void core.unheld(message.meta).catch(() => undefined);
      else core.unsubscribe(message.sub);
    },
    request: (request) => answer(core, request).catch((error: unknown) => { throw new Refused(asRefusal(error)); }),
    close: async () => undefined,
  };
}
