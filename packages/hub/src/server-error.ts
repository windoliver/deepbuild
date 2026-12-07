import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ADAPTERS, FOREIGN } from '@deepbuild/adapters';
import { factsFiles, readFacts } from '@deepbuild/adapters/unchecked';

type StopPayload = { agent?: unknown; stop?: { cause?: { payload?: { field?: unknown; values?: Record<string, unknown> } } } };
const testFacts = process.env.DEEP_HUB_TEST_FACTS;
const allFacts = (testFacts ? readdirSync(testFacts).filter((f) => f.endsWith('.facts.json')).map((f) => JSON.parse(readFileSync(join(testFacts, f), 'utf8')) as unknown) : factsFiles().map((f) => readFacts(f))) as StopPayload[];
const timedOutField = new Map(allFacts.flatMap((f) => {
  const payload = f.stop?.cause?.payload;
  return typeof payload?.field === 'string' && payload.values?.server_error === 'timed_out' ? [[String(f.agent), payload.field] as const] : [];
}));

export function serverErrorStop(agent: string, fields: Readonly<Record<string, unknown>> | undefined): boolean {
  const field = FOREIGN.has(agent) ? undefined : timedOutField.get(ADAPTERS[agent] ?? agent);
  return field !== undefined && fields?.[field] === 'server_error';
}
