// The event loop's adapters (#2655): the shipped facts and parts with no registration check, so the socket's thread
// loads no validator. The parser's registry holds the same facts to the published shapes when it starts (hookmap's
// warm), before it maps a line.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { ADAPTERS, factsAdapter, registry as emptyRegistry, shipped, type Adapter, type AdapterRegistry, type JsonObject } from '@deepbuild/adapters/unchecked';
import type { AdapterParts } from '@deepbuild/adapters';
import { FOREIGN } from '@deepbuild/adapters/unchecked';
export { FOREIGN };

/**
 * `base`; DEEP_HUB_TEST_FACTS (only tests set it) names a folder whose facts files its adapters read instead, in a
 * registry `empty` makes, and a fake agent's facts with the parts its `<agent>.parts.mjs` exports (#1689).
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
    else if (!Object.hasOwn(ADAPTERS, name) && existsSync(join(folder, `${name}.parts.mjs`))) {
      reg.register(name, factsAdapter(facts, (createRequire(import.meta.url)(join(folder, `${name}.parts.mjs`)) as { default: AdapterParts }).default));
    }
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
/**
 * Whether an agent's hooks take words as context: its adapter has a contextReply part, and it isn't a foreign tool
 * that maps through another agent's adapter (#1689: read from the part, never the agent's name).
 */
export const takesContext = (agent: string): boolean => !FOREIGN.has(agent) && adapterOf(agent)?.contextReply !== undefined;
