// What a session holds of DeepBuild's own MCP servers at its start, counted the way its client loads them (#2897). Both
// counts, as scripts/tool-load.mjs wrote them from the built tool lists, go into the session's start with the way its
// client's facts give, so a reader charges the one that applies.
import { readFileSync } from 'node:fs';
import { isRecord as isObj } from '@deepbuild/contracts';
import { FOREIGN } from '@deepbuild/adapters';
import { adapterOf } from './adapter-facts.js';

const readsWay = (entry: unknown): entry is { way: 'search' | 'whole' } => isObj(entry) && (entry.way === 'search' || entry.way === 'whole');
let counts: { startTokens: number; wholeTokens: number } | undefined;

/**
 * The two counts for a session on `version` whose config loads the deepbuild server, with the way its adapter's facts
 * give for that version: `unread` for a version no entry covers. Only an adapter whose tool-loading entries read a way
 * for some version is counted. Before the session's version is read, the facts' newest version stands
 * for it, as the hook mapping's does.
 */
export function toolLoad(agent: string, loads: readonly { kind: string; name: string }[], version: string | undefined): { way: 'whole' | 'search' | 'unread'; startTokens: number; wholeTokens: number } | undefined {
  if (FOREIGN.has(agent) || !loads.some((l) => l.kind === 'mcp' && l.name === 'deepbuild')) return undefined;
  const facts = adapterOf(agent)?.facts as Record<string, unknown> | undefined;
  const entries = isObj(facts?.toolLoading) && Array.isArray(facts.toolLoading.entries) ? facts.toolLoading.entries : [];
  if (!facts || !entries.some(readsWay)) return undefined;
  const at = version ?? (facts.versions as string[]).at(-1);
  const entry = entries.find((e) => isObj(e) && Array.isArray(e.versions) && e.versions.includes(at));
  const way = readsWay(entry) ? entry.way : 'unread';
  counts ??= JSON.parse(readFileSync(new URL('../tool-load.json', import.meta.url), 'utf8')) as { startTokens: number; wholeTokens: number };
  return { way, ...counts };
}
