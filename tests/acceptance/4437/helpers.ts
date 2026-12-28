import { copyFileSync, cpSync, mkdirSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ADDRESS, BOARD_COMMAND, BOARD_VIEW, Drive, RECORD, Replica, blocked, byId, fixtureCopy, flat, hits, requireMacos, run, t26,
  writes, type HubCall, type SNode, type Snapshot,
} from '../1462/helpers.ts';

export {
  ASKS, BOARD_PAGE, COMMAND_LIST, MIN, SESSIONS, askAt, focusRow, readTable, sessionAt, toList, useCleanup, words,
  type HubCall, type SNode, type Snapshot,
} from '../1462/helpers.ts';

export { BOARD_COMMAND, BOARD_VIEW, Replica, byId, flat, hits };

export const SUITE = fileURLToPath(new URL('./', import.meta.url));

export const ID = {
  model: '#4437.8cf550ac',
  select: '#4437.e6edce4a',
  draft: '#4437.0e75bb17',
  chrome: '#4437.d23ca11b',
} as const;

export type Plant = 'plant-commandk-runs-command' | 'plant-dead-end-preferences' | 'plant-tab-strip';

const BIN = join(tmpdir(), `dd4437-bin-${userInfo().uid}`);
const CARGO_ENV = { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };
const targetOf = (name: string): string => join(process.env.CARGO_TARGET_DIR ?? join(t26.REPO, 'target'), 'debug', name);
const built = new Map<string, Promise<string>>();

async function cargo(args: string[]): Promise<void> {
  const r = await run('cargo', ['build', '--locked', '-q', ...args], CARGO_ENV);
  if (r.code === 0) return;
  const missing = [...args.join(' ').matchAll(/(plant-[\w-]+)/g)].map((m) => m[1]!).find((f) => new RegExp(`feature[^\\n]*${f}|${f}[^\\n]*feature`).test(r.stderr));
  if (missing) throw Error(`crates/deep-app/Cargo.toml has no feature ${missing} (README, Plants), so this wrong program can't be built: ${r.stderr.trim().slice(0, 300)}`);
  blocked(`cargo build ${args.join(' ')} failed: ${r.stderr.split('\n').filter((l) => /error/.test(l)).slice(0, 6).join('\n') || r.stderr.slice(-600)}`);
}

export function driveBinary(...plants: Plant[]): Promise<string> {
  const key = `deep-drive-${plants.join('+') || 'plain'}`;
  let made = built.get(key);
  if (!made) {
    made = (async () => {
      requireMacos();
      mkdirSync(BIN, { recursive: true });
      if (plants.length) await driveBinary();
      await cargo(['-p', 'deep-replica', '--bin', 'deep-drive', ...(plants.length ? ['--features', plants.map((p) => `deep-app/${p}`).join(',')] : [])]);
      const out = join(BIN, key);
      copyFileSync(targetOf('deep-drive'), out);
      if (plants.length) await cargo(['-p', 'deep-replica', '--bin', 'deep-drive']);
      return out;
    })();
    built.set(key, made);
  }
  return made;
}

export const boardReplica = async (...plants: Plant[]): Promise<Replica> => Replica.on(await driveBinary(...plants), { panel: fixtureCopy('board'), view: BOARD_VIEW });
export const plainReplica = async (...plants: Plant[]): Promise<Replica> => Replica.on(await driveBinary(...plants));

export function ownFixture(name: string): string {
  const dir = join(t26.tempDir(), name);
  cpSync(join(SUITE, 'fixtures', name), dir, { recursive: true });
  return dir;
}

export async function replacingNeedsYou(bin: string): Promise<{ drive: Drive; snapshot: Snapshot }> {
  const drive = await Drive.start(bin);
  const launched = await drive.call({ call: 'launch', launch: { from: 'fixture', fixture: RECORD, center: 'deepbuild/needs-you', panel: ownFixture('needs-you-panel'), replaces: 'needs-you' } });
  if (launched.ok !== true) { await drive.stop(); blocked(`the replica didn't launch with the panel replacing Needs you: ${JSON.stringify(launched).slice(0, 400)}`); }
  const seen = await drive.call({ call: 'see' });
  return { drive, snapshot: seen.snapshot as Snapshot };
}

