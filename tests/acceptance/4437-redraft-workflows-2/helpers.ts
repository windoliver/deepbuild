import { copyFileSync, mkdirSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';
import { afterAll } from 'vitest';
import {
  ASKS, BOARD_VIEW, byId, confirmFile, fixtureCopy, flat, REPO, Replica, run, SESSIONS, t26, type HubCall, type SNode,
  type Snapshot,
} from '../1462/helpers.ts';

export { ASKS, byId, flat, Replica, SESSIONS, type HubCall, type SNode, type Snapshot };

export const MIN = 60_000;
export const CRITERION = '#4437.d23ca11b';
export const BOARD_COMMAND = 'Refresh board';
export const BOARD_PAGE = 'Board: alpha';

export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}`); };
export const useCleanup = (): void => { afterAll(() => t26.cleanup(), 60_000); };
export function requireMacos(): void {
  if (process.platform !== 'darwin') blocked(`the replica draws on macOS only; this is ${process.platform}`);
}

const BIN = join(tmpdir(), `dd4437w2-bin-${userInfo().uid}`);
const CARGO_ENV = { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };
const built = new Map<string, Promise<string>>();

export function driveBinary(planted: boolean): Promise<string> {
  const name = planted ? 'deep-drive-plants' : 'deep-drive-plain';
  let made = built.get(name);
  if (!made) {
    made = (async () => {
      const features = planted ? 'env-plants,deep-app/test-confirm' : 'deep-app/test-confirm';
      const r = await run('cargo', ['build', '--locked', '-q', '-p', 'deep-replica', '--bin', 'deep-drive', '--features', features], CARGO_ENV);
      if (r.code !== 0) blocked(`cargo build -p deep-replica --bin deep-drive --features ${features} failed: ${r.stderr.slice(-800)}`);
      mkdirSync(BIN, { recursive: true });
      const out = join(BIN, name);
      copyFileSync(join(process.env.CARGO_TARGET_DIR ?? join(REPO, 'target'), 'debug', 'deep-drive'), out);
      return out;
    })();
    built.set(name, made);
  }
  return made;
}

export type Operator = 'View' | 'Select' | 'Answer' | 'Type';
export interface Step { op: Operator; how: string; act: (r: Replica) => Promise<unknown>; check?: (s: Snapshot) => string | null }
export interface Ended { writes: HubCall[][]; address: string | null; snapshot: Snapshot }
export interface Workflow { name: string; board?: boolean; from?: string; steps: Step[]; goal: (end: Ended) => string | null }

export const viewMenu = (item: string): Step => ({
  op: 'View', how: `View ▸ ${item}`,
  act: (r) => r.must(`the menu item View ▸ ${item}`, { call: 'act', act: { kind: 'menu', path: ['View', item] } }),
});
export const clickRow = (id: string): Step => ({ op: 'Select', how: `a click on the row ${id}`, act: (r) => r.click({ id }) });
export const find = (query: string, key = 'cmd-k', check?: Step['check']): Step => ({
  op: 'Select', how: `${key}, "${query}", Return`, ...(check ? { check } : {}),
  act: async (r) => { await r.press(key); await r.type(query); await r.press('enter'); },
});
export const link = (url: string): Step => ({
  op: 'Select', how: `the link ${url}`,
  act: (r) => r.must(`opening ${url}`, { call: 'open', open: { url } }),
});
export const answer = (option: string): Step => ({ op: 'Answer', how: `a click on card-option:${option}`, act: (r) => r.click({ id: `card-option:${option}` }) });
export const setBox = (r: Replica, words: string): Promise<unknown> =>
  r.must(`setting the box to "${words}"`, { call: 'act', locator: { id: 'box-draft' }, act: { kind: 'set', value: words } });
export const returnInBox = (r: Replica): Promise<unknown> =>
  r.must('Return in the box', { call: 'act', locator: { id: 'box-draft' }, act: { kind: 'press', keys: 'enter' } });
export const type = (words?: string): Step => ({
  op: 'Type', how: words === undefined ? 'Return in the box' : `"${words}" and Return in the box`,
  act: async (r) => { if (words !== undefined) await setBox(r, words); await returnInBox(r); },
});

const READS = /(\.read$)|^(hub\.health|health|stream\.subscribe|ask\.card|views\.installed|views\.shown|views\.hidden|canvas\.drawn)$/;
export const writes = (calls: readonly HubCall[]): HubCall[] => calls.filter((c) => !READS.test(c.method));
const ANSWERS = /^(ask\.|card\.used$)/;
const shown = (calls: readonly HubCall[]): string => JSON.stringify(calls.map((c) => ({ method: c.method, params: c.params }))).slice(0, 400);
const said = (n: SNode): string => `${n.role}${n.name ? ` "${n.name}"` : ''}${typeof n.id === 'string' ? ` (${n.id})` : ''}`;

export function writeFailures(step: Step, made: readonly HubCall[]): string[] {
  if (!made.length) return [];
  const doing = `${step.op} (${step.how})`;
  if (step.op === 'View' || step.op === 'Select') return [`${doing} wrote ${shown(made)}; only Answer and Type write`];
  if (step.op === 'Answer') {
    const other = made.filter((c) => !ANSWERS.test(c.method));
    return other.length ? [`${doing} wrote ${shown(other)} besides its answer`] : [];
  }
  const answered = made.filter((c) => ANSWERS.test(c.method));
  return answered.length ? [`${doing} wrote ${shown(answered)}; only Answer answers`] : [];
}

const TAB_ROLES = new Set(['tab', 'tab_list', 'tab_panel']);
const across = (a: SNode, b: SNode): boolean => a.bounds[0]! < b.bounds[0]! + b.bounds[2]! && b.bounds[0]! < a.bounds[0]! + a.bounds[2]!;
export function chromeFailures(s: Snapshot): string[] {
  const out = flat(s.tree).filter((n) => TAB_ROLES.has(n.role)).map((n) => `a ${n.role} node is shown: ${said(n)}`);
  const groups = (s.tree.children ?? []).filter((n) => n.role === 'group' && Array.isArray(n.bounds) && n.bounds.length === 4);
  const spanning = groups.filter((g) => groups.some((a) => a !== g && across(a, g) && groups.some((b) => b !== g && b !== a && across(b, g) && !across(a, b))));
  for (const g of spanning) out.push(`a top-level region spans the list | page split: ${said(g)}`);
  const columns: SNode[][] = [];
  for (const g of groups.filter((x) => !spanning.includes(x))) {
    const joined = columns.filter((c) => c.some((x) => across(x, g)));
    const merged = [g, ...joined.flat()];
    for (const c of joined) columns.splice(columns.indexOf(c), 1);
    columns.push(merged);
  }
  if (columns.length > 2) out.push(`the window shows ${columns.length} top-level regions side by side, not two (list | page): ${columns.map((c) => c.map(said).join(' + ')).join(', ')}`);
  return out;
}

const SETTLE = 1500;

export async function walk(w: Workflow, bin: string, env: Record<string, string> = {}): Promise<string[]> {
  const out: string[] = [];
  const at = (m: string): void => { out.push(`${w.name}: ${m}`); };
  if (w.steps.length > 2) at(`takes ${w.steps.length} interactions (${w.steps.map((s) => `${s.op}: ${s.how}`).join('; ')}), more than 2`);
  const r = await Replica.on(bin, {
    env: { DEEP_APP_TEST_CONFIRM: confirmFile('confirmed'), ...env },
    ...(w.board ? { panel: fixtureCopy('board'), view: BOARD_VIEW } : {}),
  });
  try {
    if (w.from) await r.open(w.from);
    await r.pass(3000);
    let s = await r.see();
    for (const f of chromeFailures(s.snapshot)) at(`before its first interaction, ${f}`);
    let seen = (s.hub ?? blocked('deep_drive\'s see reply has no `hub` list of what the app sent its hub')).length;
    const made: HubCall[][] = [];
    for (const step of w.steps) {
      try {
        await step.act(r);
      } catch (error) {
        at(`${step.op} (${step.how}) could not be done: ${(error as Error).message}`);
        break;
      }
      await r.pass(SETTLE);
      s = await r.see();
      const hub = s.hub ?? [];
      const these = writes(hub.slice(seen));
      seen = hub.length;
      made.push(these);
      for (const f of writeFailures(step, these)) at(f);
      for (const f of chromeFailures(s.snapshot)) at(`after ${step.op} (${step.how}), ${f}`);
      const checked = step.check?.(s.snapshot);
      if (checked) at(`after ${step.op} (${step.how}), ${checked}`);
    }
    const missed = w.goal({ writes: made, address: s.address, snapshot: s.snapshot });
    if (missed) at(`does not reach its goal: ${missed}`);
  } finally {
    await r.stop();
  }
  return out;
}

export async function walkAll(ws: readonly Workflow[], bin: string, env: Record<string, string> = {}): Promise<string[]> {
  const out: string[] = [];
  for (const w of ws) out.push(...await walk(w, bin, env));
  return out;
}

export const answered = (handle: string, option: string) => (end: Ended): string | null =>
  end.writes.flat().some((c) => c.method === 'ask.answer' && c.params?.ask === handle && c.params?.option === option)
    ? null : `no ask.answer of ${handle} with ${option}; it wrote ${shown(end.writes.flat())}`;
export const shows = (address: string) => (end: Ended): string | null =>
  end.address === address ? null : `the window shows ${JSON.stringify(end.address)}, not ${address}`;
export const draftNames = (word: RegExp) => (s: Snapshot): string | null => {
  const draft = byId(s, 'box-draft')?.value;
  return typeof draft === 'string' && word.test(draft) ? null : `the box's draft is ${JSON.stringify(draft ?? null)}, not a preview that matches ${word}`;
};
export const lastStepWrote = (word: RegExp) => (end: Ended): string | null => {
  const last = end.writes[end.writes.length - 1] ?? [];
  return last.some((c) => word.test(JSON.stringify({ method: c.method, params: c.params ?? {} }))) ? null : `its last interaction wrote ${shown(last)}, nothing that matches ${word}`;
};
export const noted = (session: string, words: string) => (end: Ended): string | null =>
  end.writes.flat().some((c) => c.method === 'session.note' && c.params?.session === session && c.params?.text === words)
    ? null : `no session.note to ${session} with "${words}"; it wrote ${shown(end.writes.flat())}`;
