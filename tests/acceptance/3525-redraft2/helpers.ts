import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';
import { Stand, World, cleanup, makeHome, startHub, t26, t393, uuidOf, type Line } from '../806/helpers.ts';
import { Bound } from '../2898/helpers.ts';

export { cleanup, t26, type Line };

export const TEST_MS = 900_000; // deadline: bounds one test, a hub start, a pack check and two held waits of about 40 s
export const CALL_MS = 600_000; // deadline: bounds one call, the first deep_kinds of which checks the shipped packs
export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const NODE = process.execPath;
export const CLI = t26.CLI;
export const PLANT = fileURLToPath(new URL('./fixtures/swap.mjs', import.meta.url));
export const brief = (v: unknown, n = 400): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);

export const LOOKUPS = [
  { form: 'list', args: { op: 'list' }, shows: '' },
  { form: 'field', args: { op: 'field', path: 'slab@1.size' }, shows: 'slab@1.size' },
  { form: 'read', args: { op: 'read', guide: 'canvas-working-order' }, shows: 'canvas-working-order' },
  { form: 'word', args: { op: 'word', word: 'BoxGeometry' }, shows: 'mapped' },
] as const;
export type Lookup = typeof LOOKUPS[number];

export function planFact(): string | undefined {
  const facts = JSON.parse(readFileSync(join(REPO, 'adapters/claude-code.facts.json'), 'utf8')) as Line;
  const row = ((facts.mods?.holdsWhen ?? []) as Line[]).find((r) => r.case === 'plan');
  return typeof row?.text === 'string' ? row.text : undefined;
}

export function argsFor(tools: readonly Line[], tool: string, picked: Line): Line {
  const schema = tools.find((t) => t.name === tool)?.inputSchema as Line | undefined;
  const props = Object.keys((schema?.properties ?? {}) as Line);
  const unknown = Object.keys(picked).filter((k) => !props.includes(k));
  expect(unknown, `BLOCKED: ${tool}'s listed schema takes ${Object.keys(picked).join(', ')}: ${brief(schema, 800)}`).toEqual([]);
  return { ...Object.fromEntries(props.map((k) => [k, null])), ...picked };
}

export const listedReadOnly = (tools: readonly Line[], tool: string): boolean => (tools.find((t) => t.name === tool)?.annotations as Line | undefined)?.readOnlyHint === true;

export interface Reached { held: boolean; outcome?: t26.Outcome }
export class PlanModeClient {
  constructor(readonly server: Bound, readonly tools: readonly Line[]) {}
  async call(tool: string, args: Line, id = t26.nextId(tool)): Promise<Reached> {
    if (!listedReadOnly(this.tools, tool)) return { held: true };
    const { reply, ms } = await this.server.request('tools/call', { name: tool, arguments: args }, CALL_MS, id); // deadline: bounds one lookup the client lets through
    return { held: false, outcome: t26.outcomeOf(reply, ms) };
  }
}

export function answerProblem(l: Lookup, o: t26.Outcome): string | undefined {
  const text = JSON.stringify(o.reply.result ?? o.reply.error) ?? '';
  if (o.protocolError || o.isError) return `deep_kinds ${l.form} was refused: ${text.slice(0, 600)}`;
  if (o.value === undefined || o.value === null) return `deep_kinds ${l.form} answered nothing: ${text.slice(0, 600)}`;
  if (l.shows && !text.includes(l.shows)) return `deep_kinds ${l.form} answered without ${l.shows}: ${text.slice(0, 600)}`;
  return undefined;
}

export interface Session { label: string; id: string; ask: string; stand: Stand; server: Bound; tools: Line[] }
export interface Lookups { hub: t26.Hub; sessions: Map<string, Session> }

export async function lookupsWorld(planned: { label: string; planted?: boolean }[]): Promise<Lookups> {
  const { tmp, home } = makeHome();
  const ids = planned.map((p) => uuidOf(`3525-redraft2:${p.label}`));
  const world = new World(join(tmp, 'world.json'), { names: Object.fromEntries(planned.map((p, i) => [ids[i], `Claude Code: ${p.label}`])), panels: t393.PANELS });
  const work = t26.makeWorktree(join(tmp, 'work'));
  const asks: string[] = [];
  await t26.seed(home, async (s) => {
    for (const id of ids) {
      await s.start(id, work.path);
      asks.push(await s.raise(id, 'taste', 'Which border for the gate?'));
    }
  });
  const hub = await startHub(home, { world: world.path });
  const sessions = new Map<string, Session>();
  for (const [i, p] of planned.entries()) {
    const stand = Stand.start(home, work.path, 'claude-code', ids[i]!);
    await stand.establish(hub);
    const server = new Bound(stand, p.planted ? [NODE, '--import', PLANT, CLI, 'mcp'] : [NODE, CLI, 'mcp']);
    await t26.initialize(server);
    const tools = await server.tools();
    expect(tools.some((t) => t.name === 'deep_kinds'), `BLOCKED: ${p.label}'s deep mcp lists deep_kinds: ${tools.map((t) => String(t.name)).join(', ')}`).toBe(true);
    sessions.set(p.label, { label: p.label, id: ids[i]!, ask: asks[i]!, stand, server, tools });
  }
  return { hub, sessions };
}
