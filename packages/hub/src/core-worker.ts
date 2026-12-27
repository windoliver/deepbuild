// The core's worker thread: the core answers each request the event loop forwards, in order, and streams
// appended events back for subscribers.
import './test-adapters.js';
import './children.js';
import { parentPort, workerData } from 'node:worker_threads';
import type { Core, CallContext } from './core.js';
import { createCore } from './hub-runtime.js';
import type { Part } from './context-fit.js';
import { ReadOnlyCore, unreadable } from './readonly-core.js';
import { replayTold } from './replay.js';
import { shedFirstReads, shedStartup } from './settle.js';
import { Refused, refusal, type CoreOptions, type Draft, type Gated, type HookMeta, type Scope } from './wire.js';

export type CoreRequest =
  | { op: 'call'; method: string; params: unknown; context: CallContext }
  | { op: 'mcp-hello'; fd?: number | undefined; parent: { pid: number; start: string } | undefined; paseo?: string; person?: string }
  | { op: 'waiter-hello'; fd?: number | undefined; session: string; at: number }
  | { op: 'cli-peer'; fd?: number | undefined; named: { pid: number; start: string } | undefined }
  | { op: 'health'; role: string }
  // The call's event ID, session and agent name it on the record when a handler fails it (#2402).
  | { op: 'extension-hook'; data: unknown; meta?: { id: string; session: string; agent: string } }
  | { op: 'hook-reply'; meta: HookMeta; until: number }
  // The extensions' context for a call, fitted inside the agent's cap on injected output (#1296).
  | { op: 'context-fit'; meta: HookMeta; parts: Part[]; join: string }
  | { op: 'tool-gate'; meta: HookMeta; call: Gated }
  | { op: 'permission'; meta: HookMeta; until?: number; inPaseo?: boolean }
  | { op: 'paseo-owner'; meta: HookMeta }
  | { op: 'paseo-app-answer'; meta: HookMeta }
  | { op: 'subscribe'; sub: string; after: number; scope?: Scope }
  | { op: 'waits' }
  | { op: 'lock-lost'; path: string }
  // A host's link came up or went down, or its deep-hook spooled while it was up (#999): settles once the host's spool is in the record.
  | { op: 'host-link'; host: string; state: 'up' | 'down' | 'spool'; why: string }
  | { op: 'stop'; reason: string };
export type CoreMessage =
  | { op: 'hook'; drafts: Draft[]; meta: HookMeta; writer: string }
  // A hook another machine spooled while its link was down, sent once it was back (#1338): recorded as a replay is.
  | { op: 'replayed'; drafts: Draft[]; meta: HookMeta }
  | { op: 'unspooled'; drafts: Draft[]; meta: HookMeta }
  | { op: 'waiter-gone'; key: number }
  | { op: 'notifier-gone' }
  // A deep mcp call whose caller cancelled it or closed its connection (#1923), `closed` for the latter (#1925).
  | { op: 'call-gone'; call: string; closed?: boolean }
  | { op: 'hook-gone'; id: string; session: string; sent?: true }
  | { op: 'told'; session: string; rules: string[] }
  // A call still running past its expected time (#120): recorded as an overrun, with the line the chat shows of it.
  | { op: 'overrun'; session: string; agent: string; cwd: string; data: { call: string; kind: string; command: string | null; expected_ms: number; ran_ms: number; deadline: 'attached' | 'recorded' | 'none' } }
  // Words for an agent whose hooks take no context: they go with its next prompt (#120).
  | { op: 'later'; session: string; cwd: string; text: string }
  // A line the chat showed of a wait (#120): kept as the session's reading.
  | { op: 'line'; session: string; agent: string; text: string }
  | { op: 'unsubscribe'; sub: string }
  // A PreToolUse the gate's reply denied (#1033): what denied it, for a PostToolUse that shows it ran anyway.
  | { op: 'denied'; session: string; call: string; guard: string; label: string }
  | { op: 'unheld'; meta: HookMeta }
  | (CoreRequest & { n: number });