export const boxSaid = (word: RegExp) => (end: Ended): string | null => {
  const last = end.writes[end.writes.length - 1] ?? [];
  return last.some((c) => c.method === 'box.say' && word.test(String(c.params?.words ?? ''))) ? null : `its last interaction wrote ${shown(last)}, no box.say whose words match ${word}`;
};

const CONCEPT = /\b(tabs?|docks?|docked|docking)\b/i;
export function conceptFailures(names: readonly { where: string; name: string }[]): string[] {
  return names.filter((n) => CONCEPT.test(n.name)).map((n) => `${n.where} names a tab or dock: "${n.name}"`);
}

export async function shownNames(bin: string, board: boolean): Promise<{ where: string; name: string }[]> {
  const r = await Replica.on(bin, {
    env: { DEEP_APP_TEST_CONFIRM: confirmFile('confirmed') },
    ...(board ? { panel: fixtureCopy('board'), view: BOARD_VIEW } : {}),
  });
  try {
    await r.pass(3000);
    const out: { where: string; name: string }[] = [];
    const walkMenu = (path: string, items: readonly { name: string; items?: unknown[] }[]): void => {
      for (const item of items) {
        out.push({ where: `the menu item ${path} ▸ ${item.name}`, name: item.name });
        if (Array.isArray(item.items)) walkMenu(`${path} ▸ ${item.name}`, item.items as { name: string }[]);
      }
    };
    for (const m of await r.menus()) walkMenu(m.name, m.items ?? []);
    await r.press('cmd-k');
    const list = byId((await r.see()).snapshot, 'command-list');
    if (!list) blocked('⌘K drew no command-list');
    for (const n of flat(list!).filter((x) => x.role === 'list_box_option')) out.push({ where: '⌘K\'s entry', name: n.name ?? '' });
    await r.press('escape');
    for (const n of flat((await r.see()).snapshot.tree)) if (n.name) out.push({ where: `the window's ${n.role}${typeof n.id === 'string' ? ` (${n.id})` : ''}`, name: n.name });
    return out;
  } finally {
    await r.stop();
  }
}

export async function openingSnapshot(bin: string): Promise<Snapshot> {
  const r = await Replica.on(bin, { env: { DEEP_APP_TEST_CONFIRM: confirmFile('confirmed') } });
  try { await r.pass(3000); return (await r.see()).snapshot; } finally { await r.stop(); }
}
