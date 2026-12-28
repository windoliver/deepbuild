import { execFile } from 'node:child_process';
import { copyFileSync, mkdirSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';
import {
  armed, ASKS, askAt, BOARD_VIEW, blocked, byId, confirmFile, fixtureCopy, flat, MIN, REPO, Replica, requireMacos, sessionAt, SESSIONS,
  useCleanup, type HubCall, type SNode, type Snapshot,
} from '../1462/helpers.ts';

export { askAt, ASKS, MIN, Replica, sessionAt, SESSIONS, useCleanup, type HubCall, type SNode, type Snapshot };

export const ID = { workflows: '#4437.d23ca11b' } as const;

const BIN = join(tmpdir(), `dd4437w3-bin-${userInfo().uid}`);
const CARGO_ENV = { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };
const built = new Map<string, Promise<string>>();

function cargoBuild(features: string): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile('cargo', ['build', '--locked', '-q', '-p', 'deep-replica', '--bin', 'deep-drive', '--features', features], { cwd: REPO, env: CARGO_ENV, maxBuffer: 64 * 1024 * 1024 }, (error, _out, stderr) => {
      if (!error) return resolve();
      reject(Error(`BLOCKED: cargo build -p deep-replica --features ${features} failed: ${String(stderr).split('\n').filter((l) => /error/.test(l)).slice(0, 6).join('\n') || String(stderr).slice(-600)}`));
    });
  });
}

export function driveBinary(planted: boolean): Promise<string> {
  const key = planted ? 'deep-drive-plants' : 'deep-drive-confirm';
  let made = built.get(key);
  if (!made) {
    const before = planted ? driveBinary(false) : Promise.resolve('');
    made = before.then(async () => {
      requireMacos();
      mkdirSync(BIN, { recursive: true });
      await cargoBuild(planted ? 'env-plants,deep-app/test-confirm' : 'deep-app/test-confirm');
      const out = join(BIN, key);
      copyFileSync(join(process.env.CARGO_TARGET_DIR ?? join(REPO, 'target'), 'debug', 'deep-drive'), out);
      return out;
    });
    built.set(key, made);
  }
  return made;
}

export async function launch(o: { plant?: string; board?: boolean } = {}): Promise<Replica> {
  const env: Record<string, string> = { DEEP_APP_TEST_CONFIRM: confirmFile('confirmed') };
  if (o.plant) env.DEEP_HUB_PLANT = o.plant;
  const bin = await driveBinary(o.plant !== undefined);
  return Replica.on(bin, o.board ? { env, panel: fixtureCopy('board'), view: BOARD_VIEW } : { env });
}

export type Operator = 'View' | 'Select' | 'Answer' | 'Type';
export const OPERATORS: readonly string[] = ['View', 'Select', 'Answer', 'Type'];

export interface Seen { snapshot: Snapshot; address: string | null; hub: HubCall[] }
export interface Step { op: Operator; does: string; act: (r: Replica) => Promise<void>; expect?: (seen: Seen) => string[] }
export interface Workflow { name: string; from?: string; steps: Step[]; goal: (seen: Seen, typed: HubCall[]) => string[] }
export interface Done { op: string; does: string; writes: HubCall[]; seen: Seen; expected: string[] }
export interface Run { name: string; start: Seen; steps: Done[]; goal: string[]; menuWords: string[] }

const NOT_WRITES = /(\.read$)|^(hub\.health|health|stream\.subscribe|ask\.card|views\.installed|views\.shown|views\.hidden|canvas\.drawn|notifications\.report|memory\.list|card\.used)$/;
export const writesIn = (calls: readonly HubCall[]): HubCall[] => calls.filter((c) => !NOT_WRITES.test(c.method));
export const MAY_WRITE: Record<string, readonly string[]> = {
  View: [],
  Select: [],
  Answer: ['ask.answer'],
  Type: ['box.say', 'session.note', 'command.run', 'ask.answer'],
};

const TAB_ROLES = new Set(['tab', 'tab_list', 'tab_panel']);
const TAB_WORDS = /\b(tabs?|dock(s|ed|ing)?)\b/i;
const OVERLAY = (n: SNode): boolean => n.id === 'command-list' || n.id === 'context-menu' || (typeof n.id === 'string' && /^notice(:|$)/.test(n.id)) || ['status', 'menu', 'tooltip', 'alert'].includes(n.role);

export function regions(s: Snapshot): SNode[] {
  return (s.tree.children ?? []).filter((n) => !OVERLAY(n) && (n.bounds?.[2] ?? 0) > 0 && (n.bounds?.[3] ?? 0) > 0);
}

export function shapeProblems(seen: Seen, when: string): string[] {
  const out: string[] = [];
  for (const n of flat(seen.snapshot.tree)) {
    if (TAB_ROLES.has(n.role)) out.push(`${when}: the window shows a ${n.role} node ${JSON.stringify(n.name ?? n.id)}`);
    for (const w of [n.name, typeof n.value === 'string' ? n.value : null]) if (w && TAB_WORDS.test(w)) out.push(`${when}: the window shows the words ${JSON.stringify(w)}`);
  }
  const top = regions(seen.snapshot);
  const named = top.map((n) => `${String(n.id)} ${JSON.stringify(n.bounds)}`);
  if (top.length !== 2) out.push(`${when}: the window has ${top.length} top-level regions, not two (list | page): ${named.join(', ')}`);
  else {
    const [left, right] = [...top].sort((a, b) => (a.bounds[0] ?? 0) - (b.bounds[0] ?? 0));
    if (seen.address && right!.id !== seen.address) out.push(`${when}: the page ${seen.address} isn't the right-hand region: the regions are ${named.join(', ')}`);
    if ((left!.bounds[0] ?? 0) + (left!.bounds[2] ?? 0) > (right!.bounds[0] ?? 0) + 8) out.push(`${when}: the two regions overlap rather than split side by side: ${named.join(', ')}`);
  }
  return out;
}

