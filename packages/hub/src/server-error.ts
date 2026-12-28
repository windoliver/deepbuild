import { ADAPTERS, FOREIGN } from '@deepbuild/adapters';
import { factsNow } from './socket-adapters.js';

type StopPayload = { agent?: unknown; stop?: { cause?: { payload?: { field?: unknown; values?: Record<string, unknown> } } } };
const allFacts = factsNow().map(([, facts]) => facts) as StopPayload[];
const timedOutField = new Map(allFacts.flatMap((f) => {
  const payload = f.stop?.cause?.payload;
  return typeof payload?.field === 'string' && payload.values?.server_error === 'timed_out' ? [[String(f.agent), payload.field] as const] : [];
}));

export function serverErrorStop(agent: string, fields: Readonly<Record<string, unknown>> | undefined): boolean {
  const field = FOREIGN.has(agent) ? undefined : timedOutField.get(ADAPTERS[agent] ?? agent);
  return field !== undefined && fields?.[field] === 'server_error';
}
