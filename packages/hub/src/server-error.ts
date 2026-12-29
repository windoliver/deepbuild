import { ADAPTERS, FOREIGN } from '@deepbuild/adapters';
import { apiHost, reachable } from './reach.js';
import { factsNow } from './socket-adapters.js';
import type { Draft, HookMeta } from './wire.js';

type StopPayload = { agent?: unknown; stop?: { cause?: { payload?: { field?: unknown; values?: Record<string, unknown> } } } };
const allFacts = factsNow().map(([, facts]) => facts) as StopPayload[];
const timedOutField = new Map(allFacts.flatMap((f) => {
  const payload = f.stop?.cause?.payload;
  return typeof payload?.field === 'string' && payload.values?.server_error === 'timed_out' ? [[String(f.agent), payload.field] as const] : [];
}));

function serverErrorStop(agent: string, fields: Readonly<Record<string, unknown>> | undefined): boolean {
  const field = FOREIGN.has(agent) ? undefined : timedOutField.get(ADAPTERS[agent] ?? agent);
  return field !== undefined && fields?.[field] === 'server_error';
}

export function tryNetwork(drafts: Draft[], meta: HookMeta, now: () => number, tries = new Map<string, Promise<boolean>>()): Promise<void> | undefined {
  if (!serverErrorStop(meta.agent, meta.fields) || now() - (drafts[0]?.ts ?? 0) >= 10 * 60_000) return undefined;
  const host = apiHost();
  const trying = tries.get(host) ?? reachable(host);
  tries.set(host, trying);
  return trying.then((reached) => { meta.network = { host, reached }; });
}
