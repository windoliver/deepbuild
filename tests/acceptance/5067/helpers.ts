import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeHome, newSession, startHub, type Hub } from '../16/helpers.ts';
import { seed, ulid } from '../26/helpers.ts';
import { quiet } from '../1463/helpers.ts';
import { needBuilds } from '../1461/helpers.ts';
import {
  appBins, blocked, byId, cleanup, driveBins, inconclusive, inside, listOf, listView, MIN, OPENING, overlap, RealApp, Replica, REPO,
  runsIn, settled, slot, tempDir, type AxNode, type Run, type Snapshot,
} from '../1808/helpers.ts';

export { appBins, blocked, cleanup, driveBins, inconclusive, MIN, OPENING, RealApp, Replica, type Snapshot };

export const PLANT = {
  firstUnmeasured: 'ask-row-first-unmeasured',
  titleClips: 'ask-title-clips',
} as const;

export const QUESTIONS = {
  taste: 'Which header colour for the cart page?',
  choice: 'Which store keeps the release notes?',
} as const;

export interface Ask { handle: string; question: string; kind: 'taste' | 'choice' }
export interface World { home: string; hub: Hub; asks: Ask[] }

const letters = (id: string): string => id.replace(/[^0-9A-Za-z]/g, '');

export async function makeWorld(): Promise<World> {
  needBuilds();
  const home = makeHome();
  const base = tempDir();
  const dir = join(base, 'shop');
  mkdirSync(dir, { recursive: true });
  execFileSync('git', ['init', '-q'], { cwd: dir, env: { ...process.env, GIT_CONFIG_NOSYSTEM: '1', HOME: dir } });
  const kinds = ['taste', 'choice'] as const;
  const sessions = kinds.map(() => newSession(home, 'claude-code', dir).id);
  const asks: Ask[] = [];
  const first = Date.now() - 4 * MIN;
  await seed(home, async (s) => {
    for (const [i, kind] of kinds.entries()) {
      const at = first + i * MIN;
      const id = sessions[i]!;
      const who = { actor: 'you', scope: 'you', session: id, project: 'shop' };
      s.at(at);
      await s.start(id, dir);
      await s.record.append({ writer: 'app', ...who }, { v: 1, id: ulid(at), kind: 'task.created', ts: at, data: { task_ref: `task:${ulid(at)}`, thread: id, owner: 'you', title: `Task ${i + 1}` } });
      s.at(at + 1000);
      await s.record.append({ writer: 'core', ...who }, { v: 2, id: ulid(at + 1000), kind: 'session.attention', ts: at + 1000, subject: `session:${letters(id)}`, data: { state: 'finished' } });
      s.at(at + 2000);
      asks.push({ handle: await s.raise(id, kind, QUESTIONS[kind]), question: QUESTIONS[kind], kind });
    }
  }, first);
  const version = (JSON.parse(readFileSync(join(REPO, 'packages/cli/package.json'), 'utf8')) as { version: string }).version;
  writeFileSync(join(home, '.deepbuild', 'setup-finished.json'), JSON.stringify({ version }));
  const confirm = join(base, 'confirm');
  writeFileSync(confirm, 'confirmed\n');
  const hub = await startHub({ home, env: { DEEP_HUB_TEST_CONFIRM: confirm } });
  await quiet(hub);
  return { home, hub, asks };
}

const squash = (text: string): string => text.replace(/\s+/g, '');
const ELLIPSIS = '…';
const named = (a: Ask): string => `row ${a.handle} ("${a.question}")`;
const points = (s: Snapshot, px: number): number => Math.round((px / s.window.scale) * 10) / 10;
export const listWidth = (s: Snapshot): number => { const l = listOf(s); return l ? points(s, l.bounds[2]!) : 0; };

export function windowFailures(s: Snapshot): string[] {
  const out: string[] = [];
  if (s.window.size[0] !== OPENING.width || s.window.size[1] !== OPENING.height) out.push(`the window is ${s.window.size.join('×')}, not the default ${OPENING.width}×${OPENING.height}`);
  const width = listWidth(s);
  if (Math.abs(width - 260) > 4) out.push(`the list is ${width} wide, not 260`);
  return out;
}

export function topAsk(s: Snapshot, asks: readonly Ask[]): string | undefined {
  return asks
    .map((a) => ({ id: a.handle, node: byId(s, a.handle) }))
    .filter((x) => x.node)
    .sort((a, b) => a.node!.bounds[1]! - b.node!.bounds[1]!)[0]?.id;
}

export async function firstDrawn(r: Replica, asks: readonly Ask[]): Promise<Snapshot> {
  for (let frames = 0; frames < 600; frames++) {
    const s = (await r.see()).snapshot;
    if (asks.every((a) => byId(s, a.handle))) return s;
    await r.wait(17);
  }
  return blocked(`the replica drew no frame holding the ask rows ${asks.map((a) => a.handle).join(', ')} in 10 s of its clock`);
}

const SLOTS = [['word', 'kind word'], ['time', 'time']] as const;

