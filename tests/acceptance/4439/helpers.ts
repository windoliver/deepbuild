import { join } from 'node:path';
import { cleanup, flat, HUB_DOWN, pageOf, Replica, replicaBin, REPO, runsIn, wordsOf, zeroCounts, type SNode, type Snapshot } from '../1461/helpers.ts';

export { cleanup, flat, HUB_DOWN, pageOf, Replica, replicaBin, REPO, runsIn, wordsOf, zeroCounts, type SNode, type Snapshot };

export const ID = {
  model: '#4439.ebde399c',
  scan: '#4439.68ba3df8',
  quiet: '#4439.d834b90c',
} as const;

export const MIN = 60_000;
export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}`); };
export const said = (v: unknown): string => (JSON.stringify(v) ?? String(v)).slice(0, 400);

export const PLANT = {
  debugForm: 'hub-error-debug-form',
  calmWhileDown: 'stage-calm-while-hub-down',
} as const;

export const FAILING = 'failing';
export const RECORD = join(REPO, 'tests/acceptance/1462/fixtures/record.events.jsonl');
export const TASTE = 'ask/01KB1462AK0000000000000001';
export const TASTE_OPTION = 'card-option:blue';
export const CART = 'session/1462e55a-7c1d-4f3e-9b2a-000000000001';
export const SHOP = 'project/shop';
export const NOTHING = 'Nothing needs you';

export const ULID = /01[0-9A-HJKMNP-TV-Z]{24}/;
export const SHA256 = /\b[0-9a-fA-F]{64}\b/;
export const DEBUG = /Io\(|Os \{|Err\(/;

export interface HubCall { method: string; params?: Record<string, unknown>; error?: unknown }

export function drawnStrings(s: Snapshot): { where: string; text: string }[] {
  const nodes = flat(s.tree).flatMap((n) => [
    { where: `${n.role} ${said(n.id ?? null)}`, text: n.name ?? '' },
    { where: `${n.role} ${said(n.id ?? null)} value`, text: typeof n.value === 'string' ? n.value : '' },
  ]);
  const runs = (s.runs ?? []).map((r) => ({ where: `a run at ${said(r.bounds)}`, text: r.text }));
  return [...nodes, ...runs].filter((x) => x.text);
}

export function leaks(s: Snapshot, state: string): string[] {
  const out: string[] = [];
  for (const { where, text } of drawnStrings(s)) {
    if (ULID.test(text)) out.push(`${state}: ${where} draws a raw ULID: ${said(text)}`);
    if (SHA256.test(text)) out.push(`${state}: ${where} draws a raw SHA-256: ${said(text)}`);
    if (DEBUG.test(text)) out.push(`${state}: ${where} draws a Rust Debug error token: ${said(text)}`);
  }
  return out;
}

export async function seeAll(r: Replica): Promise<{ snapshot: Snapshot; address: string | null; hub: HubCall[] }> {
  const reply = await r.must('see', { call: 'see' });
  if (!Array.isArray(reply.hub)) blocked('deep_drive\'s see reply has no `hub` list of what the app sent its hub');
  return { snapshot: reply.snapshot as Snapshot, address: (reply.address ?? null) as string | null, hub: reply.hub as HubCall[] };
}

export async function launched(launch: Record<string, unknown>, plant?: string): Promise<Replica> {
  const r = await Replica.start(plant ? { plant } : {});
  try {
    await r.launch(launch);
  } catch (error) {
    await r.stop();
    throw error;
  }
  return r;
}

export async function openOn(r: Replica, address: string): Promise<Snapshot> {
  await r.open(address);
  await r.wait(1000);
  const seen = await seeAll(r);
  if (seen.address !== address) blocked(`the replica didn't open ${address}: it shows ${said(seen.address)}`);
  return seen.snapshot;
}

export function emptyLine(s: Snapshot): { name: string; drawn: string; mark: string } | undefined {
  const page = pageOf(s);
  const node = page ? flat(page).find((n) => n.id === 'empty') : undefined;
  if (!node) return undefined;
  return { name: node.name ?? '', drawn: runsIn(s, node.bounds).map((r) => r.text).join(' '), mark: String(node.value ?? '') };
}

export function calmWhileDown(s: Snapshot, where: string): string[] {
  const out: string[] = [];
  const page = pageOf(s);
  if (!page) return [`${where}, the window shows no one page`];
  if (!wordsOf(s, page).includes(HUB_DOWN)) out.push(`${where}, the page doesn't say "${HUB_DOWN}": it reads ${said(wordsOf(s, page).slice(0, 300))}`);
  for (const n of flat(s.tree)) {
    if ((n.id === 'empty' || n.id === 'list-empty') && String(n.value ?? '') === 'idle') out.push(`${where}, the empty line ${String(n.id)} reads calm (value idle): ${said(n.name)}`);
  }
  for (const { where: at, text } of drawnStrings(s)) if (text.includes(NOTHING)) out.push(`${where}, ${at} reads calm: ${said(text)}`);
  out.push(...zeroCounts(s).map((z) => `${where}, ${z}`));
  return out;
}

export const QUIET_CHECK = join(REPO, 'scripts/quiet-check.mjs');
export const WINDOWS = ['800x600', '1512x982'] as const;
export const THEMES = ['light', 'dark'] as const;