export const draftOf = (s: Snapshot): unknown => byId(s, 'box-draft')?.value ?? null;
export const beside = (s: Snapshot): string | null => byId(s, 'box-current')?.name ?? null;

export class HubLog {
  private seen = 0;
  constructor(private readonly r: Replica) {}
  async since(what: string): Promise<string[]> {
    const hub: HubCall[] = await this.r.hubCalls();
    const fresh = writes(hub.slice(this.seen));
    this.seen = hub.length;
    return fresh.map((c) => `${what} sent the hub ${c.method} ${JSON.stringify(c.params ?? {}).slice(0, 200)}`);
  }
}

export async function choose(r: Replica, name: string, by: 'return' | 'click'): Promise<string | null> {
  await r.press('cmd-k');
  await r.type(name);
  const found = hits((await r.see()).snapshot);
  if (!found.some((h) => h.name === name)) { await r.press('escape'); return `⌘K finds no entry named "${name}": it shows ${JSON.stringify(found.map((h) => h.name))}`; }
  if (by === 'click') await r.click({ role: 'list_box_option', name }, `a click on ⌘K's "${name}"`);
  else if (found[0]!.name === name) await r.press('enter');
  else { await r.press('escape'); return `⌘K's first hit for "${name}" is "${found[0]!.name}", so Return can't choose it`; }
  await r.pass(300);
  return null;
}

export const commandChosen = async (by: 'return' | 'click', ...plants: Plant[]): Promise<string[]> => {
  const r = await boardReplica(...plants);
  try {
    const log = new HubLog(r);
    await log.since('the launch');
    const missed = await choose(r, BOARD_COMMAND, by);
    if (missed) return [missed];
    const out = await log.since(`choosing "${BOARD_COMMAND}" in ⌘K by ${by === 'click' ? 'a click' : 'Return'}`);
    const draft = draftOf((await r.see()).snapshot);
    if (typeof draft !== 'string' || !draft.toLowerCase().includes(BOARD_COMMAND.toLowerCase())) out.push(`choosing "${BOARD_COMMAND}" in ⌘K by ${by === 'click' ? 'a click' : 'Return'} left the box's draft ${JSON.stringify(draft)}, which doesn't name "${BOARD_COMMAND}"`);
    return out;
  } finally {
    await r.stop();
  }
};

const TAB_ROLES = new Set(['tab', 'tab_list', 'tab_panel']);
const LIST_REGION = new Set(['list', 'agent-slot']);

export function regions(s: Snapshot): SNode[] {
  let top = (s.tree.children ?? []).filter((n) => !(typeof n.id === 'string' && /^notice(:|$)/.test(n.id)));
  while (top.length === 1 && typeof top[0]!.id !== 'string' && top[0]!.children?.length) top = top[0]!.children;
  return top;
}

export function chromeProblems(s: Snapshot, where: string): string[] {
  const out: string[] = [];
  const ids = regions(s).map((n) => (typeof n.id === 'string' ? n.id : `${n.role} ${JSON.stringify(n.name)}`));
  if (ids.length !== 2 || !LIST_REGION.has(ids[0]!) || !ADDRESS.test(ids[1]!)) out.push(`${where}, the window's regions are ${JSON.stringify(ids)}, not the list ("list", or "agent-slot" holding a plug-in in its place) then one page (its address)`);
  for (const n of flat(s.tree)) if (TAB_ROLES.has(n.role)) out.push(`${where}, the window draws a ${n.role} ${JSON.stringify(n.name)}${typeof n.id === 'string' ? ` (${n.id})` : ''}`);
  return out;
}

