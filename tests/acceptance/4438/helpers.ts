import { join } from 'node:path';
import { cleanup, flat, Replica, REPO, type SNode, type Snapshot } from '../1461/helpers.ts';

export { cleanup, flat, Replica, type SNode, type Snapshot };

export const ID = {
  model: '#4438.cd256183',
  compact: '#4438.d27b66d3',
  focus: '#4438.d6f46468',
  undo: '#4438.09c3ef44',
} as const;

export const MIN = 60_000;
export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}`); };
export const said = (v: unknown): string => (JSON.stringify(v) ?? String(v)).slice(0, 400);

export const PLANT = {
  fixedHeight: 'card-min-height-560',
  reclaimsFocus: 'card-reclaims-focus',
  undoCardOnly: 'undo-card-only',
} as const;

export const COMPACT = [800, 600] as const;
export const ARM_MS = 500;
export const UNDO_MS = 10_000;

export const THREE_ASKS = join(REPO, 'tests/acceptance/1462/fixtures/record.events.jsonl');
export const BATCH = join(REPO, 'tests/acceptance/327/fixtures/kinds/batched.events.jsonl');
export const BATCH_ASK = 'ask:01MD327E000000000000000013';
export const BATCH_DECLINE = 'card-option:decline';

export const CARD = 'question-card';
export const HEADER = 'card-header';
export const BODY = 'card-body';
export const BOX = 'box';
export const DRAFT = 'box-draft';

export interface HubCall { method: string; params?: Record<string, unknown>; error?: unknown }

export const askAddress = (handle: string): string => `ask/${handle.slice('ask:'.length)}`;
export const byId = (s: Snapshot, id: string): SNode | undefined => flat(s.tree).find((n) => n.id === id);
export const cardValue = (s: Snapshot): string => String(byId(s, CARD)?.value ?? 'no card');
export const askRowsInOrder = (s: Snapshot): string[] => flat(s.tree).map((n) => n.id).filter((id): id is string => typeof id === 'string' && /^ask:[0-9A-Z]{26}$/.test(id));
export const drawnWords = (s: Snapshot): string[] => flat(s.tree).flatMap((n) => [n.name ?? '', typeof n.value === 'string' ? n.value : '']).filter(Boolean);
export const optionsOf = (s: Snapshot): SNode[] => flat(s.tree).filter((n) => typeof n.id === 'string' && n.id.startsWith('card-option:'));

export function windowBox(s: Snapshot): number[] {
  return [0, 0, s.window.size[0]! * s.window.scale, s.window.size[1]! * s.window.scale];
}

export function inside(inner: readonly number[], outer: readonly number[]): boolean {
  const [x, y, w, h] = inner as [number, number, number, number];
  const [ox, oy, ow, oh] = outer as [number, number, number, number];
  return w > 0 && h > 0 && x >= ox && y >= oy && x + w <= ox + ow && y + h <= oy + oh;
}

export async function seeAll(r: Replica): Promise<{ snapshot: Snapshot; address: string | null; hub: HubCall[] }> {
  const reply = await r.must('see', { call: 'see' });
  if (!Array.isArray(reply.hub)) blocked('deep_drive\'s see reply has no `hub` list of what the app sent its hub');
  return { snapshot: reply.snapshot as Snapshot, address: (reply.address ?? null) as string | null, hub: reply.hub as HubCall[] };
}

export async function replicaAt(fixture: string, size: readonly number[] | null, plant?: string): Promise<Replica> {
  const r = await Replica.start(plant ? { plant } : {});
  try {
    await r.launch({ from: 'fixture', fixture, center: 'deepbuild/needs-you', ...(size ? { size: [...size] } : {}) });
  } catch (error) {
    await r.stop();
    blocked(`the replica didn't launch on ${fixture.slice(REPO.length + 1)}: ${(error as Error).message}`);
  }
  return r;
}

export async function openOn(r: Replica, address: string): Promise<void> {
  await r.open(address);
  const shown = (await seeAll(r)).address;
  if (shown !== address) blocked(`the replica didn't open ${address}: it shows ${said(shown)}`);
}

export async function waitArmed(r: Replica, withinMs: number): Promise<string> {
  for (let waited = 0; waited <= withinMs; waited += 100) {
    const value = cardValue((await seeAll(r)).snapshot);
    if (value === 'armed') return value;
    await r.wait(100);
  }
  return cardValue((await seeAll(r)).snapshot);
}

export function undoStrip(s: Snapshot): { undo: SNode | undefined; words: string[] } {
  const parents = new Map<SNode, SNode>();
  for (const n of flat(s.tree)) for (const c of n.children ?? []) parents.set(c, n);
  const undo = flat(s.tree).find((n) => n.role === 'button' && /\bUndo\b/.test(n.name ?? ''));
  const strip = undo ? parents.get(undo) ?? undo : undefined;
  return { undo, words: strip ? drawnWords({ ...s, tree: strip }) : [] };
}
