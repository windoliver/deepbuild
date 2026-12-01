// The event loop's adapters (#2655): the shipped facts and parts with no registration check, so the socket's thread
// loads no validator. The parser's registry holds the same facts to the published shapes when it starts (hookmap's
// warm), before it maps a line.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { ADAPTERS, factsAdapter, readFacts, registry as emptyRegistry, shipped, type Adapter, type AdapterRegistry, type JsonObject } from '@deepbuild/adapters/unchecked';
import type { AdapterParts } from '@deepbuild/adapters';
export { FOREIGN } from '@deepbuild/adapters/unchecked';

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

const obj = (value: unknown): JsonObject => (value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as JsonObject) : {});

/**
 * The tools and agents deep-hook reads from rules.json (#1893), from the facts `reg` holds: each tool whose call holds
 * a shell command, a path or a patch, with the field that holds it (a path tool reads when its kind is read or search,
 * and writes otherwise), and the agents deep-hook treats apart, from hooks.facts.json. A tool two agents list is
 * read as the first lists it.
 */
export function hookTables(reg: AdapterRegistry): { tools: JsonObject; agents: JsonObject } {
  const tools: JsonObject = {};
  for (const name of reg.names()) {
    const facts = obj(reg.get(name).facts);
    const kinds = obj(facts.toolKinds);
    const listed = obj(kinds.tools);
    const detail = obj(facts.toolDetail);
    const commands = obj(detail.command);
    const patch = obj(facts.patch);
    const add = (tool: string, entry: JsonObject): void => { if (!Object.hasOwn(tools, tool)) tools[tool] = entry; };
    if (typeof patch.command === 'string' && Array.isArray(patch.tools)) for (const tool of patch.tools) add(String(tool), { patch: patch.command });
    for (const [tool, field] of Object.entries(obj(detail.paths))) {
      const kind = Object.hasOwn(listed, tool) ? listed[tool] : kinds.otherwise;
      if (typeof field === 'string') add(tool, { path: field, reads: kind === 'read' || kind === 'search', agent: String(facts.agent) });
    }
    for (const [tool, kind] of Object.entries(listed)) {
      const field = typeof kind === 'string' && Object.hasOwn(commands, kind) ? commands[kind] : undefined;
      if (typeof field === 'string') add(tool, { command: field });
    }
  }
  const folder = process.env.DEEP_HUB_TEST_FACTS;
  const hooks = folder && existsSync(join(folder, 'hooks.facts.json')) ? JSON.parse(readFileSync(join(folder, 'hooks.facts.json'), 'utf8')) as unknown : readFacts('hooks.facts.json');
  return { tools, agents: obj(obj(hooks).agents) };
}
