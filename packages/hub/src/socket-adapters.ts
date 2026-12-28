// The event loop's adapters (#2655): the shipped facts and parts with no registration check, so the socket's thread
// loads no validator. The parser's registry holds the same facts to the published shapes when it starts (hookmap's
// warm), before it maps a line.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { ADAPTERS, factsAdapter, factsFiles, readFacts, registry as emptyRegistry, shipped, type Adapter, type AdapterRegistry, type JsonObject } from '@deepbuild/adapters/unchecked';
import type { AdapterParts } from '@deepbuild/adapters';
import { FOREIGN } from '@deepbuild/adapters/unchecked';
export { FOREIGN };

export const testParts = new Map<string, AdapterParts>();
export const factsNow = (): [file: string, facts: unknown][] => {
  const folder = process.env.DEEP_HUB_TEST_FACTS;
  return folder
    ? readdirSync(folder).filter((f) => f.endsWith('.facts.json')).sort().map((f) => [f, JSON.parse(readFileSync(join(folder, f), 'utf8')) as unknown])
    : factsFiles().map((f) => [f, readFacts(f)]);
};
/**
 * `base`; DEEP_HUB_TEST_FACTS (only tests set it) names a folder whose facts files its adapters read instead, in a
 * registry `empty` makes, and a fake agent's facts with its parts, which only `test-adapters.ts` sets (#1689, #5533).
 */
export function widened(base: AdapterRegistry, empty: () => AdapterRegistry): AdapterRegistry {
  const folder = process.env.DEEP_HUB_TEST_FACTS;
  if (!folder) return base;
  const reg = empty();
  // Files without a shipped adapter describe other readers; they register nothing.
  for (const file of readdirSync(folder).filter((f) => f.endsWith('.facts.json'))) {
    const facts = JSON.parse(readFileSync(join(folder, file), 'utf8')) as JsonObject;
    const name = String(facts.agent);
    if (base.names().includes(name)) reg.register(name, factsAdapter(facts, base.get(name) as Adapter));
    else if (!Object.hasOwn(ADAPTERS, name) && testParts.has(name)) reg.register(name, factsAdapter(facts, testParts.get(name)!));
  }
  return reg;
}
export const nameIn = (registry: () => AdapterRegistry) => (agent: string | undefined): string | undefined => {
  if (agent === undefined) return undefined;
  return Object.hasOwn(ADAPTERS, agent) ? ADAPTERS[agent] : registry().names().includes(agent) ? agent : undefined;
};
/** The adapter of `registry` an agent's hooks map through (a shipped one's, or its own), whose caps and facts answer for it. */
export const adapterIn = (registry: () => AdapterRegistry) => (agent: string | undefined): Adapter | undefined => {
  const name = nameIn(registry)(agent);
  return name === undefined ? undefined : registry().get(name);
};

let adapters: AdapterRegistry | undefined;
/** The event loop's adapters, read once. */
export const registry = (): AdapterRegistry => (adapters ??= widened(shipped(), emptyRegistry));
export const adapterOf = adapterIn(registry);
export const factsOf = (agent: string): JsonObject | undefined => (FOREIGN.has(agent) ? undefined : (adapterOf(agent)?.facts as JsonObject | undefined));
const objectAt = (value: unknown): JsonObject | undefined => (value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as JsonObject) : undefined);
export const agentWords = (agent: string): string => {
  const name = objectAt(factsOf(agent)?.entries)?.name;
  return typeof name === 'string' ? name : agent;
};
export const resumeCommand = (agent: string, session: string): string | undefined => {
  const facts = factsOf(agent);
  const binary = objectAt(facts?.process)?.binary;
  const args = objectAt(objectAt(facts?.launch)?.resume)?.args;
  if (typeof binary !== 'string' || !Array.isArray(args)) return undefined;
  return [binary, ...args.map((arg) => String(arg).replaceAll('{session}', session))].join(' ');
};
export const wakesIdle = (agent: string | undefined): boolean => {
  const caps = adapterOf(agent)?.caps;
  return caps?.wakeIdle === true && !(caps.steer && caps.startTurn);
};
export const takesContext = (agent: string): boolean => !FOREIGN.has(agent) && adapterOf(agent)?.contextReply !== undefined;