export function judge(run: Run): string[] {
  const out: string[] = [];
  const at = (i: number, d: Done): string => `${run.name}, interaction ${i + 1} (${d.op}: ${d.does})`;
  if (run.steps.length > 2) out.push(`${run.name} takes ${run.steps.length} interactions, more than 2`);
  out.push(...shapeProblems(run.start, `${run.name}, before its first interaction`));
  run.steps.forEach((d, i) => {
    if (!OPERATORS.includes(d.op)) out.push(`${at(i, d)} uses ${d.op}, none of View, Select, Answer, Type`);
    const allowed = MAY_WRITE[d.op] ?? [];
    for (const c of d.writes) if (!allowed.includes(c.method)) out.push(`${at(i, d)} wrote ${c.method} ${JSON.stringify(c.params ?? {}).slice(0, 200)}`);
    out.push(...d.expected.map((e) => `${at(i, d)}: ${e}`));
    out.push(...shapeProblems(d.seen, at(i, d)));
  });
  out.push(...run.goal.map((g) => `${run.name} doesn't reach its goal: ${g}`));
  out.push(...run.menuWords.map((w) => `${run.name}: the menu bar shows ${JSON.stringify(w)}`));
  return out;
}

async function look(r: Replica): Promise<Seen> {
  const s = await r.see();
  if (!s.hub) blocked("deep_drive's see reply has no `hub` list of what the app sent its hub");
  return { snapshot: s.snapshot, address: s.address, hub: s.hub ?? [] };
}

export async function perform(r: Replica, w: Workflow): Promise<Run> {
  if (w.from) {
    await r.open(w.from);
    await r.pass(500);
    const there = (await r.see()).address;
    if (there !== w.from) blocked(`the replica didn't open ${w.from} before "${w.name}": it shows ${JSON.stringify(there)}`);
  }
  const steps: Done[] = [];
  const start = await look(r);
  let seen = start;
  const typed: HubCall[] = [];
  for (const step of w.steps) {
    const from = seen.hub.length;
    let failed: string[] = [];
    try {
      await step.act(r);
    } catch (error) {
      const message = (error as Error).message;
      if (message.startsWith('BLOCKED')) throw error;
      failed = [`it couldn't be done: ${message.slice(0, 300)}`];
    }
    seen = await look(r);
    const writes = writesIn(seen.hub.slice(from));
    if (step.op === 'Type' || step.op === 'Answer') typed.push(...writes);
    steps.push({ op: step.op, does: step.does, writes, seen, expected: [...failed, ...(step.expect?.(seen) ?? [])] });
  }
  const menuWords = (await r.menus()).flatMap((m) => [m.name, ...flatItems(m.items)]).filter((name) => TAB_WORDS.test(name));
  return { name: w.name, start, steps, goal: w.goal(seen, typed), menuWords };
}

interface Item { name: string; items?: Item[] }
const flatItems = (items: readonly Item[]): string[] => items.flatMap((i) => [i.name, ...flatItems(i.items ?? [])]);

export const said = (v: unknown): string => (JSON.stringify(v) ?? String(v)).slice(0, 300);
export const draftOf = (s: Snapshot): unknown => byId(s, 'box-draft')?.value;

export async function chooseInCommandK(r: Replica, query: string): Promise<void> {
  await r.press('cmd-k');
  await r.type(query);
  await r.press('enter');
  await r.pass(800);
}

export async function answerWith(r: Replica, option: string): Promise<void> {
  if ((await armed(r)) !== 'armed') blocked(`the card never armed before pressing ${option}`);
  await r.click({ id: `card-option:${option}` }, `a press on the card's option ${option}`);
  await r.pass(1000);
}

export async function selectRow(r: Replica, id: string): Promise<void> {
  await r.click({ id }, `a click on the list's row ${id}`);
  await r.pass(800);
}

export async function sendFromBox(r: Replica, words?: string): Promise<void> {
  if (words === undefined) await r.click({ id: 'box-draft' }, 'a click in the box');
  else await r.must(`typing "${words}" in the box`, { call: 'act', locator: { id: 'box-draft' }, act: { kind: 'type', text: words } });
  await r.press('enter');
  await r.pass(1500);
}

export const answered = (ask: string, option: string) => (_: Seen, typed: HubCall[]): string[] =>
  typed.some((c) => c.method === 'ask.answer' && c.params?.ask === ask && c.params?.option === option) ? [] : [`no ask.answer of ${ask} with ${option}: the Answer and Type interactions wrote ${said(typed)}`];
export const shows = (address: string) => (seen: Seen): string[] =>
  seen.address === address ? [] : [`the window shows ${JSON.stringify(seen.address)}, not ${address}`];