/** Runs one request against the core: the core's answer, or the refusal to write back. */
export async function answer(core: Core | ReadOnlyCore, request: CoreRequest): Promise<unknown> {
  switch (request.op) {
    case 'call': return core.call(request.method, request.params, request.context);
    case 'mcp-hello': return core.mcpHello(request.fd, request.parent, request.paseo, request.person);
    case 'waiter-hello': return core.waiterHello(request.fd, request.session, request.at);
    case 'cli-peer': return core.cliPeer(request.fd, request.named);
    case 'health': return core.health(request.role);
    case 'extension-hook': return core.extensionHook(request.data, request.meta);
    case 'hook-reply': return core.hookReply(request.meta, request.until);
    case 'context-fit': return core.fitContext(request.meta, request.parts, request.join);
    case 'tool-gate': return core.toolGate(request.meta, request.call);
    case 'permission': return core.permission(request.meta, request.until, request.inPaseo);
    case 'paseo-owner': return core.paseoOwner(request.meta);
    case 'paseo-app-answer': return core.paseoAppAnswer(request.meta);
    case 'subscribe': return core.subscribe(request.sub, request.after, request.scope);
    case 'waits': return core.waitsState();
    case 'lock-lost': return core.lockLost(request.path);
    case 'host-link': return core.hostLink(request.host, request.state, request.why);
    case 'stop': return core.stop(request.reason);
  }
}
export const asRefusal = (error: unknown) => (error instanceof Refused ? error.refusal : refusal('unavailable', '', error instanceof Error ? error.message : String(error), '', true));

if (parentPort && workerData?.core) {
  const port = parentPort;
  // A record a newer version wrote is opened read-only, by a stand-in that appends nothing (#41).
  const options = workerData.core as CoreOptions;
  const why = unreadable(options);
  const core = why ? new ReadOnlyCore(why) : createCore(options, (sub, event, key) => port.postMessage({ op: 'frame', sub, event, ...(key ? { key } : {}) }), (sessions, judged, resend, cantRun, pathsLeased, approved) => port.postMessage({ op: 'asking', sessions, judged, resend, cantRun, pathsLeased, approved }), (session) => port.postMessage({ op: 'acking', session }), (values) => port.postMessage({ op: 'scrub', values }), (session) => port.postMessage({ op: 'forgot', session }), replayTold((message) => port.postMessage(message)), (hook) => port.postMessage({ op: 'untold', hook }));
  core.started().then(
    () => { shedStartup(); shedFirstReads(); port.postMessage({ op: 'started', hooks: core.hooks() }); },
    (error: unknown) => port.postMessage({ op: 'fatal', message: error instanceof Error ? error.stack ?? error.message : String(error) }),
  );
  port.on('message', (message: CoreMessage) => {
    if (message.op === 'hook') return void core.hook(message.drafts, message.meta, message.writer).catch(() => undefined);
    if (message.op === 'replayed') return void core.replayed(message.drafts, message.meta).catch(() => undefined);
    if (message.op === 'unspooled') return core.unspooled(message.drafts, message.meta);
    if (message.op === 'waiter-gone') return core.waiterGone(message.key);
    if (message.op === 'notifier-gone') return void core.notifierGone();
    if (message.op === 'call-gone') return core.callGone(message.call, message.closed === true);
    if (message.op === 'hook-gone') return core.hookGone(message.id, message.session, message.sent === true);
    if (message.op === 'told') return void core.told(message.session, message.rules).catch(() => undefined);
    if (message.op === 'overrun') return void core.overrun(message).catch(() => undefined);
    if (message.op === 'later') return core.later(message.session, message.cwd, message.text);
    if (message.op === 'line') return void core.line(message.session, message.agent, message.text).catch(() => undefined);
    if (message.op === 'unsubscribe') return core.unsubscribe(message.sub);
    if (message.op === 'denied') return core.denied(message.session, message.call, { guard: message.guard, label: message.label });
    if (message.op === 'unheld') return void core.unheld(message.meta).catch(() => undefined);
    const { n } = message;
    answer(core, message).then((result) => port.postMessage({ n, result }), (error: unknown) => port.postMessage({ n, error: asRefusal(error) }));
  });
}