export function firstFailures(s: Snapshot, asks: readonly Ask[]): string[] {
  const view = listView(s) ?? [0, 0, 0, 0];
  const out: string[] = [];
  for (const a of asks) {
    const row = byId(s, a.handle);
    if (!row) { out.push(`${named(a)} isn't drawn at the first frame that draws the ask rows`); continue; }
    for (const [part, label] of SLOTS) {
      const id = `${a.handle}:${part}`;
      const node = slot(s, a.handle, part);
      if (!node) { out.push(`${named(a)} at the first frame draws no ${label} slot (${id})`); continue; }
      const text = String(node.name ?? '').trim();
      if (!text) { out.push(`${named(a)} at the first frame names no ${label} in its slot (${id})`); continue; }
      const within: Run[] = runsIn(s, node.bounds).sort((x, y) => x.bounds[0]! - y.bounds[0]!);
      if (node.bounds[2]! <= 0 || squash(within.map((x) => x.text).join('')) !== squash(text)) {
        out.push(`${named(a)} at the first frame draws its ${label} "${text}" in a slot ${points(s, node.bounds[2]!)} wide (${id} at ${JSON.stringify(node.bounds)}), which doesn't hold it: drawn inside it ${JSON.stringify(within.map((x) => x.text))}`);
        continue;
      }
      if (within.some((x) => x.cut)) out.push(`${named(a)} at the first frame draws its ${label} "${text}" clipped at the edge of its slot (${id})`);
      if (!inside(node.bounds, row.bounds, 2)) out.push(`${named(a)} at the first frame draws its ${label} slot (${id} at ${JSON.stringify(node.bounds)}) past its row (${JSON.stringify(row.bounds)})`);
      if (!within.every((x) => inside(x.bounds, view, 2))) out.push(`${named(a)} at the first frame draws its ${label} "${text}" outside the list on screen (${JSON.stringify(view)})`);
    }
  }
  return out;
}

export interface Titles { failures: string[]; cut: number }

export function titleFailures(s: Snapshot, asks: readonly Ask[]): Titles {
  const out: string[] = [];
  let cut = 0;
  for (const a of asks) {
    const id = `${a.handle}:title`;
    const row = byId(s, a.handle);
    const title = slot(s, a.handle, 'title');
    if (!row || !title) { out.push(`${named(a)} isn't drawn with its title slot (${id})`); continue; }
    const at = JSON.stringify(title.bounds);
    const over = (s.runs ?? []).filter((x) => overlap(x.bounds, title.bounds)).sort((x, y) => x.bounds[0]! - y.bounds[0]!);
    const drawn = over.map((x) => x.text).join('');
    if (!over.length) {
      if (title.bounds[2]! > 0) cut++;
      out.push(`${named(a)} draws no whole string in its title slot (${id} at ${at}, ${points(s, title.bounds[2]!)} wide): what shows there, if anything, is a glyph cut by the slot's edge, with no ellipsis`);
      continue;
    }
    if (drawn !== a.question) cut++;
    if (over.some((x) => x.cut)) out.push(`${named(a)} draws its title "${drawn}" clipped mid-letter at the edge of its title slot (${id} at ${at}): glyphs past the edge are cut off, so no ellipsis shows`);
    for (const x of over) {
      if (!inside(x.bounds, title.bounds, 1)) out.push(`${named(a)} draws "${x.text}" past its title slot's edge (glyphs at ${JSON.stringify(x.bounds)}, ${id} at ${at}): a letter is clipped mid-letter`);
    }
    if (drawn !== a.question && !(drawn.endsWith(ELLIPSIS) && a.question.startsWith(drawn.slice(0, -ELLIPSIS.length).trimEnd()))) {
      out.push(`${named(a)} draws ${JSON.stringify(drawn)} in its title slot (${id}), neither its title whole nor its start cut at an ellipsis`);
    }
  }
  return { failures: out, cut };
}

export interface RealRead { failures: string[]; slots: number }

const frameOf = (n: AxNode | undefined): string => (n ? `[${n.frame.map((v) => Math.round(v)).join(', ')}]` : 'none');

export async function realFirstFailures(app: RealApp, asks: readonly Ask[]): Promise<RealRead> {
  let nodes: AxNode[] = [];
  const missing = await settled(async () => {
    nodes = await app.nodes();
    return asks.filter((a) => !nodes.some((n) => n.identifier === a.handle)).map((a) => a.handle);
  }, 60_000); // deadline: bounds the wait for the ask rows to reach the real app's tree; a hang becomes BLOCKED
  if (missing.length) blocked(`the real app's tree held no rows ${missing.join(', ')} within 60 s of its window`);
  const byIdentifier = (id: string): AxNode | undefined => nodes.find((n) => n.identifier === id);
  const out: string[] = [];
  const list = byIdentifier('list');
  if (!list) return { failures: ['the real window has no list (AXIdentifier "list")'], slots: 0 };
  if (Math.abs(list.frame[2]! - 260) > 4) out.push(`the real app's list is ${Math.round(list.frame[2]!)} wide, not 260`);
  let slots = 0;
  for (const a of asks) {
    const row = byIdentifier(a.handle)!;
    if (byIdentifier(`${a.handle}:title`)) slots++;
    for (const [part, label] of SLOTS) {
      const id = `${a.handle}:${part}`;
      const node = byIdentifier(id);
      if (!node) { out.push(`${named(a)} in the real app's first tree has no ${label} slot (${id})`); continue; }
      if (!(node.frame[2]! > 0) || !(node.frame[3]! > 0)) { out.push(`${named(a)} in the real app's first tree has its ${label} slot (${id}) ${frameOf(node)}, with no width`); continue; }
      if (!insideFrame(node.frame, row.frame)) out.push(`${named(a)} in the real app's first tree has its ${label} slot (${id}) at ${frameOf(node)}, past its row at ${frameOf(row)}`);
      else if (!insideFrame(node.frame, list.frame)) out.push(`${named(a)} in the real app's first tree has its ${label} slot (${id}) at ${frameOf(node)}, outside the list at ${frameOf(list)}`);
    }
  }
  return { failures: out, slots };
}

const insideFrame = (b: number[], box: number[]): boolean =>
  b[0]! >= box[0]! - 1 && b[1]! >= box[1]! - 1 && b[0]! + b[2]! <= box[0]! + box[2]! + 1 && b[1]! + b[3]! <= box[1]! + box[3]! + 1;
